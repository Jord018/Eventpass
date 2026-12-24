ALTER TABLE "refunds" DROP CONSTRAINT "refunds_status_ck";--> statement-breakpoint
ALTER TABLE "webhook_events" DROP CONSTRAINT "webhook_events_status_ck";--> statement-breakpoint
ALTER TABLE "outbox_events" DROP CONSTRAINT "outbox_events_lease_ck";--> statement-breakpoint
ALTER TABLE "outbox_events" DROP CONSTRAINT "outbox_events_status_ck";--> statement-breakpoint
DROP INDEX "refunds_lease_idx";--> statement-breakpoint
DROP INDEX "webhook_events_lease_idx";--> statement-breakpoint
DROP INDEX "outbox_events_lease_idx";--> statement-breakpoint
ALTER TABLE "refunds" DROP COLUMN "locked_until";--> statement-breakpoint
ALTER TABLE "refunds" DROP COLUMN "lease_token";--> statement-breakpoint
ALTER TABLE "webhook_events" DROP COLUMN "locked_until";--> statement-breakpoint
ALTER TABLE "webhook_events" DROP COLUMN "lease_token";--> statement-breakpoint
ALTER TABLE "outbox_events" DROP COLUMN "locked_until";--> statement-breakpoint
ALTER TABLE "outbox_events" DROP COLUMN "lease_token";--> statement-breakpoint
ALTER TABLE "outbox_events" DROP COLUMN "locked_by";--> statement-breakpoint
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_status_ck" CHECK ("refunds"."status" IN ('PENDING', 'UNKNOWN', 'RETRYING', 'SUCCEEDED', 'FAILED'));--> statement-breakpoint
ALTER TABLE "webhook_events" ADD CONSTRAINT "webhook_events_status_ck" CHECK ("webhook_events"."processing_status" IN ('PENDING', 'RETRYING', 'PROCESSED', 'IGNORED', 'FAILED'));--> statement-breakpoint
ALTER TABLE "outbox_events" ADD CONSTRAINT "outbox_events_status_ck" CHECK ("outbox_events"."status" IN ('PENDING', 'RETRYING', 'PUBLISHED', 'FAILED'));