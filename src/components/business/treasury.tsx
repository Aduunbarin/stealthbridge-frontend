"use client";
import { useCallback, useEffect, useState } from "react";
import { Check, Copy, Landmark, RefreshCw } from "lucide-react";
import type { ProposalStatus, TreasuryProposal, TreasurySigner, TreasuryState } from "@stealthbridge/sdk/treasury";
import { OperationProgress, UnlockPrivate, usePrivatePayments } from "@/components/app/private-provider";
import { AmountInput } from "@/components/ui/amount-input";
import { AssetSelect } from "@/components/ui/asset-select";
import { Badge } from "@/components/ui/badge";
import { Form } from "@/components/ui/form";
import { ErrorState, LoadingPanel } from "@/components/ui/states";
import { validAmountInput } from "@/lib/amount-input";
import { privateErrorMessage, type PrivateAsset } from "@/lib/private-payments";
import { savedTreasury, saveTreasury, treasuryMember, treasurySdk } from "@/lib/treasury";
import { walletSigner } from "@/lib/stellar-wallets";

type Opened = { state: TreasuryState; pools: Record<string, string> };
type Request = { key: string; text: string; proposal: TreasuryProposal; status: ProposalStatus };
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-6)}`;
const units = (v: bigint) => { const s = v.toString().padStart(8, "0"), f = s.slice(-7).replace(/0+$/, ""); return f ? `${s.slice(0, -7)}.${f}` : s.slice(0, -7); };
const signerName = (s: TreasurySigner, address: string) => (s.kind === "wallet" ? (s.address === address ? "You (wallet)" : short(s.address)) : `Passkey …${[...s.keyData.slice(60, 65)].map((b) => b.toString(16).padStart(2, "0")).join("")}`);

/** Requests this browser has seen. Each one becomes public on Stellar once carried out. */
const listKey = (org: string, treasury: string) => `sb:treasury-requests:${org}:${treasury}`;
const saved = (k: string): string[] => { try { const v: unknown = JSON.parse(localStorage.getItem(k) ?? "[]"); return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []; } catch { return []; } };
const keep = (k: string, texts: string[]) => { try { localStorage.setItem(k, JSON.stringify(texts.slice(0, 20))); } catch { /* the link still works */ } };
const textFrom = (input: string) => { const m = /(sbt1\.[A-Za-z0-9_-]+)/.exec(input); return m ? m[1]! : null; };

function describe(p: ProposalStatus, pools: Record<string, string>): string {
  const s = p.summary;
  if (s.kind === "deposit") return `Move ${units(s.amount)} ${pools[s.pool] ?? "of an unknown asset"} into a private balance`;
  const c = s.change;
  switch (c.action) {
    case "add_member": return `Add ${c.signer.kind === "wallet" ? short(c.signer.address) : "a passkey"} as ${c.role === "admin" ? "an admin" : "an approver"}`;
    case "remove_member": return `Remove ${c.signer.kind === "wallet" ? short(c.signer.address) : "a passkey"} from the ${c.role}s`;
    case "set_threshold": return `Require ${c.threshold} ${c.role}s`;
    case "set_limits": return `Change a limit to ${units(c.limits.perPayment)} per payment and ${units(c.limits.perPeriod)} per period`;
  }
}

function RequestCard({ id, address, opened, request, onNew, onRefresh }: { id: string; address: string; opened: Opened; request: Request; onNew: (text: string) => Promise<void>; onRefresh: () => void }) {
  const { status, proposal } = request;
  const role = status.summary.kind === "deposit" ? "approver" : "admin";
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ bad: boolean; text: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const run = async (go: () => Promise<string>) => {
    setBusy(true); setMessage(null);
    try { setMessage({ bad: false, text: await go() }); } catch (e) { setMessage({ bad: true, text: privateErrorMessage(e) }); }
    finally { setBusy(false); }
  };
  const approve = () => run(async () => {
    const { sdk } = await treasurySdk();
    const me = await treasuryMember(opened.state, role, address);
    if (!me) throw Object.assign(new Error(`You aren't one of this treasury's ${role}s, so you can't approve this. If you were removed, ask an admin. Nothing was signed.`), { code: "NOT_A_SIGNER" });
    await onNew(sdk.encodeProposal(await sdk.approveProposal(proposal, opened.state, me)));
    return "Your approval was added. Copy the link and send it on.";
  });
  const carryOut = () => run(async () => {
    const { sdk, rpc } = await treasurySdk();
    await sdk.executeProposal(rpc, proposal, walletSigner(address).signer);
    onRefresh();
    return "Confirmed on Stellar Testnet.";
  });
  async function copy() {
    try { await navigator.clipboard.writeText(`${location.origin}/app/business/${id}/approvals#request=${request.text}`); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { setCopied(false); }
  }
  const minutes = Math.max(0, Math.round(((status.expirationLedger - status.latestLedger) * 5) / 60));
  return (
    <li className="grid gap-3 px-6 py-5" aria-label={describe(status, opened.pools)}>
      <div className="flex flex-wrap items-center gap-3">
        <strong className="flex-1">{describe(status, opened.pools)}</strong>
        <Badge tone={status.state === "done" ? "private" : status.state === "expired" ? "neutral" : "pending"}>{{ collecting: `${status.missing} more needed`, ready: "Ready to carry out", done: "Confirmed on Stellar", expired: "Expired" }[status.state]}</Badge>
      </div>
      {status.state === "done" || status.state === "expired" ? null : <>
        <ul className="m-0 grid list-none gap-1 p-0 text-[14px]" aria-label="Approvals">
          {status.signers.map(({ signer, approved }, i) => <li key={i} className="flex items-center gap-2"><span className={approved ? "text-mint" : "text-ink-3"}>{approved ? "Approved" : "Not yet"}</span> <span className="sb-mono">{signerName(signer, address)}</span></li>)}
        </ul>
        <p className="m-0 text-[14px] text-ink-2">Expires in about {minutes >= 120 ? `${Math.round(minutes / 60)} hours` : `${minutes} minutes`}.
          {status.summary.kind === "deposit" ? " The money goes to the private balance of whoever made this request. Nobody can see whose that is, so approve it only if you got it straight from them." : ""}</p>
        <div className="flex flex-wrap gap-2">
          {status.state === "ready" ? <button type="button" className="sb-btn sb-btn-primary sb-btn-sm" disabled={busy} aria-busy={busy} onClick={() => void carryOut()}>Carry out</button>
            : <button type="button" className="sb-btn sb-btn-primary sb-btn-sm" disabled={busy} aria-busy={busy} onClick={() => void approve()}><Check size={15} aria-hidden /> Approve</button>}
          <button type="button" className="sb-btn sb-btn-secondary sb-btn-sm" onClick={() => void copy()}><Copy size={15} aria-hidden /> {copied ? "Copied" : "Copy link for the next approver"}</button>
        </div>
      </>}
      {message ? <p className={message.bad ? "sb-field-error m-0" : "m-0 text-[14px] text-mint"} role={message.bad ? "alert" : "status"}>{message.text}</p> : null}
    </li>
  );
}

