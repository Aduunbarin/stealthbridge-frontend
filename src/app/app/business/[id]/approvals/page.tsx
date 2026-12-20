import type { Metadata } from "next";
import { BusinessApprovals } from "@/components/business/approvals";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Approvals", robots: { index: false, follow: false } };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <BusinessApprovals key={id} id={id} />;
}
