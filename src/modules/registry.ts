/**
 * Module registry. Each CRM module lives in src/modules/<key> and mounts under /<key>.
 * To add a module: build it, add an entry here with status "live" and its nav items.
 * The shell (sidebar, auth, theming) picks it up automatically.
 */
import type { Capability } from "@/lib/permissions";

/** `cap`: the capability a person needs to see this item (omit = everyone). */
export type NavItem = { href: string; label: string; icon: string; cap?: Capability };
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
      { href: "/sales/call", label: "Call queue", icon: "phone", cap: "callQueue" },
      { href: "/sales/leads", label: "Leads", icon: "users", cap: "viewLeads" },
      { href: "/sales/pipeline", label: "Pipeline", icon: "columns", cap: "workLeads" },
      { href: "/sales/meetings", label: "Meetings", icon: "calendar", cap: "workLeads" },
      { href: "/sales/follow-ups", label: "Follow-ups", icon: "clock", cap: "workLeads" },
      { href: "/sales/notifications", label: "Notifications", icon: "bell" },
      { href: "/sales/templates", label: "Templates", icon: "note", cap: "workLeads" },
      { href: "/sales/whatsapp", label: "WhatsApp", icon: "chat", cap: "workLeads" },
      { href: "/sales/import", label: "Import", icon: "upload", cap: "importLeads" },
      { href: "/sales/payments", label: "Payments", icon: "card", cap: "seePayments" },
      { href: "/sales/reports", label: "Reports", icon: "chart", cap: "seeReports" },
      { href: "/sales/team", label: "Team", icon: "building", cap: "seeTeam" },
      { href: "/sales/access", label: "Users & access", icon: "shield", cap: "admin" },
      { href: "/sales/settings", label: "Settings", icon: "cog", cap: "admin" },
      { href: "/sales/audit", label: "Audit log", icon: "note", cap: "admin" },
    ],
  },
  { key: "marketing", label: "Marketing", icon: "megaphone", status: "soon", blurb: "Campaigns & attribution", nav: [] },
  { key: "support", label: "Support", icon: "lifebuoy", status: "soon", blurb: "Tickets & help desk", nav: [] },
  { key: "billing", label: "Billing", icon: "card", status: "soon", blurb: "Invoices & subscriptions", nav: [] },
];
