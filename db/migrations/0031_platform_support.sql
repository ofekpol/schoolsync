-- Platform admins enter a school as its "EduSolutions support" admin
-- (docs/superpowers/plans/2026-11-30-platform-admin-enter-school.md).
-- The marker is server-controlled: school admins cannot see or edit these rows.

ALTER TABLE "staff_users" ADD COLUMN "is_platform_support" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX "staff_users_platform_support_school"
  ON "staff_users" ("school_id") WHERE "is_platform_support";
