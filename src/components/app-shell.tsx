"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  ArrowDownLeft, Building2, Check, ChevronsUpDown, ClipboardCheck, Code2, LayoutDashboard, LayoutGrid, Plus, Receipt,
  Send, Settings2, UserRound, UsersRound, Wallet, Banknote, IdCard, X,
} from "lucide-react";
import { AccountLogout } from "@/components/account-logout";
import { Brand } from "@/components/brand";
import {
  businessIdFromPath, canManage, useBusinessWorkspaces, WorkspaceContext, type BusinessWorkspace, type WorkspaceList,
} from "@/lib/workspaces";

type Item = { href: string; label: string; Icon: typeof Wallet; exact?: boolean };

/** Personal workspace (CLAUDE.md UX rules). */
const PERSONAL: Item[] = [
  { href: "/app", label: "Balance", Icon: Wallet, exact: true },
  { href: "/app/send", label: "Send", Icon: Send },
  { href: "/app/receive", label: "Receive", Icon: ArrowDownLeft },
  { href: "/app/activity", label: "Activity", Icon: Receipt },
];

function businessItems(id: string, business: BusinessWorkspace | undefined): Item[] {
  const base = `/app/business/${id}`;
  const manage = business ? canManage(business.role) : false;
  return [
    { href: base, label: "Overview", Icon: LayoutDashboard, exact: true },
    { href: `${base}/payouts`, label: "Payouts", Icon: Banknote },
    { href: `${base}/approvals`, label: "Approvals", Icon: ClipboardCheck },
    ...(manage ? [{ href: `${base}/team`, label: "Team", Icon: UsersRound }] : []),
    { href: `${base}/profile`, label: "Business profile", Icon: IdCard },
    ...(manage ? [{ href: `${base}/developers`, label: "Developers", Icon: Code2 }] : []),
  ];
}

const SETTINGS: Item = { href: "/app/settings", label: "Settings", Icon: Settings2 };

function isActive(pathname: string, item: Item) {
  if (item.href === "/app") return pathname === "/app" || pathname.startsWith("/app/shield") || pathname.startsWith("/app/move");
  if (item.exact) return pathname === item.href;
  return pathname === item.href || pathname.startsWith(item.href + "/");
}

export function shortAddress(address: string) {
  return `${address.slice(0, 4)}…${address.slice(-4)}`;
}

function NavLink({ item, pathname, onClick }: { item: Item; pathname: string; onClick?: () => void }) {
  const { href, label, Icon } = item;
  return (
    <Link href={href} className="sb-nav-item" onClick={onClick} aria-current={isActive(pathname, item) ? "page" : undefined}>
      <Icon size={18} aria-hidden /> {label}
    </Link>
  );
}

