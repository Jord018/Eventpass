import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * The permanent payment provider (OD-06): in memory, no network. It cannot take real money.
 * Like a real provider it is idempotent per key, and a refund can be scripted to time out
 * after it was recorded, which is the case CT-08 needs.
 */
export class ProviderTimeoutError extends Error {}
export class ProviderRejectedError extends Error {}

export interface PaymentProvider {
  createPayment(req: { idempotencyKey: string; amount: number; currency: string }): Promise<{ providerPaymentId: string }>;
  refund(req: { idempotencyKey: string; providerPaymentId: string; amount: number }): Promise<{ providerRefundId: string }>;
  findRefund(idempotencyKey: string): Promise<{ providerRefundId: string } | null>;
}

type RefundOutcome = 'ok' | 'reject' | 'timeout';

export class FakePaymentProvider implements PaymentProvider {
  private payments = new Map<string, { providerPaymentId: string }>();
  private refunds = new Map<string, { providerRefundId: string }>();
  private outcomes: RefundOutcome[] = [];

  /** Number of logical refunds the provider holds (a retried key counts once). */
  get refundCount(): number {
    return this.refunds.size;
  }

  /** Outcomes for the next refund calls, in order; later calls succeed. */
  scriptRefund(...outcomes: RefundOutcome[]): void {
    this.outcomes.push(...outcomes);
  }

  async createPayment({ idempotencyKey }: { idempotencyKey: string; amount: number; currency: string }) {
    let payment = this.payments.get(idempotencyKey);
    if (!payment) {
      payment = { providerPaymentId: `fake_pay_${this.payments.size + 1}` };
      this.payments.set(idempotencyKey, payment);
    }
    return payment;
  }

  async refund({ idempotencyKey, providerPaymentId }: { idempotencyKey: string; providerPaymentId: string; amount: number }) {
    const outcome = this.outcomes.shift() ?? 'ok';
    if (outcome === 'reject') throw new ProviderRejectedError('refund rejected');
    if (![...this.payments.values()].some((p) => p.providerPaymentId === providerPaymentId)) {
      throw new ProviderRejectedError(`unknown payment ${providerPaymentId}`);
    }
    let refund = this.refunds.get(idempotencyKey);
    if (!refund) {
      refund = { providerRefundId: `fake_ref_${this.refunds.size + 1}` };
      this.refunds.set(idempotencyKey, refund);
    }
    if (outcome === 'timeout') throw new ProviderTimeoutError('response lost after the refund was recorded');
    return refund;
  }

  async findRefund(idempotencyKey: string) {
    return this.refunds.get(idempotencyKey) ?? null;
  }

  /** A signed webhook as the provider would POST it; the signature covers the exact raw bytes. */
  webhook(event: { eventId: string; type: string; providerPaymentId: string }, secret: string) {
    const rawBody = Buffer.from(JSON.stringify({ id: event.eventId, type: event.type, providerPaymentId: event.providerPaymentId }));
    return { rawBody, signature: signWebhook(rawBody, secret) };
  }
}

// ponytail: HMAC of the body only, no signed timestamp, so replays are not time-limited; add a timestamp if a real provider needs it.
export function signWebhook(rawBody: Buffer, secret: string): string {
  return createHmac('sha256', secret).update(rawBody).digest('hex');
}

export function verifyWebhook(rawBody: Buffer, signature: string, secret: string): boolean {
  const expected = Buffer.from(signWebhook(rawBody, secret), 'hex');
  const given = Buffer.from(signature, 'hex');
  return given.length === expected.length && timingSafeEqual(given, expected);
}
