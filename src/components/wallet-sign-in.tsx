"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, KeyRound, Loader2, ShieldCheck, Wallet } from "lucide-react";
import { canonicalStellarAccountAddress } from "@/lib/stellar-address";
import { validAccountDestination, type AccountDestination } from "@/lib/account-destination";
import { signInAs } from "@/lib/sign-in";
import { rememberWallet } from "@/lib/wallet-memory";
import { TESTNET_PASSPHRASE, connectStellarWallet, proveAccountControl, walletNetwork, type WalletError } from "@/lib/stellar-wallets";


export function WalletSignIn({ destination }: { destination: AccountDestination }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [step, setStep] = useState("");
  const [path, setPath] = useState<"wallet" | "passkey">("wallet");

  async function login(path: "wallet" | "passkey") {
    setPath(path);
    setPending(true);
    setError("");
    setStep("Choose your wallet");
    try {
      const { address: raw, wallet } = await connectStellarWallet();
      const address = canonicalStellarAccountAddress(raw);
      if (!address) throw Error("Sign in with a regular Stellar account (G…). Contract and muxed addresses can't sign in.");
      const network = await walletNetwork();
      if (network && network !== TESTNET_PASSPHRASE) throw Error(`Switch ${wallet} to Stellar Testnet, then try again.`);
      // Proves control of the account only: no payment, transfer or executable transaction is requested.
      const proof = await signInAs(address, (c) => proveAccountControl(address, c, setStep), setStep);
      rememberWallet({ address, name: wallet, signsMessages: "signature" in proof });
      // The passkey path starts with the wallet sign-in (the wallet becomes the recovery key), then creates the account.
      const next: AccountDestination = path === "passkey" ? "/app/passkey/new" : destination;
      if (!validAccountDestination(next)) throw Error("Unsafe destination rejected.");
      setStep("Signed in");
      router.replace(next);
      router.refresh();
    } catch (e) {
      const w = e as Partial<WalletError> & { message?: string };
      setError(w?.code === "CANCELLED" ? "Sign-in was cancelled in your wallet. Nothing was signed." : e instanceof Error ? e.message : w?.message ?? "Unable to complete sign-in.");
      setStep("");
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="grid gap-3" aria-label="Sign in methods">
      <button type="button" className="sb-btn sb-btn-primary sb-btn-lg sb-btn-block" disabled={pending} onClick={() => void login("wallet")}>
        {pending && path === "wallet" ? <Loader2 size={17} className="sb-spin" aria-hidden /> : <Wallet size={17} aria-hidden />}
        {pending && path === "wallet" ? "Signing you in…" : "Connect a Stellar wallet"}
        {!pending ? <ArrowRight size={16} aria-hidden /> : null}
      </button>
      <div className="mt-2 grid gap-2 border-t border-line pt-5">
        <button type="button" className="sb-btn sb-btn-secondary sb-btn-lg sb-btn-block" disabled={pending} onClick={() => void login("passkey")}>
          {pending && path === "passkey" ? <Loader2 size={17} className="sb-spin" aria-hidden /> : <KeyRound size={17} aria-hidden />}
          {pending && path === "passkey" ? "Signing you in…" : "Create an account with a passkey"}
        </button>
        <p className="m-0 text-sm text-ink-2" data-testid="passkey-path-note">A passkey on this device becomes your payment key. You connect a Stellar wallet first: it is how you sign in, and it can be your recovery key.</p>
        <p className="m-0 text-sm text-ink-2">No wallet? <Link className="font-semibold text-mint underline-offset-4 hover:underline" href="/login/passkey">Use only a passkey</Link>. New device or lost keys? <Link className="font-semibold text-mint underline-offset-4 hover:underline" href="/recovery">Recover your account</Link>.</p>
      </div>
      {step ? <p role="status" className="text-[15px] text-ink-2">{step}…</p> : null}
      {error ? <div role="alert" className="sb-alert access-error" data-tone="danger">{error}</div> : null}
      <p className="flex items-start gap-2 text-sm text-ink-2"><ShieldCheck size={16} className="mt-0.5 shrink-0 text-mint" aria-hidden /> Varial (formerly Freighter), xBull, LOBSTR, Albedo, Rabet and more. We never see your keys.</p>
    </section>
  );
}
