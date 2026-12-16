"use client";
import { useEffect, useState } from "react";
import { privateErrorMessage, type ShieldedAddress } from "@/lib/private-payments";
import { useOperation, usePrivatePayments } from "@/components/app/private-provider";

/**
 * Private receiving with a Stellar address (listing it in the pool's public
 * key registry). Receive and Settings both read it from the unlocked client,
 * so they always show the same state.
 */
export function usePrivateReceiving() {
  const { status, client, exclusive } = usePrivatePayments();
  const op = useOperation();
  const [shielded, setShielded] = useState<ShieldedAddress | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (status.state !== "ready") return;
    let live = true;
    exclusive(() => client().getShieldedAddress()).then((a) => { if (live) setShielded(a); }, (e) => { if (live) setError(privateErrorMessage(e)); });
    return () => { live = false; };
  }, [status.state, client, exclusive, op.receipt]);
  const turnOn = () => void op.run((c, onProgress) => c.register({ onProgress }));
  return { shielded, error, op, turnOn };
}
