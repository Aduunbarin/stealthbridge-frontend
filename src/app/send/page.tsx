import type { Metadata } from "next";
import { SendPage } from "@/components/site/send-page";

const title = "StealthBridge Send: private payments to family abroad";
const description = "Send stablecoins to family abroad without the public ledger showing who you paid or how much, from the wallet you already have. EURC and USDC on Stellar Testnet.";
export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/send" },
  openGraph: { title: title + " | StealthBridge", description, url: "/send", type: "website" },
};
export default function Page() { return <SendPage />; }
