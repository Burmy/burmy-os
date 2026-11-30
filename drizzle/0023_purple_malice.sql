ALTER TYPE "public"."account_type" ADD VALUE 'property';--> statement-breakpoint
ALTER TYPE "public"."account_type" ADD VALUE 'loan';--> statement-breakpoint
ALTER TABLE "finance_imports" ADD COLUMN "statement_ending_balance_cents" bigint;--> statement-breakpoint
ALTER TABLE "finance_imports" ADD COLUMN "statement_ending_date" date;