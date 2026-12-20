"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { CircleSlash, KeyRound, Loader2, RefreshCw } from "lucide-react";
import { EmptyState } from "@/components/ui/states";
import {
  privateClient, privateErrorMessage, progressLabel, topUpRelayTokens, warmPrivateEngine,
  type AppPrivateClient, type Balances, type ProgressEvent, type Receipt, type WalletCapabilities,
} from "@/lib/private-payments";
import { walletSigner } from "@/lib/stellar-wallets";
import { reportClientError } from "@/lib/error-report";
import { localTime } from "@/lib/relative-time";
import { RELAY_NOTE } from "@/lib/relay-note";
import { accountMode, findAccount, isDeployed, openAccount, subscribeAccountMode, type AccountMode } from "@/lib/passkey-account";

type Status =
  | { state: "locked" }
  | { state: "unlocking"; step?: string }
  | { state: "ready"; caps: WalletCapabilities }
  | { state: "error"; message: string; reload?: boolean }
  /** Private payments can't run on this device right now (not a wallet problem): say so instead of offering Unlock again. */
  | { state: "unavailable"; message: string };

/** Why a passkey account couldn't be opened here, in plain words (the rest: the SDK's codes). */
function unlockErrorMessage(e: unknown): string {
  switch ((e as { code?: string })?.code) {
    case "PASSKEY_ACCOUNT_MISSING": return "This browser doesn't have your passkey account yet. In Settings, choose \"Use my passkey account on this device\", or switch back to your Stellar wallet.";
    case "PASSKEY_ACCOUNT_UNFINISHED": return "Your passkey account isn't finished yet: it was never created on Stellar. Finish creating it in Settings, or switch back to your Stellar wallet.";
    case "KEYS_MISSING": return (e as Error).message.startsWith("This device doesn't have this account") ? "This device doesn't have your account's private keys. They come from your passkey on a device that supports it, or from your backup file." : privateErrorMessage(e);
    default: return privateErrorMessage(e);
  }
}

/** SDK codes that mean "not on this device, not now" rather than "try unlocking again". */
const UNAVAILABLE_CODES = new Set(["HISTORY_UNAVAILABLE", "HISTORY_MISMATCH", "MAINNET_BLOCKED"]);

type Data = { balances: Balances | null; receipts: Receipt[]; syncing: boolean; syncError: string | null; /** When the balances were last read (ms). */ readAt: number | null };

type Ctx = {
  address: string;
  /** "passkey": a passkey account approves adding funds (and `passkeyAccount` is its address); "wallet": the Stellar wallet does. */
  mode: AccountMode;
  passkeyAccount: string | null;
  status: Status;
  data: Data;
  unlock: () => Promise<void>;
  /** Scan the pool for this device's notes, then re-read balances and receipts. */
  refresh: () => Promise<void>;
  /** The connected client; throws if the balance is locked. */
  client: () => AppPrivateClient;
  /**
   * Runs `fn` after every earlier private call has finished. The upstream
   * client is one WebAssembly object: two calls at once fail ("recursive use
   * of an object"), e.g. a payment started while the balance is syncing.
   */
  exclusive: <T>(fn: () => Promise<T>) => Promise<T>;
};

const PrivateContext = createContext<Ctx | null>(null);

export function usePrivatePayments(): Ctx {
  const ctx = useContext(PrivateContext);
  if (!ctx) throw new Error("usePrivatePayments outside PrivatePaymentsProvider");
  return ctx;
}

/**
 * Private payments for the signed-in account. Unlocking asks the wallet to
 * sign a message that creates this account's shielded keys on this device
 * (or, for wallets that can't sign messages, a device key). It cannot move
 * funds. Keys and notes stay in this browser.
 */
