ALTER TABLE "open_questions" ADD COLUMN "condition" text;--> statement-breakpoint
ALTER TABLE "open_questions" ADD COLUMN "condition_ends_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "open_questions" ADD COLUMN "proposed_preference" jsonb;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "preference_scope" text;