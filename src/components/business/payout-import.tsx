"use client";
import { useState } from "react";
import { Trash2 } from "lucide-react";
import { checkRows, CSV_HEADER, MAX_CSV_ROWS, readPayoutCsv, totals, type CsvRow } from "@/lib/payout-csv";
import { payoutsClient } from "@/lib/payouts";
import { privateErrorMessage } from "@/lib/private-payments";

const SAMPLE = `data:text/csv;charset=utf-8,${encodeURIComponent(`${CSV_HEADER}\r\n`)}`;
const FIELDS = ["recipient", "asset", "amount", "reference"] as const;

/** Read a CSV here, show every row and its problems, and ask for the good rows only after the person confirms. */
export function PayoutImport({ id, onDone }: { id: string; onDone: (count: number) => void }) {
  const [rows, setRows] = useState<CsvRow[] | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function read(file: File | undefined) {
    setError(""); setRows(null);
    if (!file) return;
    if (file.size > 3_000_000) return setError("This file is too large. Use up to 500 payments in one file.");
    try { setRows(readPayoutCsv(await file.text())); } catch (e) { setError(e instanceof Error ? e.message : "This file couldn't be read."); }
  }
  const good = rows?.filter((r) => !r.problem) ?? [];
  const bad = (rows?.length ?? 0) - good.length;
  const twins = good.filter((r) => r.duplicateOf !== null).length;
  const edit = (rowId: string, field: (typeof FIELDS)[number], value: string) =>
    setRows((all) => all && checkRows(all.map((r) => (r.id === rowId ? { ...r, [field]: field === "asset" ? value.trim().toUpperCase() : field === "reference" ? value : value.trim() } : r))));
  const drop = (keep: (r: CsvRow) => boolean) => setRows((all) => all && checkRows(all.filter(keep)));
  async function confirm() {
    setBusy(true); setError("");
    // Each row keeps its id, so trying again after a lost connection can't ask twice.
    try { await payoutsClient.create(id, good.map(({ id: rowId, recipient, asset, amount, reference }) => ({ id: rowId, recipient, asset: asset as "EURC" | "USDC", amount, reference }))); onDone(good.length); }
    catch (e) { setError(`${privateErrorMessage(e)} Check the list of payouts: part of the file may already be there.`); }
    finally { setBusy(false); }
  }
  return (
    <section className="sb-panel grid gap-6 md:!p-8" aria-labelledby="import-title">
      <div className="grid gap-1">
        <h2 id="import-title" className="sb-section-title">Import payouts from a file</h2>
        <p className="m-0 text-[15px] text-ink-2">A CSV file with the columns recipient, asset, amount and reference, up to {MAX_CSV_ROWS} payments. It&apos;s read in this browser. Nothing is sent until you confirm below. <a className="sb-link" href={SAMPLE} download="payouts.csv">Get an empty file</a></p>
      </div>
      <label className="sb-field"><span>CSV file</span><input type="file" accept=".csv,text/csv" className="sb-input !h-auto !py-3" onChange={(e) => void read(e.target.files?.[0])} /></label>
      {error ? <p className="sb-field-error m-0" role="alert">{error}</p> : null}
      {rows ? <>
        <div className="grid gap-2" role="status" data-testid="import-summary">
          <p className="m-0"><strong>{good.length} ready</strong>{bad ? ` · ${bad} with a problem` : ""}{twins ? ` · ${twins} may be repeated` : ""}</p>
          {totals(rows).map((t) => <p key={t.asset} className="m-0 sb-amount">{t.amount} {t.asset} <span className="text-[14px] text-ink-2">in {t.count} {t.count === 1 ? "payment" : "payments"}</span></p>)}
        </div>
        {bad ? <div><button type="button" className="sb-btn sb-btn-secondary sb-btn-sm" onClick={() => drop((r) => !r.problem)}>Leave out the {bad} with a problem</button></div> : null}
        <div className="max-h-[480px] overflow-auto rounded-[12px] border border-line" tabIndex={0} role="region" aria-label="Preview of the file">
          <table className="w-full min-w-[640px] border-collapse text-left text-[14px]">
            <thead className="sticky top-0 bg-surface"><tr>{["Line", "Recipient", "Amount", "Reference", "Check", ""].map((h, i) => <th key={i} scope="col" className="px-3 py-2 font-medium text-ink-2">{h || <span className="sb-sr-only">Actions</span>}</th>)}</tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t border-line align-top">
                  <th scope="row" className="px-3 py-2 font-normal text-ink-2">{r.line}</th>
                  {editing === r.id ? (
                    <td colSpan={3} className="px-3 py-2"><div className="grid gap-2 md:grid-cols-2">
                      {FIELDS.map((f) => <label key={f} className="sb-field"><span className="capitalize">{f}</span><input className="sb-input !min-h-10 !text-[14px]" defaultValue={r[f]} onBlur={(e) => edit(r.id, f, e.target.value)} maxLength={4200} spellCheck={false} /></label>)}
                    </div></td>
                  ) : <>
                    <td className="sb-mono max-w-[220px] truncate px-3 py-2" title={r.recipient}>{r.recipient || "—"}</td>
                    <td className="sb-amount whitespace-nowrap px-3 py-2">{r.amount || "—"} {r.asset}</td>
                    <td className="max-w-[200px] break-words px-3 py-2">{r.reference}</td>
                  </>}
                  <td className={`px-3 py-2 ${r.problem ? "text-danger" : "text-ink-2"}`}>{r.problem ?? (r.duplicateOf !== null ? `Same as line ${r.duplicateOf}` : "Ready")}</td>
                  <td className="whitespace-nowrap px-3 py-2">
                    <button type="button" className="sb-btn sb-btn-ghost sb-btn-sm" aria-label={`${editing === r.id ? "Done with" : "Fix"} line ${r.line}`} onClick={() => setEditing(editing === r.id ? null : r.id)}>{editing === r.id ? "Done" : "Fix"}</button>
                    <button type="button" className="sb-icon-btn" aria-label={`Leave out line ${r.line}`} onClick={() => drop((x) => x.id !== r.id)}><Trash2 size={15} aria-hidden /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="m-0 text-[14px] text-ink-2">Each payment needs a teammate&apos;s approval, like a single payout. Your team and StealthBridge&apos;s service can see these requests. Stellar never shows recipients or amounts.</p>
        <div><button type="button" className="sb-btn sb-btn-primary" disabled={busy || good.length === 0 || bad > 0} aria-busy={busy} onClick={() => void confirm()}>{bad ? "Fix or leave out the problems first" : `Ask for approval of ${good.length} ${good.length === 1 ? "payout" : "payouts"}`}</button></div>
      </> : null}
    </section>
  );
}
