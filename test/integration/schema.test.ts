import { spawnSync } from 'node:child_process';
import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { closeClients, databaseUrl, openClients, resetDatabase } from '../support/db.ts';
import { inventoryMismatches } from '../support/invariants.ts';

// Phase 2 acceptance: the APPROVED constraints exist by name and actually reject bad rows.

const CONSTRAINTS = [
  // unique
  'refresh_sessions_token_hash_uq',
  'ticket_types_event_name_uq',
  'tickets_order_type_sequence_uq',
  'tickets_qr_token_hash_uq',
  'reservations_id_user_uq',
  'reservation_items_id_type_uq',
  'reservation_items_reservation_type_uq',
  'orders_reservation_id_uq',
  'payments_idempotency_key_uq',
  'payments_provider_payment_uq',
  'webhook_events_provider_event_uq',
  'refunds_payment_id_uq',
  'refunds_idempotency_key_uq',
  'check_ins_ticket_id_uq',
  'idempotency_keys_user_scope_key_uq',
  // composite foreign keys
  'orders_reservation_user_fk',
  'inventory_allocations_item_type_fk',
  // checks
  'users_role_ck',
  'users_disabled_at_ck',
  'events_status_ck',
  'events_cancelled_at_ck',
  'events_time_range_ck',
  'ticket_types_price_ck',
  'ticket_types_reserved_ck',
  'ticket_types_sold_ck',
  'ticket_types_capacity_ck',
  'inventory_allocations_status_ck',
  'inventory_allocations_status_times_ck',
  'tickets_status_ck',
  'reservations_status_ck',
  'orders_status_ck',
  'payments_status_ck',
  'webhook_events_status_ck',
  'refunds_status_ck',
  'refunds_reason_ck',
  'outbox_events_status_ck',
  'outbox_events_lease_ck',
  'idempotency_keys_status_ck',
];

const INDEXES = [
  'users_email_lower_uq',
  'events_organizer_created_idx',
  'events_published_start_idx',
  'inventory_allocations_one_active_uq',
  'reservations_user_created_idx',
  'reservations_pending_expiry_idx',
  'orders_user_created_idx',
  'outbox_events_ready_idx',
  'outbox_events_lease_idx',
  'webhook_events_ready_idx',
  'webhook_events_lease_idx',
  'refunds_ready_idx',
  'refunds_lease_idx',
];

const TABLES = [
  'users', 'refresh_sessions', 'events', 'ticket_types', 'inventory_allocations', 'tickets',
  'reservations', 'reservation_items', 'orders', 'payments', 'webhook_events', 'refunds',
  'check_ins', 'outbox_events', 'idempotency_keys',
];

