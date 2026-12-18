CREATE TABLE "refresh_sessions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"user_id" uuid NOT NULL,
	"token_hash" "bytea" NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_used_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "refresh_sessions_token_hash_uq" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"email" text NOT NULL,
	"password_hash" text NOT NULL,
	"display_name" text NOT NULL,
	"role" text DEFAULT 'CUSTOMER' NOT NULL,
	"account_status" text DEFAULT 'ACTIVE' NOT NULL,
	"disabled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_len_ck" CHECK (char_length("users"."email") <= 254),
	CONSTRAINT "users_display_name_len_ck" CHECK (char_length("users"."display_name") BETWEEN 1 AND 100),
	CONSTRAINT "users_role_ck" CHECK ("users"."role" IN ('CUSTOMER', 'ORGANIZER', 'ADMIN')),
	CONSTRAINT "users_account_status_ck" CHECK ("users"."account_status" IN ('ACTIVE', 'DISABLED')),
	CONSTRAINT "users_disabled_at_ck" CHECK (("users"."account_status" = 'DISABLED') = ("users"."disabled_at" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "events" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organizer_id" uuid NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"venue" text NOT NULL,
	"start_at" timestamp with time zone NOT NULL,
	"end_at" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'DRAFT' NOT NULL,
	"published_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "events_title_len_ck" CHECK (char_length("events"."title") BETWEEN 1 AND 200),
	CONSTRAINT "events_description_len_ck" CHECK (char_length("events"."description") <= 10000),
	CONSTRAINT "events_time_range_ck" CHECK ("events"."end_at" > "events"."start_at"),
	CONSTRAINT "events_status_ck" CHECK ("events"."status" IN ('DRAFT', 'PUBLISHED', 'CANCELLED')),
	CONSTRAINT "events_cancelled_at_ck" CHECK (("events"."status" = 'CANCELLED') = ("events"."cancelled_at" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "inventory_allocations" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"reservation_item_id" uuid NOT NULL,
	"ticket_type_id" uuid NOT NULL,
	"quantity" integer NOT NULL,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"released_at" timestamp with time zone,
	"consumed_at" timestamp with time zone,
	CONSTRAINT "inventory_allocations_quantity_ck" CHECK ("inventory_allocations"."quantity" > 0),
	CONSTRAINT "inventory_allocations_status_ck" CHECK ("inventory_allocations"."status" IN ('ACTIVE', 'RELEASED', 'CONSUMED')),
	CONSTRAINT "inventory_allocations_status_times_ck" CHECK (("inventory_allocations"."status" = 'ACTIVE' AND "inventory_allocations"."released_at" IS NULL AND "inventory_allocations"."consumed_at" IS NULL)
        OR ("inventory_allocations"."status" = 'RELEASED' AND "inventory_allocations"."released_at" IS NOT NULL AND "inventory_allocations"."consumed_at" IS NULL)
        OR ("inventory_allocations"."status" = 'CONSUMED' AND "inventory_allocations"."consumed_at" IS NOT NULL AND "inventory_allocations"."released_at" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "ticket_types" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"event_id" uuid NOT NULL,
	"name" text NOT NULL,
	"price_amount" bigint NOT NULL,
	"currency" char(3) NOT NULL,
	"total_quantity" integer NOT NULL,
	"reserved_quantity" integer DEFAULT 0 NOT NULL,
	"sold_quantity" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ticket_types_event_name_uq" UNIQUE("event_id","name"),
	CONSTRAINT "ticket_types_name_len_ck" CHECK (char_length("ticket_types"."name") BETWEEN 1 AND 100),
	CONSTRAINT "ticket_types_price_ck" CHECK ("ticket_types"."price_amount" > 0),
	CONSTRAINT "ticket_types_total_ck" CHECK ("ticket_types"."total_quantity" > 0),
	CONSTRAINT "ticket_types_reserved_ck" CHECK ("ticket_types"."reserved_quantity" >= 0),
	CONSTRAINT "ticket_types_sold_ck" CHECK ("ticket_types"."sold_quantity" >= 0),
	CONSTRAINT "ticket_types_capacity_ck" CHECK ("ticket_types"."reserved_quantity" + "ticket_types"."sold_quantity" <= "ticket_types"."total_quantity"),
	CONSTRAINT "ticket_types_status_ck" CHECK ("ticket_types"."status" IN ('ACTIVE', 'INACTIVE'))
);
--> statement-breakpoint
CREATE TABLE "tickets" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"order_id" uuid NOT NULL,
	"ticket_type_id" uuid NOT NULL,
	"ticket_sequence" integer NOT NULL,
	"qr_token_hash" "bytea" NOT NULL,
	"status" text DEFAULT 'VALID' NOT NULL,
	"issued_at" timestamp with time zone DEFAULT now() NOT NULL,
	"voided_at" timestamp with time zone,
	CONSTRAINT "tickets_qr_token_hash_uq" UNIQUE("qr_token_hash"),
	CONSTRAINT "tickets_order_type_sequence_uq" UNIQUE("order_id","ticket_type_id","ticket_sequence"),
	CONSTRAINT "tickets_sequence_ck" CHECK ("tickets"."ticket_sequence" >= 1),
	CONSTRAINT "tickets_status_ck" CHECK ("tickets"."status" IN ('VALID', 'VOIDED')),
	CONSTRAINT "tickets_voided_at_ck" CHECK (("tickets"."status" = 'VOIDED') = ("tickets"."voided_at" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "reservation_items" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"reservation_id" uuid NOT NULL,
	"ticket_type_id" uuid NOT NULL,
	"quantity" integer NOT NULL,
	"unit_price_amount" bigint NOT NULL,
	CONSTRAINT "reservation_items_id_type_uq" UNIQUE("id","ticket_type_id"),
	CONSTRAINT "reservation_items_reservation_type_uq" UNIQUE("reservation_id","ticket_type_id"),
	CONSTRAINT "reservation_items_quantity_ck" CHECK ("reservation_items"."quantity" > 0),
	CONSTRAINT "reservation_items_unit_price_ck" CHECK ("reservation_items"."unit_price_amount" > 0)
);
--> statement-breakpoint
CREATE TABLE "reservations" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"user_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"confirmed_at" timestamp with time zone,
	"expired_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reservations_id_user_uq" UNIQUE("id","user_id"),
	CONSTRAINT "reservations_status_ck" CHECK ("reservations"."status" IN ('PENDING', 'CONFIRMED', 'EXPIRED', 'CANCELLED')),
	CONSTRAINT "reservations_confirmed_at_ck" CHECK (("reservations"."status" = 'CONFIRMED') = ("reservations"."confirmed_at" IS NOT NULL)),
	CONSTRAINT "reservations_expired_at_ck" CHECK (("reservations"."status" = 'EXPIRED') = ("reservations"."expired_at" IS NOT NULL)),
	CONSTRAINT "reservations_cancelled_at_ck" CHECK (("reservations"."status" = 'CANCELLED') = ("reservations"."cancelled_at" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "orders" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"user_id" uuid NOT NULL,
	"reservation_id" uuid NOT NULL,
	"status" text DEFAULT 'PENDING_PAYMENT' NOT NULL,
	"total_amount" bigint NOT NULL,
	"currency" char(3) NOT NULL,
	"paid_at" timestamp with time zone,
	"tickets_issued_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "orders_reservation_id_uq" UNIQUE("reservation_id"),
	CONSTRAINT "orders_status_ck" CHECK ("orders"."status" IN ('PENDING_PAYMENT', 'PAID', 'EXPIRED', 'CANCELLED', 'REFUND_PENDING', 'REFUNDED')),
	CONSTRAINT "orders_total_ck" CHECK ("orders"."total_amount" >= 0)
);
--> statement-breakpoint
CREATE TABLE "payments" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"order_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"provider_payment_id" text,
	"idempotency_key" text NOT NULL,
	"amount" bigint NOT NULL,
	"currency" char(3) NOT NULL,
	"status" text DEFAULT 'CREATED' NOT NULL,
	"failure_code" text,
	"succeeded_at" timestamp with time zone,
	"failed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payments_idempotency_key_uq" UNIQUE("idempotency_key"),
	CONSTRAINT "payments_provider_payment_uq" UNIQUE("provider","provider_payment_id"),
	CONSTRAINT "payments_amount_ck" CHECK ("payments"."amount" > 0),
	CONSTRAINT "payments_status_ck" CHECK ("payments"."status" IN ('CREATED', 'PENDING', 'SUCCEEDED', 'FAILED', 'CANCELLED'))
);
--> statement-breakpoint
CREATE TABLE "refunds" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"payment_id" uuid NOT NULL,
	"amount" bigint NOT NULL,
	"currency" char(3) NOT NULL,
	"reason" text NOT NULL,
	"idempotency_key" text NOT NULL,
	"provider_refund_id" text,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_retry_at" timestamp with time zone DEFAULT now() NOT NULL,
	"locked_until" timestamp with time zone,
	"lease_token" uuid,
	"last_error" text,
	"succeeded_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "refunds_payment_id_uq" UNIQUE("payment_id"),
	CONSTRAINT "refunds_idempotency_key_uq" UNIQUE("idempotency_key"),
	CONSTRAINT "refunds_amount_ck" CHECK ("refunds"."amount" > 0),
	CONSTRAINT "refunds_reason_ck" CHECK ("refunds"."reason" IN ('LATE_PAYMENT_NO_INVENTORY', 'DUPLICATE_PAYMENT')),
	CONSTRAINT "refunds_status_ck" CHECK ("refunds"."status" IN ('PENDING', 'PROCESSING', 'UNKNOWN', 'RETRYING', 'SUCCEEDED', 'FAILED', 'DEAD')),
	CONSTRAINT "refunds_attempts_ck" CHECK ("refunds"."attempts" >= 0)
);
--> statement-breakpoint
CREATE TABLE "webhook_events" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"provider" text NOT NULL,
	"provider_event_id" text NOT NULL,
	"event_type" text NOT NULL,
	"raw_body" "bytea" NOT NULL,
	"parsed_payload" jsonb NOT NULL,
	"signature" text NOT NULL,
	"payment_id" uuid,
	"processing_status" text DEFAULT 'PENDING' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_retry_at" timestamp with time zone DEFAULT now() NOT NULL,
	"locked_until" timestamp with time zone,
	"lease_token" uuid,
	"last_error" text,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"processed_at" timestamp with time zone,
	CONSTRAINT "webhook_events_provider_event_uq" UNIQUE("provider","provider_event_id"),
	CONSTRAINT "webhook_events_status_ck" CHECK ("webhook_events"."processing_status" IN ('PENDING', 'PROCESSING', 'RETRYING', 'PROCESSED', 'IGNORED', 'DEAD')),
	CONSTRAINT "webhook_events_attempts_ck" CHECK ("webhook_events"."attempts" >= 0)
);
--> statement-breakpoint
CREATE TABLE "check_ins" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"ticket_id" uuid NOT NULL,
	"checked_in_by" uuid NOT NULL,
	"checked_in_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "check_ins_ticket_id_uq" UNIQUE("ticket_id")
);
--> statement-breakpoint
CREATE TABLE "idempotency_keys" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"user_id" uuid NOT NULL,
	"scope" text NOT NULL,
	"key" text NOT NULL,
	"request_hash" "bytea" NOT NULL,
	"status" text DEFAULT 'IN_PROGRESS' NOT NULL,
	"response_status" integer,
	"response_body" jsonb,
	"locked_until" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "idempotency_keys_user_scope_key_uq" UNIQUE("user_id","scope","key"),
	CONSTRAINT "idempotency_keys_key_len_ck" CHECK (char_length("idempotency_keys"."key") BETWEEN 1 AND 255),
	CONSTRAINT "idempotency_keys_status_ck" CHECK ("idempotency_keys"."status" IN ('IN_PROGRESS', 'COMPLETED'))
);
--> statement-breakpoint
CREATE TABLE "outbox_events" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"aggregate_type" text NOT NULL,
	"aggregate_id" uuid NOT NULL,
	"event_type" text NOT NULL,
	"payload" jsonb NOT NULL,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_retry_at" timestamp with time zone DEFAULT now() NOT NULL,
	"locked_until" timestamp with time zone,
	"lease_token" uuid,
	"last_error" text,
	"max_attempts" integer NOT NULL,
	"locked_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"published_at" timestamp with time zone,
	CONSTRAINT "outbox_events_status_ck" CHECK ("outbox_events"."status" IN ('PENDING', 'PROCESSING', 'RETRYING', 'PUBLISHED', 'DEAD')),
	CONSTRAINT "outbox_events_attempts_ck" CHECK ("outbox_events"."attempts" >= 0),
	CONSTRAINT "outbox_events_max_attempts_ck" CHECK ("outbox_events"."max_attempts" > 0),
	CONSTRAINT "outbox_events_lease_ck" CHECK (("outbox_events"."status" = 'PROCESSING') = ("outbox_events"."lease_token" IS NOT NULL AND "outbox_events"."locked_until" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "refresh_sessions" ADD CONSTRAINT "refresh_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_organizer_id_users_id_fk" FOREIGN KEY ("organizer_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_allocations" ADD CONSTRAINT "inventory_allocations_ticket_type_id_ticket_types_id_fk" FOREIGN KEY ("ticket_type_id") REFERENCES "public"."ticket_types"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_allocations" ADD CONSTRAINT "inventory_allocations_item_type_fk" FOREIGN KEY ("reservation_item_id","ticket_type_id") REFERENCES "public"."reservation_items"("id","ticket_type_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket_types" ADD CONSTRAINT "ticket_types_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_ticket_type_id_ticket_types_id_fk" FOREIGN KEY ("ticket_type_id") REFERENCES "public"."ticket_types"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reservation_items" ADD CONSTRAINT "reservation_items_reservation_id_reservations_id_fk" FOREIGN KEY ("reservation_id") REFERENCES "public"."reservations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reservation_items" ADD CONSTRAINT "reservation_items_ticket_type_id_ticket_types_id_fk" FOREIGN KEY ("ticket_type_id") REFERENCES "public"."ticket_types"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_reservation_user_fk" FOREIGN KEY ("reservation_id","user_id") REFERENCES "public"."reservations"("id","user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_payment_id_payments_id_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."payments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "webhook_events" ADD CONSTRAINT "webhook_events_payment_id_payments_id_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."payments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "check_ins" ADD CONSTRAINT "check_ins_ticket_id_tickets_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."tickets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "check_ins" ADD CONSTRAINT "check_ins_checked_in_by_users_id_fk" FOREIGN KEY ("checked_in_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "idempotency_keys" ADD CONSTRAINT "idempotency_keys_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "refresh_sessions_user_id_idx" ON "refresh_sessions" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "users_email_lower_uq" ON "users" USING btree (lower("email"));--> statement-breakpoint
CREATE INDEX "events_organizer_created_idx" ON "events" USING btree ("organizer_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "events_published_start_idx" ON "events" USING btree ("start_at","id") WHERE "events"."status" = 'PUBLISHED';--> statement-breakpoint
CREATE UNIQUE INDEX "inventory_allocations_one_active_uq" ON "inventory_allocations" USING btree ("reservation_item_id") WHERE "inventory_allocations"."status" = 'ACTIVE';--> statement-breakpoint
CREATE INDEX "inventory_allocations_item_type_idx" ON "inventory_allocations" USING btree ("reservation_item_id","ticket_type_id");--> statement-breakpoint
CREATE INDEX "inventory_allocations_ticket_type_idx" ON "inventory_allocations" USING btree ("ticket_type_id");--> statement-breakpoint
CREATE INDEX "tickets_ticket_type_idx" ON "tickets" USING btree ("ticket_type_id");--> statement-breakpoint
CREATE INDEX "reservation_items_ticket_type_idx" ON "reservation_items" USING btree ("ticket_type_id");--> statement-breakpoint
CREATE INDEX "reservations_user_created_idx" ON "reservations" USING btree ("user_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "reservations_pending_expiry_idx" ON "reservations" USING btree ("expires_at","id") WHERE "reservations"."status" = 'PENDING';--> statement-breakpoint
CREATE INDEX "reservations_event_id_idx" ON "reservations" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "orders_user_created_idx" ON "orders" USING btree ("user_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "payments_order_created_idx" ON "payments" USING btree ("order_id","created_at");--> statement-breakpoint
CREATE INDEX "refunds_ready_idx" ON "refunds" USING btree ("next_retry_at","id") WHERE "refunds"."status" IN ('PENDING', 'RETRYING', 'UNKNOWN');--> statement-breakpoint
CREATE INDEX "refunds_lease_idx" ON "refunds" USING btree ("locked_until","id") WHERE "refunds"."status" = 'PROCESSING';--> statement-breakpoint
CREATE INDEX "webhook_events_ready_idx" ON "webhook_events" USING btree ("next_retry_at","id") WHERE "webhook_events"."processing_status" IN ('PENDING', 'RETRYING');--> statement-breakpoint
CREATE INDEX "webhook_events_lease_idx" ON "webhook_events" USING btree ("locked_until","id") WHERE "webhook_events"."processing_status" = 'PROCESSING';--> statement-breakpoint
CREATE INDEX "webhook_events_payment_id_idx" ON "webhook_events" USING btree ("payment_id") WHERE "webhook_events"."payment_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "check_ins_checked_in_by_idx" ON "check_ins" USING btree ("checked_in_by");--> statement-breakpoint
CREATE INDEX "outbox_events_ready_idx" ON "outbox_events" USING btree ("next_retry_at","id") WHERE "outbox_events"."status" IN ('PENDING', 'RETRYING');--> statement-breakpoint
CREATE INDEX "outbox_events_lease_idx" ON "outbox_events" USING btree ("locked_until","id") WHERE "outbox_events"."status" = 'PROCESSING';