/** Personal, each business the wallet belongs to, and "Create a business". */
function WorkspaceSwitcher({ list, currentId, onNavigate }: { list: WorkspaceList; currentId: string | null; onNavigate?: () => void }) {
  const [open, setOpen] = useState(false);
  // Personal only until the wallet has a business: no menu to open, just the way to create one.
  const hasBusiness = list.state === "ready" && list.businesses.length > 0;
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); button.current?.focus(); } };
    const onDown = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("pointerdown", onDown); };
  }, [open]);

  const businesses = list.state === "ready" ? list.businesses : [];
  const current = currentId ? businesses.find((b) => b.id === currentId) : undefined;
  const label = currentId ? current?.name ?? "Business" : "Personal";
  const close = () => { setOpen(false); onNavigate?.(); };

  if (!currentId && !hasBusiness) {
    return (
      <div className="grid gap-1">
        <div className="sb-switcher-button" data-static>
          <span className="sb-switcher-icon" aria-hidden><UserRound size={16} /></span>
          <span className="grid min-w-0 flex-1 text-left">
            <span className="text-[12px] text-ink-3">Workspace</span>
            <strong className="truncate text-[15px] font-semibold">Personal</strong>
          </span>
        </div>
        {list.state === "error" ? <span className="sb-switcher-note" role="alert">Your businesses couldn&apos;t be loaded.</span> : null}
        <Link href="/app/business/new" className="sb-link px-3 text-[14px]" onClick={onNavigate}><Plus size={14} aria-hidden /> Create a business</Link>
      </div>
    );
  }

  return (
    <div className="sb-switcher" ref={box}>
      <button ref={button} type="button" className="sb-switcher-button" aria-expanded={open} aria-controls="workspace-list" onClick={() => setOpen(!open)}>
        <span className="sb-switcher-icon" aria-hidden>{currentId ? <Building2 size={16} /> : <UserRound size={16} />}</span>
        <span className="grid min-w-0 flex-1 text-left">
          <span className="text-[12px] text-ink-3">Workspace</span>
          <strong className="truncate text-[15px] font-semibold">{label}</strong>
        </span>
        <ChevronsUpDown size={16} className="text-ink-2" aria-hidden />
        <span className="sb-sr-only">Switch workspace</span>
      </button>
      {open ? (
        <div id="workspace-list" className="sb-switcher-menu" role="group" aria-label="Workspaces">
          <Link href="/app" className="sb-switcher-item" aria-current={!currentId ? "true" : undefined} onClick={close}>
            <UserRound size={16} aria-hidden /> <span className="flex-1">Personal</span> {!currentId ? <Check size={16} aria-hidden /> : null}
          </Link>
          {list.state === "loading" ? <span className="sb-switcher-note" role="status">Loading your businesses…</span> : null}
          {list.state === "error" ? <span className="sb-switcher-note" role="alert">Your businesses couldn&apos;t be loaded.</span> : null}
          {businesses.map((b) => (
            <Link key={b.id} href={`/app/business/${b.id}`} className="sb-switcher-item" aria-current={b.id === currentId ? "true" : undefined} onClick={close}>
              <Building2 size={16} aria-hidden />
              <span className="grid min-w-0 flex-1">
                <span className="truncate">{b.name}</span>
                <span className="text-[12px] text-ink-3">{b.status === "pending" ? "Awaiting review" : b.role}</span>
              </span>
              {b.id === currentId ? <Check size={16} aria-hidden /> : null}
            </Link>
          ))}
          <span className="sb-nav-divider" aria-hidden />
          <Link href="/app/business/new" className="sb-switcher-item text-mint" onClick={close}>
            <Plus size={16} aria-hidden /> Create a business
          </Link>
        </div>
      ) : null}
    </div>
  );
}

const SECTION: [RegExp, string][] = [
  [/^\/app$/, "Balance"], [/^\/app\/shield/, "Add funds privately"], [/^\/app\/send/, "Send"], [/^\/app\/receive/, "Receive"],
  [/^\/app\/recipients/, "Recipients"], [/^\/app\/activity/, "Activity"], [/^\/app\/settings/, "Settings"],
  [/^\/app\/business\/new/, "Create a business"], [/^\/app\/business\/[^/]+\/payouts/, "Payouts"], [/^\/app\/business\/[^/]+\/approvals/, "Approvals"],
  [/^\/app\/business\/[^/]+\/team/, "Team"], [/^\/app\/business\/[^/]+\/profile/, "Business profile"],
  [/^\/app\/business\/[^/]+\/developers/, "Developers"], [/^\/app\/business\/[^/]+$/, "Overview"],
];

