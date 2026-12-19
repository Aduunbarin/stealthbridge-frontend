"use client";
import { Form } from "@/components/ui/form";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { CircleAlert, RefreshCw, Trash2, UserPlus, UsersRound } from "lucide-react";
import {
  listAccountBeneficiaries, removeAccountBeneficiary, saveAccountBeneficiary,
  validBeneficiaryLabel, type AccountBeneficiary,
} from "@/lib/account-beneficiaries";
import { checkRecipient, payableAddressKind, type RecipientCheck } from "@/lib/recipient-check";
import { parseStellarAddress } from "@/lib/stellar-address";

const MAX = 25;
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-6)}`;

type Load = { state: "loading" } | { state: "unavailable" } | { state: "ready"; items: AccountBeneficiary[] };

/**
 * Saved recipients for personal payments. Records live in the backend
 * (account-scoped). Adding checks the address on Stellar Testnet; that proves
 * the account exists, never who owns it.
 */
export function Recipients({ address }: { address: string }) {
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [name, setName] = useState("");
  const [to, setTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pendingMissing, setPendingMissing] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoad({ state: "loading" });
    try {
      const dir = await listAccountBeneficiaries(address);
      setLoad({ state: "ready", items: dir.items.filter((i) => i.flow === "personal") });
    } catch {
      setLoad({ state: "unavailable" });
    }
  }, [address]);

  useEffect(() => {
    const t = setTimeout(() => void refresh(), 0);
    return () => clearTimeout(t);
  }, [refresh]);

  const items = load.state === "ready" ? load.items : [];
  const parsed = parseStellarAddress(to);
  const addressError =
    to === "" ? "" :
    !parsed ? "That isn't a valid Stellar address." :
    !payableAddressKind(to) ? "Addresses with a routing ID (starting with M or W) and contract addresses (starting with C) can't be paid yet." :
    to === address ? "That's your own sign-in address." :
    items.some((i) => i.recipient_address === to) ? "You've already saved this recipient." : "";
  const nameOk = validBeneficiaryLabel(name.trim()) && name.trim().length > 0;
  const canAdd = nameOk && parsed !== null && addressError === "" && items.length < MAX;

  async function save(force: boolean) {
    setBusy(true); setError(""); setNotice("");
    try {
      if (!force) {
        const check: RecipientCheck = await checkRecipient(to);
        if (check === "missing") { setPendingMissing(to); return; }
        if (check === "unsupported") { setError("This address can't be paid yet."); return; }
        if (check === "unavailable") setNotice("We couldn't check this address on Stellar right now. It was saved; check it before paying.");
      }
      const dir = await saveAccountBeneficiary(address, { id: crypto.randomUUID(), recipient_address: to, label: name.trim(), flow: "personal" });
      setLoad({ state: "ready", items: dir.items.filter((i) => i.flow === "personal") });
      setName(""); setTo(""); setPendingMissing(null);
      setNotice((n) => n || `${name.trim()} was saved.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "The recipient couldn't be saved.");
    } finally {
      setBusy(false);
    }
  }

  async function remove(item: AccountBeneficiary) {
    setBusy(true); setError(""); setNotice("");
    try {
      const dir = await removeAccountBeneficiary(address, item.id);
      setLoad({ state: "ready", items: dir.items.filter((i) => i.flow === "personal") });
      setConfirmRemove(null);
      setNotice(`${item.label} was removed.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "The recipient couldn't be removed.");
    } finally {
      setBusy(false);
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (canAdd && !busy) void save(false);
  }

  if (load.state === "unavailable") {
    return (
      <div className="sb-alert" data-tone="danger" role="alert">
        <span>Saved recipients aren&apos;t available right now. Nothing was changed.</span>
        <button type="button" className="sb-link" onClick={() => void refresh()}><RefreshCw size={14} aria-hidden /> Try again</button>
      </div>
    );
  }

  return (
    <>
      <section className="sb-card" aria-labelledby="add-recipient-title">
        <div className="sb-card-intro">
          <h2 id="add-recipient-title">Add a recipient</h2>
          <p>Save someone you pay often. We check the address exists on Stellar; we can&apos;t confirm who owns it.</p>
        </div>
        <Form className="sb-recipient-form" onSubmit={submit}>
          <label className="sb-field">
            <span>Name</span>
            <input className="sb-input" value={name} maxLength={48} autoComplete="off" placeholder="e.g. Mum, Landlord"
              onChange={(e) => { setName(e.target.value); setPendingMissing(null); }} />
          </label>
          <label className="sb-field">
            <span>Stellar address</span>
            <input className="sb-input sb-mono" value={to} maxLength={69} spellCheck={false} autoComplete="off" placeholder="G… or C…"
              aria-invalid={addressError !== ""} aria-describedby="recipient-address-hint"
              onChange={(e) => { setTo(e.target.value.trim().toUpperCase()); setPendingMissing(null); }} />
            <span id="recipient-address-hint" className={addressError ? "sb-field-error" : "sb-field-hint"}>
              {addressError || "A Stellar account (G…) or smart account (C…)."}
            </span>
          </label>
          <div className="sb-form-actions">
            <button type="submit" className="sb-btn sb-btn-primary" disabled={!canAdd || busy}>
              <UserPlus size={15} aria-hidden /> {busy ? "Checking…" : "Save recipient"}
            </button>
            {items.length >= MAX ? <span className="sb-subtle">You can save up to {MAX} recipients.</span> : null}
          </div>
        </Form>
        {pendingMissing === to && to ? (
          <div className="sb-alert" data-tone="warning" role="alert" style={{ marginTop: 16 }}>
            <CircleAlert size={16} aria-hidden />
            <span><strong>This address doesn&apos;t exist on Stellar Testnet yet.</strong> Payments to it will fail until its owner creates it.{" "}
              <button type="button" className="sb-link" disabled={busy} onClick={() => void save(true)}>Save anyway</button></span>
          </div>
        ) : null}
        {error ? <p className="sb-alert" data-tone="danger" role="alert" style={{ marginTop: 16 }}>{error}</p> : null}
        {notice ? <p className="sb-alert" data-tone="success" role="status" style={{ marginTop: 16 }}>{notice}</p> : null}
      </section>

      <section className="sb-card sb-card-flush" aria-labelledby="saved-recipients-title">
        <div className="sb-card-head">
          <h2 id="saved-recipients-title">Saved recipients</h2>
          {load.state === "ready" ? <span className="sb-subtle">{items.length} of {MAX}</span> : null}
        </div>
        {load.state === "loading" ? (
          <div role="status" aria-label="Loading recipients" style={{ padding: 20, display: "grid", gap: 12 }}>
            <span className="sb-skeleton" style={{ display: "block", height: 40 }} /><span className="sb-skeleton" style={{ display: "block", height: 40 }} />
          </div>
        ) : items.length === 0 ? (
          <div className="sb-empty sb-empty-compact">
            <span className="sb-empty-icon"><UsersRound size={20} aria-hidden /></span>
            <p>No saved recipients yet.</p>
          </div>
        ) : (
          <ul className="sb-list">
            {items.map((item) => (
              <li key={item.id} className="sb-row sb-recipient-row" aria-label={item.label}>
                <span className="sb-avatar" aria-hidden>{item.label.slice(0, 2).toUpperCase()}</span>
                <span className="sb-row-main">
                  <strong>{item.label}</strong>
                  <span><span className="sb-mono">{short(item.recipient_address)}</span> · {item.recipient_kind === "contract" ? "Smart account" : item.recipient_kind === "classic" ? "Stellar account" : "Routing ID address"}</span>
                </span>
                <span className="sb-row-end sb-row-actions">
                  {confirmRemove === item.id ? (
                    <>
                      <button type="button" className="sb-btn sb-btn-danger sb-btn-sm" disabled={busy} onClick={() => void remove(item)}>Remove</button>
                      <button type="button" className="sb-btn sb-btn-ghost sb-btn-sm" onClick={() => setConfirmRemove(null)}>Keep</button>
                    </>
                  ) : (
                    <button type="button" className="sb-icon-btn" aria-label={`Remove ${item.label}`} onClick={() => setConfirmRemove(item.id)}>
                      <Trash2 size={15} aria-hidden />
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
