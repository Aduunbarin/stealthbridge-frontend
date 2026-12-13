import { AppShell } from "@/components/app-shell";
import { PrivatePaymentsProvider } from "@/components/app/private-provider";

/** Authenticated application frame: sidebar + top bar on desktop, tab bar + drawer on mobile. */
export function AccountShell({ address, children }: { address: string; children: React.ReactNode }) {
  return (
    // Outside the shell: its page transition remounts children on every
    // navigation, and the unlocked private balance must survive that.
    <PrivatePaymentsProvider address={address}>
      <AppShell address={address}>{children}</AppShell>
    </PrivatePaymentsProvider>
  );
}
