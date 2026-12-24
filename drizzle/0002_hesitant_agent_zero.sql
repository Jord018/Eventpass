ALTER TABLE "payments" DROP CONSTRAINT "payments_provider_payment_uq";--> statement-breakpoint
ALTER TABLE "webhook_events" DROP CONSTRAINT "webhook_events_provider_event_uq";--> statement-breakpoint
ALTER TABLE "payments" DROP CONSTRAINT "payments_status_ck";--> statement-breakpoint
ALTER TABLE "webhook_events" DROP CONSTRAINT "webhook_events_status_ck";--> statement-breakpoint
ALTER TABLE "webhook_events" DROP CONSTRAINT "webhook_events_payment_id_payments_id_fk";
--> statement-breakpoint
DROP INDEX "webhook_events_payment_id_idx";--> statement-breakpoint
ALTER TABLE "payments" ALTER COLUMN "status" SET DEFAULT 'PENDING';--> statement-breakpoint
ALTER TABLE "payments" DROP COLUMN "provider";--> statement-breakpoint
ALTER TABLE "payments" DROP COLUMN "failure_code";--> statement-breakpoint
ALTER TABLE "payments" DROP COLUMN "succeeded_at";--> statement-breakpoint
ALTER TABLE "payments" DROP COLUMN "failed_at";--> statement-breakpoint
ALTER TABLE "refunds" DROP COLUMN "currency";--> statement-breakpoint
ALTER TABLE "refunds" DROP COLUMN "succeeded_at";--> statement-breakpoint
ALTER TABLE "webhook_events" DROP COLUMN "provider";--> statement-breakpoint
ALTER TABLE "webhook_events" DROP COLUMN "parsed_payload";--> statement-breakpoint
ALTER TABLE "webhook_events" DROP COLUMN "signature";--> statement-breakpoint
ALTER TABLE "webhook_events" DROP COLUMN "payment_id";--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_provider_payment_uq" UNIQUE("provider_payment_id");--> statement-breakpoint
ALTER TABLE "webhook_events" ADD CONSTRAINT "webhook_events_provider_event_uq" UNIQUE("provider_event_id");--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_status_ck" CHECK ("payments"."status" IN ('PENDING', 'SUCCEEDED', 'FAILED'));--> statement-breakpoint
ALTER TABLE "webhook_events" ADD CONSTRAINT "webhook_events_status_ck" CHECK ("webhook_events"."processing_status" IN ('PENDING', 'RETRYING', 'PROCESSED', 'FAILED'));