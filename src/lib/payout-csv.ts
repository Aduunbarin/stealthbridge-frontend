/**
 * Reads a payouts CSV in this browser. Nothing is uploaded, logged or
 * reported; each row is checked by the SDK before it can be requested.
 */
import { checkNewPayout } from "@stealthbridge/sdk/business";

export type PayoutAssetCode = "EURC" | "USDC";
export type CsvRow = {
  id: string; line: number; recipient: string; asset: string; amount: string; reference: string;
  /** Why the row can't be requested, in plain words; null when it can. */
  problem: string | null;
  /** Worth a look, but allowed: the same recipient, asset and amount as an earlier row. */
  duplicateOf: number | null;
};
export const MAX_CSV_ROWS = 500;
export const CSV_HEADER = "recipient,asset,amount,reference";

/** RFC 4180: quoted fields, doubled quotes, commas and line breaks inside quotes. `;` works too, as spreadsheets in some countries save it. */
export function splitCsv(text: string): { line: number; cells: string[] }[] {
  const src = text.replace(/^\uFEFF/, "");
  const first = src.slice(0, src.search(/[\r\n]|$/));
  const comma = first.includes(";") && !first.includes(",") ? ";" : ",";
  const rows: { line: number; cells: string[] }[] = [];
  let cells: string[] = [], cell = "", quoted = false, line = 1, start = 1;
  const endRow = () => { cells.push(cell); cell = ""; if (cells.some((c) => c.trim() !== "")) rows.push({ line: start, cells }); cells = []; };
  for (let i = 0; i < src.length; i++) {
    const c = src[i]!;
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else { if (c === "\n") line++; cell += c; }
    } else if (c === '"' && cell.trim() === "") { cell = ""; quoted = true; }
    else if (c === comma) { cells.push(cell); cell = ""; }
    else if (c === "\r") { if (src[i + 1] !== "\n") { endRow(); start = ++line; } }
    else if (c === "\n") { endRow(); start = ++line; }
    else cell += c;
  }
  if (quoted) throw new Error("A quoted cell in this file never ends. Save it again from your spreadsheet.");
  endRow();
  return rows;
}

const key = (r: Pick<CsvRow, "recipient" | "asset" | "amount">) => {
  const amount = /^\d+(\.\d+)?$/.test(r.amount) ? r.amount.replace(/^0+(?=\d)/, "").replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "") : r.amount;
  return `${r.recipient}|${r.asset}|${amount}`;
};

/** Checks every row again, e.g. after one was edited or removed. */
export function checkRows(rows: CsvRow[]): CsvRow[] {
  const seen = new Map<string, number>();
  return rows.map((r) => {
    let problem: string | null = null;
    if (/^[=+\-@\t\r]/.test(r.reference)) problem = "The reference looks like a spreadsheet formula. Start it with a letter or number.";
    else if (r.asset !== "EURC" && r.asset !== "USDC") problem = "Choose EURC or USDC.";
    else {
      try { checkNewPayout({ id: r.id, recipient: r.recipient, asset: r.asset, amount: r.amount, reference: r.reference }); }
      catch (e) { problem = e instanceof Error ? e.message : "Check this row."; }
    }
    const k = key(r), earlier = seen.get(k) ?? null;
    if (earlier === null) seen.set(k, r.line);
    return { ...r, problem, duplicateOf: problem ? null : earlier };
  });
}

export function readPayoutCsv(text: string, newId: () => string = () => crypto.randomUUID()): CsvRow[] {
  const [head, ...body] = splitCsv(text);
  const names = head?.cells.map((c) => c.trim().toLowerCase()) ?? [];
  const at = (name: string) => names.indexOf(name);
  if (at("recipient") < 0 || at("asset") < 0 || at("amount") < 0) throw new Error(`The first line must name the columns: ${CSV_HEADER}`);
  if (body.length === 0) throw new Error("This file has no payments under the column names.");
  if (body.length > MAX_CSV_ROWS) throw new Error(`This file has ${body.length} payments. Use up to ${MAX_CSV_ROWS} in one file.`);
  const ref = at("reference");
  return checkRows(body.map(({ line, cells }) => {
    const cell = (i: number) => (i < 0 ? "" : (cells[i] ?? "").trim());
    return { id: newId(), line, recipient: cell(at("recipient")), asset: cell(at("asset")).toUpperCase(), amount: cell(at("amount")), reference: cell(ref), problem: null, duplicateOf: null };
  }));
}

/** Exact totals per asset of the rows that can be requested (7 decimals, no floating point). */
export function totals(rows: CsvRow[]): { asset: string; amount: string; count: number }[] {
  const sums = new Map<string, { units: bigint; count: number }>();
  for (const r of rows) {
    if (r.problem) continue;
    const [whole, frac = ""] = r.amount.split(".");
    const t = sums.get(r.asset) ?? { units: BigInt(0), count: 0 };
    sums.set(r.asset, { units: t.units + BigInt(`${whole}${frac.padEnd(7, "0")}`), count: t.count + 1 });
  }
  return [...sums].sort(([a], [b]) => (a < b ? -1 : 1)).map(([asset, { units, count }]) => {
    const s = units.toString().padStart(8, "0"), frac = s.slice(-7).replace(/0+$/, "");
    return { asset, count, amount: frac ? `${s.slice(0, -7)}.${frac}` : s.slice(0, -7) };
  });
}
