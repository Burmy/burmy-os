import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { parseStatement } from '@/server/finance/parse';
import { repairUnescapedQuotes } from '@/server/finance/parse/csv';
import { ParseError } from '@/server/finance/parse/types';

/**
 * BoA writes a Zelle memo's quotation marks into an already-quoted field without
 * escaping them — see `repairUnescapedQuotes`. Built in memory rather than as a
 * fixture file: the statements below are invented, and `tests/fixtures/` is for
 * redacted real exports under the checksum guard.
 */

const NOW = new Date('2026-09-30T00:00:00Z');

function statement(
  rows: readonly string[],
  summary: { begin: string; credits: string; debits: string; end: string },
): Uint8Array {
  const text = [
    'Description,,Summary Amt.',
    `Beginning balance as of 09/01/2026,,"${summary.begin}"`,
    `Total credits,,"${summary.credits}"`,
    `Total debits,,"${summary.debits}"`,
    `Ending balance as of 09/30/2026,,"${summary.end}"`,
    '',
    'Date,Description,Amount,Running Bal.',
    `09/01/2026,Beginning balance as of 09/01/2026,,"${summary.begin}"`,
    ...rows,
    '',
  ].join('\r\n');
  return new TextEncoder().encode(text);
}

describe('repairUnescapedQuotes', () => {
  it('escapes a quoted Zelle memo inside a quoted field', () => {
    const broken =
      '09/14/2026,"Zelle payment from A B for "concert"; Conf# q7w2e9r4t","211.00","2,480.50"';
    expect(repairUnescapedQuotes(broken)).toBe(
      '09/14/2026,"Zelle payment from A B for ""concert""; Conf# q7w2e9r4t","211.00","2,480.50"',
    );
  });

  it('leaves already-escaped quotes alone', () => {
    const valid = '09/14/2026,"Zelle payment from A B for ""concert""; Conf# 1","211.00","1.00"';
    expect(repairUnescapedQuotes(valid)).toBe(valid);
  });

  it('keeps a comma inside a quoted memo inside the field', () => {
    const broken = '09/14/2026,"Zelle payment from A B for "rent, june"; Conf# 1","211.00","1.00"';
    expect(repairUnescapedQuotes(broken)).toBe(
      '09/14/2026,"Zelle payment from A B for ""rent, june""; Conf# 1","211.00","1.00"',
    );
  });

  it('does not touch quotes in an unquoted field, or empty fields', () => {
    const line = 'a,b"c,,"",d\r\ne,f';
    expect(repairUnescapedQuotes(line)).toBe(line);
  });

  it('leaves every committed fixture byte-for-byte unchanged', async () => {
    const dir = path.resolve(process.cwd(), 'tests/fixtures/finance');
    const names = (await readdir(dir)).filter((name) => name.endsWith('.csv'));
    expect(names.length).toBeGreaterThan(0);

    for (const name of names) {
      const text = new TextDecoder('utf-8').decode(await readFile(path.join(dir, name)));
      expect(repairUnescapedQuotes(text), name).toBe(text);
    }
  });
});

describe('a deposit statement with unescaped Zelle memos imports', () => {
  const rows = [
    '09/02/2026,"Zelle payment from A B for "concert"; Conf# q7w2e9r4t","211.00","1,211.00"',
    '09/03/2026,"Zelle payment from C D for "thanks!!"; Conf# 77ab1cdef","55.00","1,266.00"',
    '09/04/2026,"CORNER SHOP 09/04 PURCHASE AUSTIN TX","-10.00","1,256.00"',
  ];

  it('parses, reconciles to the stated totals, and keeps the memo quotes in the description', () => {
    const parsed = parseStatement(
      statement(rows, { begin: '1,000.00', credits: '266.00', debits: '-10.00', end: '1,256.00' }),
      NOW,
    );

    expect(parsed.candidates.map((candidate) => candidate.originalDescription)).toEqual([
      'Zelle payment from A B for "concert"; Conf# q7w2e9r4t',
      'Zelle payment from C D for "thanks!!"; Conf# 77ab1cdef',
      'CORNER SHOP 09/04 PURCHASE AUSTIN TX',
    ]);
    expect(parsed.candidates.map((candidate) => Number(candidate.amountCents))).toEqual([
      -21100, -5500, 1000,
    ]);
  });

  it('a mis-stated total still fails loudly — the repair never hides a bad file', () => {
    expect(() =>
      parseStatement(
        statement(rows, {
          begin: '1,000.00',
          credits: '999.00',
          debits: '-10.00',
          end: '1,256.00',
        }),
        NOW,
      ),
    ).toThrow(ParseError);
  });
});
