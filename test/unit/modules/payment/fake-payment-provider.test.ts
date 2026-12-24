import { describe, expect, it } from 'vitest';
import {
  FakePaymentProvider,
  ProviderRejectedError,
  ProviderTimeoutError,
  signWebhook,
  verifyWebhook,
} from '../../../../src/modules/payment/provider/fake-payment-provider.ts';

const pay = { idempotencyKey: 'pay-1', amount: 50_000, currency: 'THB' };

describe('FakePaymentProvider.createPayment', () => {
  it('returns the same provider payment id for the same idempotency key', async () => {
    const p = new FakePaymentProvider();
    const a = await p.createPayment(pay);
    const b = await p.createPayment(pay);
    expect(b).toEqual(a);
    expect((await p.createPayment({ ...pay, idempotencyKey: 'pay-2' })).providerPaymentId).not.toBe(a.providerPaymentId);
  });
});

describe('FakePaymentProvider.refund', () => {
  const setup = async () => {
    const p = new FakePaymentProvider();
    const { providerPaymentId } = await p.createPayment(pay);
    return { p, req: { idempotencyKey: 'refund-1', providerPaymentId, amount: 50_000 } };
  };

  it('records one refund however often the same key is sent', async () => {
    const { p, req } = await setup();
    const a = await p.refund(req);
    const b = await p.refund(req);
    expect(b).toEqual(a);
    expect(p.refundCount).toBe(1);
  });

  it('rejects a refund for a payment it never created', async () => {
    const { p, req } = await setup();
    await expect(p.refund({ ...req, providerPaymentId: 'nope' })).rejects.toBeInstanceOf(ProviderRejectedError);
  });

  it('scripted reject records nothing and can be retried', async () => {
    const { p, req } = await setup();
    p.scriptRefund('reject');
    await expect(p.refund(req)).rejects.toBeInstanceOf(ProviderRejectedError);
    expect(p.refundCount).toBe(0);
    await p.refund(req);
    expect(p.refundCount).toBe(1);
  });

  it('scripted timeout records the refund but loses the response (CT-08)', async () => {
    const { p, req } = await setup();
    p.scriptRefund('timeout');
    await expect(p.refund(req)).rejects.toBeInstanceOf(ProviderTimeoutError);
    expect(p.refundCount).toBe(1);
    expect(await p.findRefund(req.idempotencyKey)).toMatchObject({ providerRefundId: expect.any(String) });
    await p.refund(req); // the retry must not create a second refund
    expect(p.refundCount).toBe(1);
  });

  it('findRefund is null for an unknown key', async () => {
    expect(await new FakePaymentProvider().findRefund('missing')).toBeNull();
  });
});

describe('webhook signature', () => {
  const secret = 'whsec_test';
  const body = Buffer.from('{"id":"evt_1","type":"payment.succeeded"}');

  it('accepts the signature of the exact bytes', () => {
    expect(verifyWebhook(body, signWebhook(body, secret), secret)).toBe(true);
  });

  it('rejects a changed body, a wrong secret and a malformed signature', () => {
    const sig = signWebhook(body, secret);
    expect(verifyWebhook(Buffer.from('{"id":"evt_1","type":"payment.failed"}'), sig, secret)).toBe(false);
    expect(verifyWebhook(body, sig, 'other')).toBe(false);
    expect(verifyWebhook(body, 'not-hex', secret)).toBe(false);
    expect(verifyWebhook(body, '', secret)).toBe(false);
  });

  it('FakePaymentProvider.webhook builds a signed, replayable event', async () => {
    const p = new FakePaymentProvider();
    const { providerPaymentId } = await p.createPayment(pay);
    const w = p.webhook({ eventId: 'evt_9', type: 'payment.succeeded', providerPaymentId }, secret);
    expect(verifyWebhook(w.rawBody, w.signature, secret)).toBe(true);
    expect(JSON.parse(w.rawBody.toString())).toEqual({ id: 'evt_9', type: 'payment.succeeded', providerPaymentId });
  });
});