describe('database schema', () => {
  let client: pg.Client;

  beforeAll(async () => {
    [client] = (await openClients(1)) as [pg.Client];
  });

  afterAll(async () => {
    await closeClients([client]);
  });

  beforeEach(async () => {
    await resetDatabase(client);
  });

  async function one<T extends pg.QueryResultRow>(sql: string, params: unknown[] = []): Promise<T> {
    const { rows } = await client.query<T>(sql, params);
    return rows[0]!;
  }

  async function user(email: string): Promise<string> {
    return (await one<{ id: string }>(
      `INSERT INTO users (email, password_hash, display_name) VALUES ($1, 'x', 'Test') RETURNING id`,
      [email],
    )).id;
  }

  async function ticketType(total = 10): Promise<{ userId: string; eventId: string; ticketTypeId: string }> {
    const userId = await user(`org-${crypto.randomUUID()}@example.com`);
    const { id: eventId } = await one<{ id: string }>(
      `INSERT INTO events (organizer_id, title, venue, start_at, end_at)
       VALUES ($1, 'Show', 'Hall', '2027-01-01T18:00Z', '2027-01-01T21:00Z') RETURNING id`,
      [userId],
    );
    const { id: ticketTypeId } = await one<{ id: string }>(
      `INSERT INTO ticket_types (event_id, name, price_amount, currency, total_quantity)
       VALUES ($1, 'GA', 1000, 'THB', $2) RETURNING id`,
      [eventId, total],
    );
    return { userId, eventId, ticketTypeId };
  }

  async function reservationItem(userId: string, eventId: string, ticketTypeId: string) {
    const { id: reservationId } = await one<{ id: string }>(
      `INSERT INTO reservations (user_id, event_id, expires_at) VALUES ($1, $2, '2027-01-01T00:10Z') RETURNING id`,
      [userId, eventId],
    );
    const { id: itemId } = await one<{ id: string }>(
      `INSERT INTO reservation_items (reservation_id, ticket_type_id, quantity, unit_price_amount)
       VALUES ($1, $2, 2, 1000) RETURNING id`,
      [reservationId, ticketTypeId],
    );
    return { reservationId, itemId };
  }

  it('has exactly the 15 tables', async () => {
    const { rows } = await client.query<{ tablename: string }>(
      `SELECT tablename FROM pg_tables WHERE schemaname = 'public'`,
    );
    expect(rows.map((r) => r.tablename).sort()).toEqual([...TABLES].sort());
  });

  it('has every approved constraint by name', async () => {
    const { rows } = await client.query<{ conname: string }>(
      `SELECT conname FROM pg_constraint WHERE connamespace = 'public'::regnamespace`,
    );
    const names = new Set(rows.map((r) => r.conname));
    expect(CONSTRAINTS.filter((c) => !names.has(c))).toEqual([]);
  });

  it('has every approved index by name, partial ones with their predicate', async () => {
    const { rows } = await client.query<{ indexname: string; indexdef: string }>(
      `SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = 'public'`,
    );
    const defs = new Map(rows.map((r) => [r.indexname, r.indexdef]));
    expect(INDEXES.filter((i) => !defs.has(i))).toEqual([]);
    expect(defs.get('inventory_allocations_one_active_uq')).toMatch(/UNIQUE.*WHERE \(status = 'ACTIVE'::text\)/);
    expect(defs.get('reservations_pending_expiry_idx')).toMatch(/WHERE \(status = 'PENDING'::text\)/);
    expect(defs.get('users_email_lower_uq')).toMatch(/UNIQUE.*lower\(email\)/);
  });

  it('rejects reserved + sold above total', async () => {
    const { ticketTypeId } = await ticketType(10);
    await client.query(`UPDATE ticket_types SET reserved_quantity = 6, sold_quantity = 4 WHERE id = $1`, [ticketTypeId]);
    await expect(
      client.query(`UPDATE ticket_types SET reserved_quantity = 7 WHERE id = $1`, [ticketTypeId]),
    ).rejects.toMatchObject({ code: '23514', constraint: 'ticket_types_capacity_ck' });
  });

  it('rejects negative counters', async () => {
    const { ticketTypeId } = await ticketType();
    await expect(
      client.query(`UPDATE ticket_types SET reserved_quantity = -1 WHERE id = $1`, [ticketTypeId]),
    ).rejects.toMatchObject({ code: '23514', constraint: 'ticket_types_reserved_ck' });
  });

  it('rejects an order on another user’s reservation', async () => {
    const { userId, eventId, ticketTypeId } = await ticketType();
    const { reservationId } = await reservationItem(userId, eventId, ticketTypeId);
    const otherUser = await user('other@example.com');
    await expect(
      client.query(
        `INSERT INTO orders (user_id, reservation_id, total_amount, currency) VALUES ($1, $2, 2000, 'THB')`,
        [otherUser, reservationId],
      ),
    ).rejects.toMatchObject({ code: '23503', constraint: 'orders_reservation_user_fk' });
  });

  it('rejects an allocation whose ticket type differs from its reservation item', async () => {
    const a = await ticketType();
    const b = await ticketType();
    const { itemId } = await reservationItem(a.userId, a.eventId, a.ticketTypeId);
    await expect(
      client.query(
        `INSERT INTO inventory_allocations (reservation_item_id, ticket_type_id, quantity) VALUES ($1, $2, 2)`,
        [itemId, b.ticketTypeId],
      ),
    ).rejects.toMatchObject({ code: '23503', constraint: 'inventory_allocations_item_type_fk' });
  });

  it('allows at most one ACTIVE allocation per reservation item', async () => {
    const { userId, eventId, ticketTypeId } = await ticketType();
    const { itemId } = await reservationItem(userId, eventId, ticketTypeId);
    const insert = `INSERT INTO inventory_allocations (reservation_item_id, ticket_type_id, quantity) VALUES ($1, $2, 2)`;
    await client.query(insert, [itemId, ticketTypeId]);
    await expect(client.query(insert, [itemId, ticketTypeId])).rejects.toMatchObject({
      code: '23505',
      constraint: 'inventory_allocations_one_active_uq',
    });
    // A released allocation frees the slot for a new ACTIVE one (late-payment reacquire).
    await client.query(
      `UPDATE inventory_allocations SET status = 'RELEASED', released_at = now() WHERE reservation_item_id = $1`,
      [itemId],
    );
    await client.query(insert, [itemId, ticketTypeId]);
  });

  it('rejects users with duplicate email ignoring case', async () => {
    await user('Fan@Example.com');
    await expect(user('fan@example.com')).rejects.toMatchObject({ code: '23505', constraint: 'users_email_lower_uq' });
  });

  it('inventoryMismatches reports counters that disagree with the ledger', async () => {
    const { userId, eventId, ticketTypeId } = await ticketType();
    const { itemId } = await reservationItem(userId, eventId, ticketTypeId);
    await client.query(
      `INSERT INTO inventory_allocations (reservation_item_id, ticket_type_id, quantity) VALUES ($1, $2, 2)`,
      [itemId, ticketTypeId],
    );
    expect(await inventoryMismatches(client)).toEqual([ticketTypeId]);
    await client.query(`UPDATE ticket_types SET reserved_quantity = 2 WHERE id = $1`, [ticketTypeId]);
    expect(await inventoryMismatches(client)).toEqual([]);
  });

  // Blueprint 3.6: every FK keeps the default NO ACTION, so deleting a parent never deletes or nulls transaction data.
  it('has all 19 foreign keys, none of them cascading', async () => {
    const { rows } = await client.query<{ conname: string; on_delete: string; on_update: string }>(
      `SELECT conname, confdeltype AS on_delete, confupdtype AS on_update
       FROM pg_constraint WHERE contype = 'f' AND connamespace = 'public'::regnamespace`,
    );
    expect(rows).toHaveLength(19);
    expect(rows.filter((r) => r.on_delete !== 'a' || r.on_update !== 'a').map((r) => r.conname)).toEqual([]);
  });

  it('refuses to delete a parent row that transaction data references', async () => {
    const { userId, eventId, ticketTypeId } = await ticketType();
    await reservationItem(userId, eventId, ticketTypeId);
    await expect(client.query(`DELETE FROM ticket_types WHERE id = $1`, [ticketTypeId])).rejects.toMatchObject({
      code: '23503',
      constraint: 'reservation_items_ticket_type_id_ticket_types_id_fk',
    });
  });

  it('migrate entrypoint applies nothing on a second run and exits 0', async () => {
    const count = async () =>
      Number((await one<{ n: string }>('SELECT count(*) AS n FROM drizzle.__drizzle_migrations')).n);
    const before = await count();
    const result = spawnSync(process.execPath, ['src/entrypoints/migrate.ts'], {
      env: { ...process.env, NODE_ENV: 'test', LOG_LEVEL: 'silent', DATABASE_URL: databaseUrl(), CURRENCY: 'THB' },
      encoding: 'utf8',
    });
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(await count()).toBe(before);
    expect(before).toBeGreaterThan(0);
  });
});
