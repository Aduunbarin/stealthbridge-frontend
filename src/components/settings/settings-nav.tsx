"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/app/settings", label: "Account" },
  { href: "/app/settings/security", label: "Security and recovery" },
  { href: "/app/settings/privacy", label: "Privacy" },
  { href: "/app/settings/sessions", label: "Sessions" },
] as const;

/** The four Settings pages. Plain links, so each tab has its own address. */
export function SettingsNav() {
  const pathname = usePathname() ?? "/app/settings";
  return (
    <nav aria-label="Settings sections">
      <ul className="m-0 flex list-none flex-wrap gap-2 border-b border-line p-0">
        {TABS.map((t) => {
          const current = t.href === "/app/settings" ? pathname === t.href : pathname === t.href || pathname.startsWith(t.href + "/");
          return (
            <li key={t.href}>
              <Link href={t.href} aria-current={current ? "page" : undefined}
                className={`flex min-h-11 items-center border-b-2 px-3 text-[15px] font-medium ${current ? "border-mint text-ink" : "border-transparent text-ink-2 hover:text-ink"}`}>
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
