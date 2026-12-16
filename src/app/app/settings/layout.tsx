import { PageHeader } from "@/components/app/page-header";
import { SettingsNav } from "@/components/settings/settings-nav";

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="sb-page sb-narrow !max-w-[860px]">
      <PageHeader title="Settings" />
      <SettingsNav />
      {children}
    </div>
  );
}
