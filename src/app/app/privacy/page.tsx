import { redirect } from "next/navigation";

/** Privacy now lives in Settings. */
export default function PrivacyPage() {
  redirect("/app/settings/privacy");
}
