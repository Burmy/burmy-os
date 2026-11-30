import { describe, expect, it } from 'vitest';

import { displayMerchantName } from '@/server/finance/merchant-display';

/**
 * Display-only short names. The inputs are SYNTHETIC — the same SHAPES as the
 * owner's real `normalized_merchant` values (verified against production on
 * 2026-11-30), with invented names, people and account digits.
 */
describe('displayMerchantName', () => {
  it.each([
    // The owner's own account movements: BoA's phrasing, with the last four kept.
    ['ONLINE BANKING PAYMENT TO CRD 9903', 'Card payment · 9903'],
    ['ONLINE SCHEDULED TRANSFER TO SAV 4412', 'Transfer to savings · 4412'],
    ['ONLINE BANKING TRANSFER TO SAV 4412', 'Transfer to savings · 4412'],
    ['ONLINE RECURRING TRANSFER TO CHK 5531 ; DOE', 'Transfer to checking · 5531'],
    ['PAYMENT FROM CHK 2288', 'Payment from checking · 2288'],
    // Zelle: who, not the memo.
    ['ZELLE PAYMENT FROM JANE DOE FOR "CONCERT"; CONF# Q7W2E9R4T', 'Zelle from Jane Doe'],
    ['ZELLE PAYMENT TO JOHN ROE CONF# ABC123', 'Zelle to John Roe'],
    // Platforms keep their brand; processor codes go.
    ['PAYPAL *JDOE 10/29 PMNT SENT', 'PayPal · Jdoe'],
    ['VENMO *JANE DOE 10/29 PMNT SENT', 'Venmo · Jane Doe'],
    ['DD *DOORDASH PIZZAPLACE', 'DoorDash · Pizzaplace'],
    ['DD *NAANSPOT', 'DoorDash · Naanspot'],
    ['UBER *TRIP CA', 'Uber · Trip'],
    ['UBER *EATS CA', 'Uber Eats'],
    ['AIRBNB * HM12345ABC 07/13 PURCHASE', 'Airbnb'],
    ['WL *STEAM PURCHASE', 'Steam Purchase'],
    ['SQ *CORNER CAFE', 'Corner Cafe'],
    ['ROVER.COM* PET SVCS.', 'Rover.com Pet Svcs.'],
    // Store numbers and truncated location suffixes.
    ['TACO BUENO 3273', 'Taco Bueno'],
    ['PETCO 0444', 'Petco'],
    ['TARGET T-2409', 'Target'],
    ['SHELL OIL12885463013', 'Shell Oil'],
    ['SHELL OIL 542042004QPS', 'Shell Oil'],
    ['VELVET TACO - NOR', 'Velvet Taco'],
    ['NERVOUS CAFE -', 'Nervous Cafe'],
    ['WWW COSTCO COM', 'Costco'],
    // Case: initialisms stay upper, hyphenated names capitalise each part.
    ['H-E-B', 'H-E-B'],
    ['IN-N-OUT', 'In-N-Out'],
    ["BUC-EE'S", "Buc-Ee's"],
    ['HEB CURBSIDE', 'HEB Curbside'],
    ['HUMANE SOCIETY OF', 'Humane Society of'],
    ['PF SPRINGFIELD A', 'PF Springfield A'],
    ['CHATGPT SUBSCR', 'ChatGPT Subscr'],
    ['*ACME PAYROLL', 'Acme Payroll'],
    ['7-ELEVEN', '7-Eleven'],
    ['AREA15', 'Area15'],
    ['N8N CLOUD1', 'N8N Cloud1'],
    ['ABC*20459-CRUNCH FITNE', 'Crunch Fitne'],
    ['WISE US INC.', 'Wise US Inc.'],
    ['APPLE CASH BALANCE ADD 07/13 PMNT SENT', 'Apple Cash Balance Add'],
  ])('%s → %s', (input, expected) => {
    expect(displayMerchantName(input)).toBe(expected);
  });

  it('leaves a hand-typed (mixed case) name exactly as typed', () => {
    expect(displayMerchantName('Petco')).toBe('Petco');
    expect(displayMerchantName('eBay refund')).toBe('eBay refund');
  });

  it('falls back to the raw description when there is no merchant name', () => {
    expect(displayMerchantName(null, 'SOME RAW TEXT')).toBe('Some Raw Text');
    expect(displayMerchantName(null, '')).toBe('');
  });

  it('never returns an empty name for a non-empty input', () => {
    for (const input of ['#1234', '12345', '* ', 'DD *DOORDASH', 'X - Y']) {
      expect(displayMerchantName(input).length).toBeGreaterThan(0);
    }
  });
});
