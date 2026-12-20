/**
 * Wallet or passkey sign-in: ask for a challenge for `address`, have its key
 * prove control, and let the server set the session. The proof can't move
 * funds. Errors are plain sentences for the screen.
 */
export type Proof = { signature: string } | { signed_transaction: string };

const post = (path: string, body: unknown) => fetch(path, {
  method: "POST", credentials: "same-origin", cache: "no-store", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
});

export async function signInAs<P extends Proof>(address: string, prove: (challenge: { message: string; transaction: string }) => Promise<P>, onStep: (step: string) => void = () => {}): Promise<P> {
  onStep("Preparing a secure sign-in request");
  const res = await post("/api/auth/challenge", { address });
  if (res.status === 503) throw Error("Secure sign-in is not configured on this deployment yet.");
  if (!res.ok) throw Error("Unable to request a secure sign-in challenge.");
  const c = (await res.json()) as { message?: unknown; transaction?: unknown };
  if (typeof c?.message !== "string" || typeof c?.transaction !== "string") throw Error("An invalid sign-in challenge was returned.");
  const proof = await prove({ message: c.message, transaction: c.transaction });
  onStep("Verifying your signature");
  if (!(await post("/api/auth/verify", { address, ...proof })).ok) throw Error("The sign-in proof could not be verified. Please try again.");
  return proof;
}
