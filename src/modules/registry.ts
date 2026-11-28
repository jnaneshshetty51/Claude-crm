/**
 * Module registry. Each CRM module lives in src/modules/<key> and mounts under /<key>.
 * To add a module: build it, add an entry here with status "live" and its nav items.
 * The shell (sidebar, auth, theming) picks it up automatically.
 */
export type NavItem = { href: string; label: string; icon: string; managerOnly?: boolean; adminOnly?: boolean };
export type CrmModule = {
  key: string;
  label: string;
  icon: string;
  status: "live" | "soon";
  blurb: string;
  nav: NavItem[];
};

export const MODULES: CrmModule[] = [
  {
    key: "sales",
    label: "Sales",
    icon: "chart",
    status: "live",
    blurb: "Leads, calls and pipeline",
    nav: [
      { href: "/sales", label: "Overview", icon: "home" },
      { href: "/sales/call", label: "Call queue", icon: "phone" },
      { href: "/sales/leads", label: "Leads", icon: "users" },
      { href: "/sales/pipeline", label: "Pipeline", icon: "columns" },
      { href: "/sales/meetings", label: "Meetings", icon: "calendar" },
      { href: "/sales/follow-ups", label: "Follow-ups", icon: "clock" },
      { href: "/sales/notifications", label: "Notifications", icon: "bell" },
      { href: "/sales/templates", label: "Templates", icon: "note" },
      { href: "/sales/whatsapp", label: "WhatsApp", icon: "chat" },
      { href: "/sales/import", label: "Import", icon: "upload", managerOnly: true },
      { href: "/sales/payments", label: "Payments", icon: "card", managerOnly: true },
      { href: "/sales/reports", label: "Reports", icon: "chart", managerOnly: true },
      { href: "/sales/team", label: "Team", icon: "shield", managerOnly: true },
      { href: "/sales/settings", label: "Settings", icon: "cog", adminOnly: true },
      { href: "/sales/audit", label: "Audit log", icon: "note", adminOnly: true },
    ],
  },
  { key: "marketing", label: "Marketing", icon: "megaphone", status: "soon", blurb: "Campaigns & attribution", nav: [] },
  { key: "support", label: "Support", icon: "lifebuoy", status: "soon", blurb: "Tickets & help desk", nav: [] },
  { key: "billing", label: "Billing", icon: "card", status: "soon", blurb: "Invoices & subscriptions", nav: [] },
];
