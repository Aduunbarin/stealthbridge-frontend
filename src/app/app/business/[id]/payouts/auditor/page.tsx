import type { Metadata } from "next";
import { BusinessAuditor } from "@/components/business/auditor";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Show payments to an auditor", robots: { index: false, follow: false } };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <BusinessAuditor key={id} id={id} />;
}
