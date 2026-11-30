/**
 * The short, readable merchant name shown on screen — DISPLAY ONLY.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * `normalizeMerchant` (merchant.ts) produces `normalized_merchant`, and it
 * deliberately UNDER-strips: its output feeds `merchant_key`, which merchant
 * memory matches on, so removing too much would merge two merchants (see the
 * CLAUDE.md gotcha). That makes it a poor thing to read: "DD *DOORDASH
 * PIZZAPLACE", "ONLINE SCHEDULED TRANSFER TO SAV 4412", "TACO BUENO 3273".
 *
 * This function is the other half: free to strip aggressively and to change
 * case, because NOTHING reads its output except a human. It never feeds a key,
 * a dedupe check, a filter or an export. Two merchants that display the same
 * here are still two merchants everywhere that matters.
 *
 * An owner's own name for a merchant (`finance_merchant_memory.display_name`)
 * always wins over this; so does any name that is already mixed case, which
 * can only have been typed by hand (bank exports and `normalizeMerchant` are
 * all caps).
 * ─────────────────────────────────────────────────────────────────────────────
 */

const ACCOUNT_KIND: Readonly<Record<string, string>> = {
  CRD: 'card',
  SAV: 'savings',
  CHK: 'checking',
};

/** Brand spellings title-case gets wrong. Keys are upper-case tokens. */
const BRANDS: Readonly<Record<string, string>> = {
  PAYPAL: 'PayPal',
  DOORDASH: 'DoorDash',
  OPENAI: 'OpenAI',
  CHATGPT: 'ChatGPT',
  EBAY: 'eBay',
  YOUTUBE: 'YouTube',
  AIRBNB: 'Airbnb',
  IPHONE: 'iPhone',
  ICLOUD: 'iCloud',
  HEB: 'HEB',
  US: 'US',
  LLC: 'LLC',
  USA: 'USA',
  ATM: 'ATM',
};

/**
 * The part before a `*` that names a payment platform worth keeping: "PAYPAL
 * *JANE" is "PayPal · Jane". Any OTHER short prefix before a `*` is a
 * processor code ("SQ *", "TST*", "WL *", "YSI*") and is dropped.
 */
const PLATFORMS: Readonly<Record<string, string>> = {
  PAYPAL: 'PayPal',
  VENMO: 'Venmo',
  UBER: 'Uber',
  LYFT: 'Lyft',
  AIRBNB: 'Airbnb',
  AMAZON: 'Amazon',
  AMZ: 'Amazon',
  DD: 'DoorDash',
  DOORDASH: 'DoorDash',
  GRUBHUB: 'Grubhub',
  ANTHROPIC: 'Anthropic',
  OPENAI: 'OpenAI',
  APPLE: 'Apple',
  GOOGLE: 'Google',
};

const SMALL_WORDS = new Set(['OF', 'AND', 'THE', 'FOR', 'AT', 'TO', 'IN', 'ON', '&']);

/** A word with no vowel ("HEB", "NTTA", "BKG") reads as an initialism; keep it upper case. */
function looksLikeInitialism(word: string): boolean {
  return word.length <= 4 && !/[AEIOUY]/.test(word);
}

function titleWord(word: string, first: boolean): string {
  const upper = word.toUpperCase();
  if (BRANDS[upper]) return BRANDS[upper];
  // A part with digits stays as written ("AREA15", "N8N"); letter-only parts
  // beside it are title-cased ("7-ELEVEN" → "7-Eleven").
  if (/\d/.test(word)) {
    return upper
      .split('-')
      .map((part) => {
        // A word with a trailing number ("CLOUD1", "AREA15") reads as a word.
        if (/^[A-Z]{3,}\d+$/.test(part)) return part[0] + part.slice(1).toLowerCase();
        return /\d/.test(part) || part.length <= 1 ? part : part[0] + part.slice(1).toLowerCase();
      })
      .join('-');
  }
  if (!first && SMALL_WORDS.has(upper)) return upper === '&' ? '&' : upper.toLowerCase();
  if (looksLikeInitialism(upper)) return upper;
  // Capitalise after a hyphen ("In-N-Out", "Chick-Fil-A"), not after an
  // apostrophe ("Buc-Ee's", not "Buc-Ee'S") or a dot ("Apple.com").
  return upper
    .toLowerCase()
    .replace(/(^|-)([a-z])/g, (_, sep: string, letter: string) => sep + letter.toUpperCase());
}

function titleCase(text: string): string {
  return text
    .split(' ')
    .filter((word) => word !== '')
    .map((word, index) => titleWord(word, index === 0))
    .join(' ');
}

/** A trailing token that is a store/terminal/reference number, not part of the name. */
function isNumberish(token: string): boolean {
  return (
    /^#?\d{3,}$/.test(token) || /^#?[A-Z]?-?\d{3,}[A-Z]*$/.test(token) || /^\d{5,}\w*$/.test(token)
  );
}

