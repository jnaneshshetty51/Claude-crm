"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon } from "./Icon";
import { MODULES } from "@/modules/registry";
import { logout } from "@/lib/auth-actions";
import { initials } from "@/lib/format";
import { ReminderWatcher } from "./ReminderWatcher";

export function Shell({ user, orgName, unread, children }: { user: { name: string; role: string }; orgName: string; unread: number; children: React.ReactNode }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
  const active = MODULES.find((m) => path.startsWith(`/${m.key}`)) ?? MODULES[0];
  const isActive = (href: string) => (href === `/${active.key}` ? path === href : path.startsWith(href));

  return (
    <div className="shell">
      <div className="topbar-mobile">
        <button className="btn btn-icon btn-sm" aria-label="Open menu" aria-expanded={open} onClick={() => setOpen(true)}><Icon name="menu" size={16} /></button>
        <span>{active.label}</span>
      </div>
      {open && <div className="scrim" onClick={() => setOpen(false)} />}
      <aside className={`sidebar${open ? " open" : ""}`} aria-label="Primary">
        <div className="brand">
          <span className="brand-mark"><Icon name="spark" size={15} /></span> {orgName}
        </div>
        <nav aria-label={`${active.label} navigation`}>
          {active.nav
            .filter((n) => (!n.managerOnly || user.role !== "REP") && (!n.adminOnly || user.role === "ADMIN"))
            .map((n) => (
              <Link key={n.href} href={n.href} className="nav-item" aria-current={isActive(n.href) ? "page" : undefined}>
                <Icon name={n.icon} /> {n.label}
                {n.href === "/sales/notifications" && unread > 0 && <span className="count-badge" aria-label={`${unread} unread`}>{unread > 99 ? "99+" : unread}</span>}
              </Link>
            ))}
        </nav>
        <div className="side-label">Modules</div>
        {MODULES.map((m) =>
          m.status === "live" ? (
            <Link key={m.key} href={`/${m.key}`} className="nav-item" aria-current={m.key === active.key ? "page" : undefined}>
              <Icon name={m.icon} /> {m.label}
            </Link>
          ) : (
            <div key={m.key} className="nav-item soon" aria-disabled="true">
              <Icon name={m.icon} /> {m.label} <span className="pill-soon">Soon</span>
            </div>
          ),
        )}
        <div className="side-foot">
          <span className="avatar">{initials(user.name)}</span>
          <div className="who ellip"><Link href="/account" style={{ display: "block" }}><b>{user.name}</b></Link><span className="muted" style={{ fontSize: 12 }}>{user.role[0] + user.role.slice(1).toLowerCase()}</span></div>
          <form action={logout}>
            <button className="btn btn-icon btn-sm" aria-label="Sign out" title="Sign out"><Icon name="logout" size={15} /></button>
          </form>
        </div>
      </aside>
      <main className="main" id="main">{children}</main>
      <ReminderWatcher />
    </div>
  );
}
