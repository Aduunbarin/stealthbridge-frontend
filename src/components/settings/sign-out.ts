import type { useRouter } from "next/navigation";
import { disconnectStellarWallet } from "@/lib/stellar-wallets";
import { forgetWallet } from "@/lib/wallet-memory";

/** Ends this browser's session, forgets the wallet it remembered and returns to the sign-in screen. */
export async function signOut(router: ReturnType<typeof useRouter>) {
  const res = await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin", cache: "no-store" });
  if (!res.ok) throw Error("Couldn't sign out. Try again.");
  forgetWallet();
  await disconnectStellarWallet();
  router.replace("/login");
  router.refresh();
}