function stripTrailingNumbers(text: string): string {
  // Glued store numbers: "SHELL OIL12885463013" → "SHELL OIL".
  let working = text.replace(/([A-Z])\d{5,}$/, '$1');
  const tokens = working.split(' ');
  while (tokens.length > 1 && isNumberish(tokens[tokens.length - 1]!)) tokens.pop();
  working = tokens.join(' ');
  return working;
}

/** Bank boilerplate after a date: "APPLE CASH BALANCE ADD 07/13 PMNT SENT" → "APPLE CASH BALANCE ADD". */
function stripDateTail(text: string): string {
  return text.replace(/\s+\d{2}\/\d{2}\b.*$/, '').trim();
}

function transferName(text: string): string | null {
  const to =
    /^ONLINE (?:BANKING |SCHEDULED |RECURRING )?(TRANSFER|PAYMENT) TO (CRD|SAV|CHK) (\d{4})\b/.exec(
      text,
    );
  if (to) {
    const kind = ACCOUNT_KIND[to[2]!]!;
    return to[1] === 'PAYMENT' && to[2] === 'CRD'
      ? `Card payment · ${to[3]}`
      : `Transfer to ${kind} · ${to[3]}`;
  }
  const from = /^(?:ONLINE BANKING )?(?:PAYMENT|TRANSFER) FROM (CRD|SAV|CHK) (\d{4})\b/.exec(text);
  if (from) return `Payment from ${ACCOUNT_KIND[from[1]!]!} · ${from[2]}`;
  return null;
}

function zelleName(text: string): string | null {
  const zelle = /^ZELLE (?:PAYMENT |TRANSFER )?(FROM|TO) (.+?)(?:\s+FOR\b|\s*;|\s+CONF#|$)/.exec(
    text,
  );
  if (!zelle) return null;
  return `Zelle ${zelle[1]!.toLowerCase()} ${titleCase(zelle[2]!)}`;
}

/** "PAYPAL *JANE" → "PayPal · Jane"; "SQ *CORNER CAFE" → "Corner Cafe". */
function splitPlatform(text: string): { platform: string | null; rest: string } {
  const star = text.indexOf('*');
  if (star === -1) return { platform: null, rest: text };

  const left = text.slice(0, star).trim();
  let rest = text.slice(star + 1).trim();
  const platform = PLATFORMS[left.replace(/[^A-Z]/g, '')] ?? null;

  // "DD *DOORDASH PIZZAPLACE" repeats the platform inside the rest.
  if (platform === 'DoorDash') rest = rest.replace(/^DOORDASH\s*/, '');
  // "UBER *EATS" is a product, not a merchant behind a platform.
  if (platform === 'Uber' && /^EATS\b/.test(rest)) return { platform: null, rest: 'UBER EATS' };

  // A left side that is neither a platform nor a short processor code is part
  // of the name ("ROVER.COM* PET SVCS." keeps "ROVER.COM").
  if (platform === null && left.length > 5) return { platform: null, rest: `${left} ${rest}` };
  return { platform, rest };
}

export function displayMerchantName(
  normalizedMerchant: string | null,
  originalDescription = '',
): string {
  const source = (normalizedMerchant ?? originalDescription).replace(/\s+/g, ' ').trim();
  if (source === '') return originalDescription.trim();

  // Mixed case can only have been typed by a person. Leave it exactly alone.
  if (source !== source.toUpperCase()) return source;

  const transfer = transferName(source);
  if (transfer) return transfer;
  const zelle = zelleName(source);
  if (zelle) return zelle;

  let working = stripDateTail(source).replace(/^[*#]+\s*/, '');
  const { platform, rest } = splitPlatform(working);
  working = rest;

  // A platform's trailing two-letter state ("UBER *TRIP CA") and any
  // reference-shaped token ("AIRBNB * HM43848BXP") are noise after the star.
  if (platform) {
    working = working.replace(/\s+[A-Z]{2}$/, '');
    working = working
      .split(' ')
      .filter((token) => !(/\d/.test(token) && /[A-Z]/.test(token) && token.length >= 6))
      .join(' ');
  }

  working = working
    .replace(/^WWW\s+/, '')
    .replace(/\s+COM$/, '')
    // A leading store number glued on with a hyphen: "20459-CRUNCH FITNE".
    .replace(/^\d{3,}-/, '');
  working = stripTrailingNumbers(working);
  // A truncated location suffix: "VELVET TACO - NOR" → "VELVET TACO".
  working = working.replace(/\s+-\s*(\S{0,6})?$/, '').trim();

  const name = titleCase(working);
  if (platform && name !== '' && name.toUpperCase() !== platform.toUpperCase())
    return `${platform} · ${name}`;
  if (platform) return platform;
  return name === '' ? titleCase(source) : name;
}