export function AppShell({ address, children }: { address: string; children: React.ReactNode }) {
  const pathname = usePathname() ?? "/app";
  const { list, reload } = useBusinessWorkspaces(address);
  const [sheet, setSheet] = useState(false);
  const currentId = businessIdFromPath(pathname);
  const business = currentId && list.state === "ready" ? list.businesses.find((b) => b.id === currentId) : undefined;
  const items = currentId ? businessItems(currentId, business) : PERSONAL;
  const tabs = items.slice(0, 4);
  const workspaceName = currentId ? business?.name ?? "Business" : pathname.startsWith("/app/business/new") || pathname.startsWith("/app/settings") ? null : "Personal";
  const section = SECTION.find(([re]) => re.test(pathname))?.[1];

  useEffect(() => {
    if (!sheet) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setSheet(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sheet]);

  return (
    <WorkspaceContext.Provider value={{ address, list, reload }}>
      <div className="sb-app">
        <aside className="sb-sidebar" aria-label="Sidebar">
          <div className="px-3"><Brand href="/app" /></div>
          <WorkspaceSwitcher list={list} currentId={currentId} />
          <nav className="sb-nav" aria-label="Product areas">
            {items.map((item) => <NavLink key={item.href} item={item} pathname={pathname} />)}
          </nav>
          <div className="sb-sidebar-foot grid gap-3">
            <nav className="sb-nav -mx-3" aria-label="Account"><NavLink item={SETTINGS} pathname={pathname} /></nav>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="sb-badge" data-tone="pending"><span className="sb-dot !bg-pending !shadow-none" aria-hidden /> Stellar Testnet</span>
              <Link href="/status" className="sb-link !min-h-0 text-[12px]">System status</Link>
            </div>
            <span>Test assets only. No real money.</span>
          </div>
        </aside>

        <div className="sb-main-col">
          <header className="sb-topbar">
            <span className="lg:hidden"><Brand compact href="/app" /></span>
            <nav aria-label="Breadcrumb" className="min-w-0">
              <ol className="sb-breadcrumb">
                {workspaceName ? <li className="truncate">{workspaceName}</li> : null}
                {section ? <li aria-current="page" className="truncate">{section}</li> : null}
              </ol>
            </nav>
            <span className="sb-topbar-spacer" />
            <span className="sb-account-chip" aria-label="Signed-in wallet">
              <span className="sb-dot" aria-hidden />
              <span className="sb-mono !text-[13px] text-ink">{shortAddress(address)}</span>
            </span>
            <span className="hidden sm:block"><AccountLogout /></span>
          </header>
          <main id="main-content" tabIndex={-1} className="sb-content">
            <div key={pathname} className="sb-page-enter">{children}</div>
          </main>
        </div>

        <nav className="sb-tabbar" aria-label="Quick navigation">
          {tabs.map((item) => (
            <Link key={item.href} href={item.href} className="sb-tab" aria-current={isActive(pathname, item) ? "page" : undefined}>
              <item.Icon size={20} aria-hidden />
              <span className="max-w-full truncate px-1">{item.label}</span>
            </Link>
          ))}
          <button type="button" className="sb-tab" onClick={() => setSheet(true)} aria-haspopup="dialog" aria-expanded={sheet}>
            <LayoutGrid size={20} aria-hidden />
            More
          </button>
        </nav>

        {sheet ? (
          <>
            <div className="sb-sheet-backdrop" onClick={() => setSheet(false)} aria-hidden />
            <div className="sb-sheet" role="dialog" aria-modal="true" aria-label="Account and workspaces">
              <div className="mb-3 flex items-center justify-between">
                <strong className="font-display text-lg">Account</strong>
                <button type="button" className="sb-icon-btn" onClick={() => setSheet(false)} aria-label="Close menu" autoFocus>
                  <X size={18} aria-hidden />
                </button>
              </div>
              <WorkspaceSwitcher list={list} currentId={currentId} onNavigate={() => setSheet(false)} />
              <nav className="sb-nav mt-3" aria-label="More destinations">
                {[...items.slice(4), SETTINGS].map((item) => <NavLink key={item.href} item={item} pathname={pathname} onClick={() => setSheet(false)} />)}
              </nav>
              <div className="mt-4 flex flex-wrap items-center gap-4"><AccountLogout /><Link href="/status" className="sb-link" onClick={() => setSheet(false)}>System status</Link></div>
            </div>
          </>
        ) : null}
      </div>
    </WorkspaceContext.Provider>
  );
}