export function PrivatePaymentsProvider({ address, children }: { address: string; children: ReactNode }) {
  const [status, setStatus] = useState<Status>({ state: "locked" });
  const [data, setData] = useState<Data>({ balances: null, receipts: [], syncing: false, syncError: null, readAt: null });
  const mode = useSyncExternalStore(subscribeAccountMode, () => accountMode(address), () => "wallet" as AccountMode);
  const [passkeyAccount, setPasskeyAccount] = useState<string | null>(null);
  // The account's address is public and known from this device's record, before anything is unlocked.
  useEffect(() => {
    let live = true;
    if (mode === "passkey") findAccount(address).then((r) => { if (live) setPasskeyAccount(r?.address ?? null); }, () => { if (live) setPasskeyAccount(null); });
    else setTimeout(() => { if (live) setPasskeyAccount(null); }, 0);
    return () => { live = false; };
  }, [address, mode]);
  const clientRef = useRef<AppPrivateClient | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const exclusive = useCallback(<T,>(fn: () => Promise<T>): Promise<T> => {
    const next = queue.current.then(fn, fn);
    queue.current = next.catch(() => undefined);
    return next;
  }, []);

  const read = useCallback(async (c: AppPrivateClient, sync: boolean) => {
    setData((d) => ({ ...d, syncing: true, syncError: null }));
    try {
      const { balances, receipts } = await exclusive(async () => {
        if (sync) await c.sync();
        return { balances: await c.balances(), receipts: await c.receipts() };
      });
      setData({ balances, receipts, syncing: false, syncError: null, readAt: Date.now() });
    } catch (e) {
      const code = (e as { code?: string })?.code;
      if (code && UNAVAILABLE_CODES.has(code)) {
        // e.g. HISTORY_MISMATCH: what was read can't be trusted, so show none of it.
        setData({ balances: null, receipts: [], syncing: false, syncError: null, readAt: null });
        reportClientError(e);
        setStatus({ state: "unavailable", message: privateErrorMessage(e) });
        return;
      }
      reportClientError(e);
      setData((d) => ({ ...d, syncing: false, syncError: privateErrorMessage(e) }));
    }
  }, [exclusive]);

  const unlock = useCallback(async () => {
    // "Approve in your wallet" only once the wallet is asked.
    setStatus({ state: "unlocking", step: "Preparing…" });
    try {
      // Progress from downloads still finishing after another failed must not overwrite the error.
      let warming = true;
      try {
        await warmPrivateEngine((done, total) => {
          if (!warming) return;
          setStatus(done < total ? { state: "unlocking", step: `Downloading the private payment engine (${done} of ${total})…` } : { state: "unlocking", step: "Checking the private payment engine…" });
        });
      } finally { warming = false; }
      setStatus({ state: "unlocking" });
      const c = await privateClient();
      let caps: WalletCapabilities;
      if (mode === "passkey") {
        const record = await findAccount(address);
        if (!record) throw Object.assign(new Error("no account"), { code: "PASSKEY_ACCOUNT_MISSING" });
        if (!isDeployed(record.address)) throw Object.assign(new Error("not finished"), { code: "PASSKEY_ACCOUNT_UNFINISHED" });
        const account = await openAccount(record);
        caps = await exclusive(() => c.connectPasskey(account));
        setPasskeyAccount(record.address);
      } else {
        const { walletId, signer } = walletSigner(address);
        const id = await walletId();
        caps = await exclusive(() => c.connectSigner(id, signer));
        setPasskeyAccount(null);
      }
      clientRef.current = c;
      setStatus({ state: "ready", caps });
      void topUpRelayTokens();
      await read(c, true);
    } catch (e) {
      const code = (e as { code?: string })?.code;
      reportClientError(e);
      const message = unlockErrorMessage(e);
      if (code && UNAVAILABLE_CODES.has(code)) setStatus({ state: "unavailable", message });
      else setStatus({ state: "error", message, reload: code === "ARTIFACT_MISMATCH" });
    }
  }, [address, mode, read, exclusive]);

  const refresh = useCallback(async () => { if (clientRef.current) await read(clientRef.current, true); }, [read]);
  const client = useCallback(() => {
    if (!clientRef.current) throw Object.assign(new Error("locked"), { code: "KEYS_MISSING" });
    return clientRef.current;
  }, []);

  const value = useMemo(() => ({ address, mode, passkeyAccount, status, data, unlock, refresh, client, exclusive }), [address, mode, passkeyAccount, status, data, unlock, refresh, client, exclusive]);
  return <PrivateContext.Provider value={value}>{children}</PrivateContext.Provider>;
}

