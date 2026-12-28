/**
 * Minimal, dependency-free CSV parser & serializer (RFC 4180 subset:
 * quoted fields, escaped quotes, CRLF).
 * Used server-side for lead import/export.
 */

/** Parse a CSV string into records keyed by the header row. */
export function parseCsv(text: string, opts: { delimiter?: string } = {}): Record<string, string>[] {
  const delimiter = opts.delimiter ?? ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  const src = text.replace(/^\uFEFF/, ''); // strip BOM
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') { inQuotes = true; continue; }
    if (ch === delimiter) { row.push(field); field = ''; continue; }
    if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
      continue;
    }
    field += ch;
  }
  // last field/row
  row.push(field);
  if (row.length > 1 || row[0] !== '') rows.push(row);

  if (rows.length === 0) return [];
  const header = rows[0].map((h) => h.trim());
  return rows.slice(1).map((cells) => {
    const record: Record<string, string> = {};
    header.forEach((key, idx) => {
      record[key] = (cells[idx] ?? '').trim();
    });
    return record;
  });
}

function escapeCsvField(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\r\n]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
  return str;
}

/** Serialize rows to CSV (without BOM — callers prepend it for Excel). */
export function serializeCsv(
  rows: Array<Record<string, unknown>>,
  columns?: string[],
): string {
  const cols = columns ?? (rows[0] ? Object.keys(rows[0]) : []);
  if (cols.length === 0) return '';
  // header is always emitted, even for an empty result set
  const lines = [cols.map(escapeCsvField).join(',')];
  for (const row of rows) {
    lines.push(cols.map((c) => escapeCsvField(row[c])).join(','));
  }
  return lines.join('\r\n');
}

export const CSV_BOM = '\uFEFF';
