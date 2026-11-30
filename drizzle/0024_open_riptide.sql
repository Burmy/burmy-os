-- Net worth removed (owner request, 2026-11-30). Its balance-only house/car/loan
-- accounts go first: the type cast below fails on any row still using them. A
-- row with transactions would make this DELETE fail loudly (never true: nothing
-- imports into them). Their balance snapshots cascade.
DELETE FROM "finance_accounts" WHERE "type" IN ('property', 'loan');--> statement-breakpoint
ALTER TABLE "finance_accounts" ALTER COLUMN "type" SET DATA TYPE text;--> statement-breakpoint
DROP TYPE "public"."account_type";--> statement-breakpoint
CREATE TYPE "public"."account_type" AS ENUM('checking', 'savings', 'credit_card', 'brokerage', 'cash');--> statement-breakpoint
ALTER TABLE "finance_accounts" ALTER COLUMN "type" SET DATA TYPE "public"."account_type" USING "type"::"public"."account_type";--> statement-breakpoint
ALTER TABLE "finance_imports" DROP COLUMN "statement_ending_balance_cents";--> statement-breakpoint
ALTER TABLE "finance_imports" DROP COLUMN "statement_ending_date";
