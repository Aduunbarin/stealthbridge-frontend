import type { Metadata } from "next";
import { Privacy } from "@/components/settings/privacy";

export const metadata: Metadata = { title: "Privacy settings", robots: { index: false, follow: false } };
export default function PrivacySettingsPage() {
  return <Privacy />;
}