function DepositForm({ address, opened, onNew }: { address: string; opened: Opened; onNew: (text: string) => Promise<void> }) {
  const { status, client, exclusive } = usePrivatePayments();
  const [asset, setAsset] = useState<PrivateAsset>("EURC");
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit() {
    setError("");
    if (!validAmountInput(amount)) return setError("Enter an amount with up to 7 decimals.");
    setBusy(true);
    try {
      const { sdk, rpc } = await treasurySdk();
      const call = await exclusive(() => client().prepareDepositFrom(opened.state.address, asset, amount));
      await onNew(sdk.encodeProposal(await sdk.proposeDeposit(rpc, opened.state, call, address)));
      setAmount("");
    } catch (e) { setError(privateErrorMessage(e)); }
    finally { setBusy(false); }
  }
  return (
    <details>
      <summary className="cursor-pointer font-medium">Ask to move treasury money into your private balance</summary>
      <Form className="mt-4 grid gap-4" noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <p className="m-0 text-[14px] text-ink-2">Use this to fund payouts you send. The treasury, the amount and the time of this move are public on Stellar. Later payments from your private balance aren&apos;t.</p>
        <AssetSelect value={asset} onChange={setAsset} legend="Treasury currency" />
        <div className="sb-field"><label htmlFor="treasury-amount" className="sb-label">Amount</label><AmountInput id="treasury-amount" value={amount} onChange={setAmount} asset={asset} /></div>
        {status.state !== "ready" ? <UnlockPrivate compact /> : null}
        <OperationProgress event={busy ? { stage: "preparing" } : null} />
        {error ? <p className="sb-field-error m-0" role="alert">{error}</p> : null}
        <div><button type="submit" className="sb-btn sb-btn-secondary" disabled={busy || status.state !== "ready"} aria-busy={busy}>Make the request</button></div>
      </Form>
    </details>
  );
}

