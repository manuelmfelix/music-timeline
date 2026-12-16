export interface Csv {
  header: string[];
  rows: Record<string, string>[];
  delimiter: ',' | ';';
}

/** Parses RFC 4180 CSV. Also accepts a BOM and `;`, which Excel writes in some locales. */
export function parseCsv(text: string): Csv {
  const src = text.replace(/^\uFEFF/, '');
  const firstLine = src.split(/\r?\n/, 1)[0] ?? '';
  const delimiter = firstLine.includes(';') && !firstLine.includes(',') ? ';' : ',';

  const records: { line: number; cells: string[] }[] = [];
  let cells: string[] = [];
  let cell = '';
  let quoted = false;
  let line = 1;
  let startLine = 1;
  const endRecord = () => {
    cells.push(cell);
    if (cells.some((c) => c.trim() !== '')) records.push({ line: startLine, cells });
    cells = [];
    cell = '';
  };
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (ch === '\n') line++;
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (src[i + 1] === '"') (cell += '"'), i++;
      else quoted = false;
    } else if (ch === '"' && cell === '') quoted = true;
    else if (ch === delimiter) cells.push(cell), (cell = '');
    else if (ch === '\n') endRecord(), (startLine = line);
    else if (ch !== '\r') cell += ch;
  }
  if (quoted) throw new Error(`CSV line ${startLine}: a quote is never closed`);
  if (cell !== '' || cells.length > 0) endRecord();

  const header = (records.shift()?.cells ?? []).map((h) => h.trim());
  const rows = records.map(({ line: at, cells: values }) => {
    if (values.length > header.length) {
      throw new Error(`CSV line ${at}: ${values.length} values for ${header.length} columns (put quotes around text that contains "${delimiter}")`);
    }
    return Object.fromEntries(header.map((h, i) => [h, (values[i] ?? '').trim()]));
  });
  return { header, rows, delimiter };
}

export function formatCsv({ header, rows, delimiter }: Csv): string {
  const quote = (v: string) => (/[",;\r\n]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v);
  const lines = [header, ...rows.map((r) => header.map((h) => r[h] ?? ''))];
  return lines.map((l) => l.map(quote).join(delimiter) + '\n').join('');
}
