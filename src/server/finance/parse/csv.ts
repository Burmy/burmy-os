import Papa from 'papaparse';

import { ParseError } from './types';
import { hasAllColumns, normalizeHeaderName } from './signature';

/**
 * Raw bytes → rows of strings. No interpretation beyond splitting.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHY THIS TAKES BYTES AND NOT A STRING
 *
 * Because encoding and the byte-order mark are part of the problem. A caller that
 * has already decoded has already made a decision — and if it decoded with the
 * wrong assumption, a BOM survives as a zero-width character glued to the first
 * header cell, so `Date` never matches `date` and the whole file looks like an
 * unknown format. Taking bytes keeps that decision here, where it is tested.
 * ─────────────────────────────────────────────────────────────────────────────
 */

/** ≤50k rows. Beyond this a file is not a monthly statement. */
const MAX_ROWS = 50_000;

/** ≤4KB per cell. */
const MAX_CELL_LENGTH = 4096;

/**
 * Decode as UTF-8 and strip a leading BOM.
 *
 * `TextDecoder('utf-8')` does not remove U+FEFF; only the `ignoreBOM: false`
 * default *interprets* it, and Node's implementation still leaves it in place for
 * a stream decoded in one shot. Stripping explicitly is the reliable form, and it
 * is asserted by a fixture whose bytes begin with EF BB BF.
 */
function decodeUtf8(bytes: Uint8Array): string {
  const text = new TextDecoder('utf-8').decode(bytes);
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

/**
 * Escape the quotes Bank of America forgets to escape.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * BoA's deposit export writes a Zelle memo containing quotation marks verbatim
 * inside an already-quoted field:
 *
 *   09/14/2026,"Zelle payment from A B for "concert"; Conf# x1","211.00","2,480.50"
 *
 * Valid CSV needs `""concert""`. Papa sees the quote before `concert` as the end
 * of the field and fails with a quote error — every statement whose month had a
 * quoted Zelle memo refused to import until the owner hand-edited the file.
 *
 * THE RULE. Inside a quoted field, a `"` can only legitimately be one of two
 * things: half of an escaped `""` pair, or the closing quote — and a closing
 * quote is always followed by a comma, a line break, or the end of the file. A
 * `"` followed by anything else (`"concert` → `c`, `concert"` → `;`) cannot close
 * the field, so it is a literal quote and is doubled. A well-formed file has no
 * such quote, so it passes through byte-for-byte unchanged.
 *
 * WHY THIS IS SAFE TO DO AUTOMATICALLY. A wrong guess here cannot produce a
 * quietly wrong import. It could only shift where a field ends, which changes
 * the column count (`zipRow` refuses a ragged row) or moves digits between
 * fields (the deposit export's stated totals and every running balance are
 * re-checked to the cent). The failure mode of a bad repair is the same loud
 * parse error as no repair at all.
 *
 * The one shape it cannot untangle is a memo quote immediately followed by the
 * field's own closing quote (`for "hi""`), which is genuinely ambiguous with an
 * escaped pair. BoA always follows a Zelle memo with `; Conf#`, so it does not
 * arise there; if it ever does, the row fails the column count, as it would
 * without this function.
 * ─────────────────────────────────────────────────────────────────────────────
 */
export function repairUnescapedQuotes(text: string): string {
  let out = '';
  let inQuotes = false;
  let atFieldStart = true;

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i]!;

    if (!inQuotes) {
      if (char === '"' && atFieldStart) {
        inQuotes = true;
        atFieldStart = false;
      } else {
        atFieldStart = char === ',' || char === '\n' || char === '\r';
      }
      out += char;
      continue;
    }

    if (char !== '"') {
      out += char;
      continue;
    }

    const next = text[i + 1];
    if (next === '"') {
      // An escaped pair, already valid.
      out += '""';
      i += 1;
    } else if (next === undefined || next === ',' || next === '\n' || next === '\r') {
      // The closing quote.
      out += '"';
      inQuotes = false;
    } else {
      // Cannot close the field here, so it is a literal quote. Escape it.
      out += '""';
    }
  }

  return out;
}

export interface RawLines {
  /** Every physical line, in order, 0-based. */
  readonly rows: readonly string[][];
  /** `\r\n` or `\n`, as observed. Recorded because it is a format fingerprint. */
  readonly lineEnding: '\r\n' | '\n';
}

/**
 * Split the whole file into cells WITHOUT treating any row as a header.
 *
 * Papa Parse is asked for `header: false` on purpose. With `header: true` it takes
 * row ONE as the header, and a BoA deposit export's row one is
 * `Description,,Summary Amt.` — the summary block, not the transactions. Every
 * subsequent row would then be keyed by the wrong names and the transaction table
 * would parse as garbage that still looked structurally valid.
 */
export function splitCells(bytes: Uint8Array): RawLines {
  const text = repairUnescapedQuotes(decodeUtf8(bytes));
  const lineEnding = text.includes('\r\n') ? '\r\n' : '\n';

  const result = Papa.parse<string[]>(text, {
    header: false,
    skipEmptyLines: false,
    // Quotes must be honoured: descriptions contain commas ("DOE,JORDAN") and a
    // naive split would shift every following column.
    quoteChar: '"',
    escapeChar: '"',
  });

  // Papa reports quote problems as errors; a malformed quote can silently swallow
  // the rest of a file, so it fails rather than truncating.
  const fatal = result.errors.find((error) => error.type === 'Quotes');
  if (fatal) {
    throw new ParseError(`unterminated quoted field`, (fatal.row ?? 0) + 1);
  }

  const rows = result.data.map((row) => row.map((cell) => cell ?? ''));

  if (rows.length > MAX_ROWS) {
    throw new ParseError(`file has more than ${MAX_ROWS} rows`);
  }

  for (const [index, row] of rows.entries()) {
    for (const cell of row) {
      if (cell.length > MAX_CELL_LENGTH) {
        throw new ParseError(`a cell exceeds ${MAX_CELL_LENGTH} characters`, index + 1);
      }
    }
  }

  return { rows, lineEnding };
}

export interface HeaderLocation {
  /** 0-based index into `rows`. */
  readonly index: number;
  readonly headers: readonly string[];
}

/**
 * Find the row that is really the header.
 *
 * Scans for the FIRST row containing every required column, rather than assuming
 * position. That is what lets a deposit export carry five preamble lines and a
 * blank line above its real header — and what stops the summary block, which also
 * has a `Description` column, from being mistaken for it.
 *
 * Returns null when no row qualifies, so the caller can fall through to the
 * generic mapper instead of guessing.
 */
export function locateHeader(
  rows: readonly string[][],
  required: readonly string[],
): HeaderLocation | null {
  for (const [index, row] of rows.entries()) {
    if (row.length === 0) continue;
    if (hasAllColumns(row, required)) return { index, headers: row };
  }
  return null;
}

/**
 * Zip a data row against the header row.
 *
 * Ragged rows are NOT padded or truncated into shape. A row with the wrong column
 * count means the parse has lost alignment, and quietly filling the gap with an
 * empty string is how a shifted amount column becomes a plausible wrong number.
 */
export function zipRow(
  headers: readonly string[],
  row: readonly string[],
  lineNumber: number,
): Record<string, string> {
  if (row.length !== headers.length) {
    throw new ParseError(
      `expected ${headers.length} columns, found ${row.length}`,
      lineNumber,
    );
  }

  const fields: Record<string, string> = {};
  for (const [index, header] of headers.entries()) {
    const name = normalizeHeaderName(header);
    if (name === '') continue;
    fields[name] = (row[index] ?? '').trim();
  }
  return fields;
}
