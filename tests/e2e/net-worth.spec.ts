import { randomUUID } from 'node:crypto';

import { type Page, expect, test } from '@playwright/test';
import postgres from 'postgres';

/**
 * Net worth (2026-11-30): add balance-only accounts, type balances, and read
 * the total — through the real page and its Server Actions, against the
 * development database. Accounts and amounts are invented.
 */

const DATABASE_URL = process.env.DATABASE_URL ?? 'postgres://burmy:burmy@localhost:5432/burmy';
const OWNER_EMAIL = process.env.OWNER_EMAIL ?? 'dev@example.invalid';

async function withDb<T>(fn: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const sql = postgres(DATABASE_URL, { max: 1 });
  try {
    return await fn(sql);
  } finally {
    await sql.end({ timeout: 5 });
  }
}

async function resetAll(): Promise<void> {
  await withDb(async (sql) => {
    await sql.unsafe(
      'truncate table "audit_events", "rate_limit", "verification", "passkey", "session", ' +
        '"account", "finance_transactions", "finance_import_rows", "finance_import_files", ' +
        '"finance_imports", "finance_merchant_memory", "finance_balance_snapshots", "finance_rules", ' +
        '"finance_categories", "finance_accounts", "user" cascade',
    );
  });
}

async function signIntoApp(page: Page): Promise<void> {
  await withDb(async (sql) => {
    const email = OWNER_EMAIL.toLowerCase();
    await sql`
      insert into "user" ("id", "name", "email", "email_verified")
      values (${randomUUID()}, ${email}, ${email}, true)
    `;
  });

  await page.goto('/');
  await expect(page).toHaveURL(/\/finance\/monthly$/);
}

async function addAccount(page: Page, name: string, kind: string): Promise<void> {
  await page.getByRole('textbox', { name: 'New account name' }).fill(name);
  await page.getByRole('combobox', { name: 'New account kind' }).click();
  await page.getByRole('option', { name: kind, exact: true }).click();
  await page.getByRole('button', { name: 'Add account' }).click();
  await expect(page.getByText(`${name} added`)).toBeVisible();
  await expect(page.getByRole('textbox', { name: `New balance for ${name}` })).toBeVisible();
}

test.describe.configure({ mode: 'serial' });

test.describe('net worth', () => {
  test.beforeEach(async () => {
    await resetAll();
  });

  test('add a house and its mortgage, type their balances, and read net worth', async ({
    page,
  }) => {
    await signIntoApp(page);
    await page.getByRole('link', { name: 'Net worth', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Net worth', exact: true })).toBeVisible();

    await addAccount(page, 'House', 'House');
    await addAccount(page, 'Mortgage', 'Mortgage');
    await expect(page.getByText('Loan · amount owed')).toBeVisible();

    await page.getByRole('textbox', { name: 'New balance for House' }).fill('400,000.00');
    await page.getByRole('textbox', { name: 'New balance for Mortgage' }).fill('300000');
    await page.getByRole('button', { name: 'Save balances' }).click();
    await expect(page.getByText('Balances saved')).toBeVisible();

    // House 400,000 − Mortgage 300,000 owed.
    await expect(page.getByText('$100,000.00')).toBeVisible();
    await expect(page.getByText('$400,000.00').first()).toBeVisible();
  });

  test('refuses an amount that is not money, and saves nothing', async ({ page }) => {
    await signIntoApp(page);
    await page.goto('/finance/net-worth');
    await addAccount(page, 'Savings', 'Savings');

    await page.getByRole('textbox', { name: 'New balance for Savings' }).fill('lots');
    await page.getByRole('button', { name: 'Save balances' }).click();
    await expect(page.getByText('Enter amounts like 1,234.56')).toBeVisible();

    const count = await withDb(async (sql) => {
      const [row] = await sql<
        { n: number }[]
      >`select count(*)::int as n from "finance_balance_snapshots"`;
      return row?.n ?? 0;
    });
    expect(count).toBe(0);
  });
});
