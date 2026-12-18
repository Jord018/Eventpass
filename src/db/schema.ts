// Re-exports every module's tables so Drizzle Kit sees one schema; modules keep ownership (blueprint 3.10).
export * from '../modules/auth/persistence/schema.ts';
export * from '../modules/event/persistence/schema.ts';
export * from '../modules/ticket/persistence/schema.ts';
export * from '../modules/reservation/persistence/schema.ts';
export * from '../modules/order/persistence/schema.ts';
export * from '../modules/payment/persistence/schema.ts';
export * from '../modules/checkin/persistence/schema.ts';
export * from '../shared/worker-kit/schema.ts';
