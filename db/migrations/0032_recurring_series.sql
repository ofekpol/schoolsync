-- Recurring events and room bookings (docs/superpowers/specs/2026-12-07-recurring-series-design.md):
-- a series row holds the weekly rule; each occurrence is an ordinary event / booking with series_id.

CREATE TABLE "event_series" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "school_id" uuid NOT NULL REFERENCES "public"."schools"("id") ON DELETE cascade,
  "days" smallint[] NOT NULL CHECK (cardinality("days") BETWEEN 1 AND 7 AND "days" <@ ARRAY[0,1,2,3,4,5,6]::smallint[]),
  "interval_weeks" smallint NOT NULL CHECK ("interval_weeks" BETWEEN 1 AND 4),
  "start_date" date NOT NULL,
  "until" date NOT NULL,
  "created_by" uuid NOT NULL REFERENCES "public"."staff_users"("id"),
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "event_series_range_check" CHECK ("until" >= "start_date")
);
--> statement-breakpoint
ALTER TABLE "event_series" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "event_series" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "school_isolation" ON "event_series" AS PERMISSIVE FOR ALL TO public USING (school_id = NULLIF(current_setting('app.school_id', TRUE), '')::uuid) WITH CHECK (school_id = NULLIF(current_setting('app.school_id', TRUE), '')::uuid);
--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "series_id" uuid REFERENCES "public"."event_series"("id") ON DELETE set null;
--> statement-breakpoint
CREATE INDEX "events_series_idx" ON "events" ("series_id") WHERE "series_id" IS NOT NULL;
--> statement-breakpoint

CREATE TABLE "room_booking_series" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "school_id" uuid NOT NULL REFERENCES "public"."schools"("id") ON DELETE cascade,
  "room_id" uuid NOT NULL REFERENCES "public"."rooms"("id") ON DELETE cascade,
  "staff_user_id" uuid NOT NULL REFERENCES "public"."staff_users"("id") ON DELETE cascade,
  "days" smallint[] NOT NULL CHECK (cardinality("days") BETWEEN 1 AND 7 AND "days" <@ ARRAY[0,1,2,3,4,5,6]::smallint[]),
  "interval_weeks" smallint NOT NULL CHECK ("interval_weeks" BETWEEN 1 AND 4),
  "start_date" date NOT NULL,
  "until" date NOT NULL,
  "periods" smallint[] NOT NULL CHECK (cardinality("periods") >= 1),
  "note" text CHECK ("note" IS NULL OR char_length("note") <= 200),
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "canceled_at" timestamp with time zone,
  CONSTRAINT "room_booking_series_range_check" CHECK ("until" >= "start_date")
);
--> statement-breakpoint
ALTER TABLE "room_booking_series" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "room_booking_series" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "school_isolation" ON "room_booking_series" AS PERMISSIVE FOR ALL TO public USING (school_id = NULLIF(current_setting('app.school_id', TRUE), '')::uuid) WITH CHECK (school_id = NULLIF(current_setting('app.school_id', TRUE), '')::uuid);
--> statement-breakpoint
ALTER TABLE "room_bookings" ADD COLUMN "series_id" uuid REFERENCES "public"."room_booking_series"("id") ON DELETE set null;
--> statement-breakpoint
CREATE INDEX "room_bookings_series_idx" ON "room_bookings" ("series_id") WHERE "series_id" IS NOT NULL;
