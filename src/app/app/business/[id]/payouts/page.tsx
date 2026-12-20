import type { Metadata } from "next";
import { BusinessPayouts } from "@/components/business/payouts";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Payouts", robots: { index: false, follow: false } };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <BusinessPayouts key={id} id={id} />;
}