/** Shown wherever the private balance is needed and not yet unlocked on this device. */
export function UnlockPrivate({ compact = false }: { compact?: boolean }) {
  const { status, unlock, mode } = usePrivatePayments();
  if (status.state === "ready") return null;
  const busy = status.state === "unlocking";
  const passkey = mode === "passkey";
  return (
    <div className={compact ? "grid gap-3" : "sb-panel grid gap-4 md:!p-8"} data-testid="unlock-private">
      <p className="m-0 flex items-start gap-2 text-[15px] text-ink-2">
        <KeyRound size={18} className="mt-0.5 shrink-0 text-mint" aria-hidden />
        <span>{passkey
          ? "Your passkey account opens your private balance on this device. Opening it can't move funds, and your private keys never leave this browser."
          : "Your wallet signs a message to open your private balance on this device. It can't move funds, and your private keys never leave this browser."}</span>
      </p>
      {status.state === "error" ? <p className="sb-field-error m-0" role="alert">{status.message}</p> : null}
      <div>
        {status.state === "error" && status.reload ? (
          <button type="button" className="sb-btn sb-btn-secondary" onClick={() => window.location.reload()}>
            <RefreshCw size={16} aria-hidden /> Reload page
          </button>
        ) : (
          <button type="button" className="sb-btn sb-btn-primary" onClick={() => void unlock()} disabled={busy} aria-busy={busy}>
            {busy ? <><Loader2 size={16} className="animate-spin" aria-hidden /> {status.state === "unlocking" && status.step ? status.step : passkey ? "Opening…" : "Approve in your wallet…"}</> : <><KeyRound size={16} aria-hidden /> {passkey ? "Open private balance" : "Unlock private balance"}</>}
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * Shown instead of the Unlock button when private payments can't run on this
 * device right now, with the reason. Nothing is invented and nothing was sent.
 */
export function PrivateUnavailable({ title, compact = false }: { title: string; compact?: boolean }) {
  const { status, unlock } = usePrivatePayments();
  if (status.state !== "unavailable") return null;
  return (
    <EmptyState compact={compact} icon={<CircleSlash size={20} aria-hidden />} title={title}
      action={<button type="button" className="sb-btn sb-btn-secondary" onClick={() => void unlock()}><RefreshCw size={16} aria-hidden /> Try again</button>}>
      {status.message}
    </EmptyState>
  );
}

/** Honest progress for a running operation: stage text, proving shows elapsed seconds only. */
export function OperationProgress({ event }: { event: ProgressEvent | null }) {
  const { mode } = usePrivatePayments();
  if (!event) return null;
  return (
    <p className="m-0 flex items-center gap-2 text-[15px]" role="status" aria-live="polite" data-testid="operation-progress">
      {event.stage === "confirmed" ? null : <Loader2 size={16} className="animate-spin text-mint" aria-hidden />}
      {progressLabel(event, mode)}
    </p>
  );
}

type OpState = { progress: ProgressEvent | null; receipt: Receipt | null; error: string | null; errorCode: string | null; busy: boolean };

/**
 * Runs one private operation with progress. The receipt only exists after
 * Stellar confirms the transaction (the SDK reads it back from the ledger);
 * balances and activity refresh afterwards.
 */
export function useOperation() {
  const { client, refresh, exclusive } = usePrivatePayments();
  const [op, setOp] = useState<OpState>({ progress: null, receipt: null, error: null, errorCode: null, busy: false });
  const run = useCallback(async (go: (c: AppPrivateClient, onProgress: (e: ProgressEvent) => void) => Promise<Receipt | null>) => {
    setOp({ progress: { stage: "preparing" }, receipt: null, error: null, errorCode: null, busy: true });
    try {
      const c = client();
      const receipt = await exclusive(() => go(c, (e) => setOp((o) => ({ ...o, progress: e }))));
      setOp({ progress: null, receipt, error: null, errorCode: null, busy: false });
      void refresh();
    } catch (e) {
      // For support: the SDK's code and message (never keys or notes).
      console.error("private operation failed", (e as { code?: string })?.code, (e as Error)?.message, (e as { cause?: unknown })?.cause);
      reportClientError(e);
      if ((e as { code?: string })?.code === "RELAY_TOKENS_EMPTY") void topUpRelayTokens();
      setOp({ progress: null, receipt: null, error: privateErrorMessage(e), errorCode: (e as { code?: string })?.code ?? null, busy: false });
    }
  }, [client, refresh, exclusive]);
  const reset = useCallback(() => setOp({ progress: null, receipt: null, error: null, errorCode: null, busy: false }), []);
  return { ...op, run, reset };
}

/** The technical record of a confirmed transaction, collapsed on receipts. */
export function TransactionDetails({ rows }: { rows: { label: string; ledger: number; txHash?: string }[] }) {
  return (
    <details className="text-[14px]" data-testid="receipt-details">
      <summary className="cursor-pointer text-ink-2">Details</summary>
      <div className="mt-3 grid gap-4">
        {rows.map((r) => (
          <dl key={r.label} className="sb-details !mt-0">
            <dt>{r.label}</dt><dd>Ledger {r.ledger.toLocaleString("en")}</dd>
            {r.txHash ? <>
              <dt>Transaction</dt><dd><code className="sb-mono sb-break">{r.txHash}</code></dd>
              <dt>Public record</dt><dd><a className="sb-link" href={`https://stellar.expert/explorer/testnet/tx/${r.txHash}`} target="_blank" rel="noreferrer">See it on Stellar Expert</a></dd>
            </> : null}
          </dl>
        ))}
      </div>
    </details>
  );
}

/** A confirmed receipt from the SDK: each row says whether it is private or public. */
export function ConfirmedReceipt({ receipt }: { receipt: Receipt }) {
  const time = localTime(receipt.confirmedAt);
  return (
    <div className="grid gap-4" data-testid="confirmed-receipt">
      <p className="sb-alert m-0" data-tone="success" role="status">Confirmed on Stellar Testnet{time ? ` at ${time}` : ""}.</p>
      <dl className="sb-receipt m-0">
        {receipt.rows.map((r) => (
          <div key={r.label} className="sb-receipt-row">
            <dt>{r.label}</dt>
            <dd className="sb-amount break-all">{r.value}</dd>
            <span className="sb-receipt-who">
              <span className={`text-[13px] font-medium ${r.visibility === "private" ? "text-mint" : "text-public"}`}>{r.visibility === "private" ? "Private" : "Public on Stellar"}</span>
            </span>
          </div>
        ))}
      </dl>
      {receipt.senderHidden ? <p className="m-0 text-[14px] text-ink-2" data-testid="relay-note">{RELAY_NOTE}</p> : null}
      <TransactionDetails rows={[{ label: "Confirmed in", ledger: receipt.ledger, txHash: receipt.txHash }]} />
    </div>
  );
}
