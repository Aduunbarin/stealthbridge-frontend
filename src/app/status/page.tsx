import type { Metadata } from "next";
import { StatusPage } from "@/components/site/status-page";

const title = "System status";
const description = "Live status of StealthBridge on Stellar Testnet: the API, private payments, the history service, the hide-my-address relay and the Stellar Testnet RPC.";
export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/status" },
  openGraph: { title: title + " | StealthBridge", description, url: "/status", type: "website" },
};
export default function Page() { return <StatusPage />; }