/** Actions of the team's treasury account that need several people. State comes from Stellar, approvals from the link each person passes on. */
export function Treasury({ id, address }: { id: string; address: string }) {
  const [account, setAccount] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [opened, setOpened] = useState<Opened | null>(null);
  const [requests, setRequests] = useState<Request[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [paste, setPaste] = useState("");
  const [linked, setLinked] = useState<string | null>(null);

  const load = useCallback(async (treasury: string, extra: string | null) => {
    setBusy(true); setError("");
    try {
      const [{ sdk, rpc }, { TESTNET_POOLS }] = await Promise.all([treasurySdk(), import("@stealthbridge/sdk/private")]);
      const state = await sdk.readTreasury(rpc, treasury, address);
      const next: Opened = { state, pools: Object.fromEntries(Object.entries(TESTNET_POOLS).map(([asset, pool]) => [pool, asset])) };
      const byKey = new Map<string, TreasuryProposal>();
      let problem = "";
      for (const text of [...saved(listKey(id, treasury)), ...(extra ? [extra] : [])]) {
        try {
          const p = await sdk.decodeProposal(text, state), k = p.nonce.toString(), before = byKey.get(k);
          byKey.set(k, before ? sdk.mergeProposals(before, p) : p);
        } catch (e) { if (text === extra) problem = privateErrorMessage(e); }
      }
      const list = await Promise.all([...byKey].map(async ([key, proposal]): Promise<Request> => ({ key, proposal, text: sdk.encodeProposal(proposal), status: await sdk.proposalStatus(rpc, proposal, state) })));
      list.reverse();
      keep(listKey(id, treasury), list.map((r) => r.text).reverse());
      saveTreasury(id, treasury);
      setAccount(treasury); setOpened(next); setRequests(list); setError(problem);
    } catch (e) { setError((e as { code?: string })?.code === "ACCOUNT_MISMATCH" ? "That address isn't a StealthBridge treasury on Stellar Testnet." : privateErrorMessage(e)); }
    finally { setBusy(false); }
  }, [id, address]);

  useEffect(() => {
    // The part after # never reaches a server. Take it out of the address bar once read.
    const text = textFrom(location.hash);
    if (text) history.replaceState(null, "", location.pathname);
    const known = savedTreasury(id);
    const t = setTimeout(() => { if (text) setLinked(text); if (known) void load(known, text); }, 0);
    return () => clearTimeout(t);
  }, [id, load]);

  return (
    <section className="sb-panel sb-card-flush" aria-labelledby="treasury-title">
      <div className="sb-card-head">
        <h2 id="treasury-title" className="sb-section-title flex items-center gap-2"><Landmark size={18} className="text-mint" aria-hidden /> Team treasury</h2>
        {opened && account ? <button type="button" className="sb-btn sb-btn-ghost sb-btn-sm" disabled={busy} onClick={() => void load(account, null)}><RefreshCw size={14} aria-hidden /> Refresh</button> : null}
      </div>
      <div className="grid gap-5 px-6 py-6">
        <p className="m-0 text-[15px] text-ink-2">A shared account that needs several people to move money. Its balance, its members and where its money goes are public on Stellar. Payments become private only after the money is in a private balance.</p>
        {error ? <ErrorState title={opened ? "That request can't be used." : "The treasury couldn't be opened."}>{error}</ErrorState> : null}
        {!opened ? (busy ? <LoadingPanel label="Opening the treasury" rows={1} /> : (
          <Form className="grid gap-3 md:grid-cols-[1fr_auto] md:items-end" onSubmit={(e) => { e.preventDefault(); void load(input, linked); }}>
            <label className="sb-field"><span>{linked ? "To open the request you were sent, enter the treasury's address" : "Treasury address"}</span><input className="sb-input sb-mono" value={input} maxLength={56} placeholder="C…" autoComplete="off" spellCheck={false} onChange={(e) => setInput(e.target.value.trim().toUpperCase())} /></label>
            <button type="submit" className="sb-btn sb-btn-secondary" disabled={!/^C[A-Z2-7]{55}$/.test(input)}>Open</button>
          </Form>
        )) : <>
          <dl className="sb-details !mt-0">
            <dt>Who approves payments</dt><dd>{opened.state.approvers.threshold} of {opened.state.approvers.signers.length} people</dd>
            <dt>Who changes the team</dt><dd>{opened.state.admins.threshold} of {opened.state.admins.signers.length} admins</dd>
            {opened.state.pools.filter((p) => opened.pools[p.pool] && opened.pools[p.pool] !== "XLM").map((p) => <div key={p.pool} className="contents"><dt>{opened.pools[p.pool]} limit</dt><dd>{units(p.limits.perPayment)} at a time, {units(p.limits.perPeriod)} per day or so</dd></div>)}
          </dl>
          {requests.length ? <ul className="sb-list -mx-6 border-y border-line" aria-label="Treasury requests">
            {requests.map((r) => <RequestCard key={r.key} id={id} address={address} opened={opened} request={r} onNew={(text) => load(account!, text)} onRefresh={() => void load(account!, null)} />)}
          </ul> : <p className="m-0 text-[15px]">No requests in this browser. Open the link a teammate sent you, or paste it here.</p>}
          <Form className="grid gap-3 md:grid-cols-[1fr_auto] md:items-end" onSubmit={(e) => { e.preventDefault(); const t = textFrom(paste); if (!t) return setError("That isn't a treasury request link."); setPaste(""); void load(account!, t); }}>
            <label className="sb-field"><span>Request link</span><input className="sb-input" value={paste} autoComplete="off" spellCheck={false} onChange={(e) => setPaste(e.target.value)} /></label>
            <button type="submit" className="sb-btn sb-btn-secondary" disabled={busy || !paste}>Open request</button>
          </Form>
          <DepositForm address={address} opened={opened} onNew={(text) => load(account!, text)} />
          <div><button type="button" className="sb-btn sb-btn-ghost sb-btn-sm" onClick={() => { saveTreasury(id, null); setOpened(null); setAccount(null); setRequests([]); }}>Use another treasury</button></div>
          <details className="text-[14px]"><summary className="cursor-pointer text-ink-2">Details</summary><code className="sb-mono sb-break mt-2 block">{opened.state.address}</code></details>
        </>}
      </div>
    </section>
  );
}
