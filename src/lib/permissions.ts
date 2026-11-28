/**
 * The capability catalog and the default roles. Pure (no server imports) so client components can use it.
 *
 * A *capability* is one thing a person may do. A *role* is a named bundle of capabilities plus a dashboard layout;
 * roles live in the database and the admin edits them. The six DEFAULT_ROLES below are what a fresh install ships with.
 * Everything at runtime checks capabilities (via the signed-in user's `caps`), never role names.
 */

export type CapGroup = "Leads" | "Calling" | "Money" | "Team" | "Administration";

export const CAPABILITIES = [
  // ---- Leads
  { key: "viewLeads", group: "Leads", label: "Open the Leads list", desc: "Needs “See every lead” or “Work leads” to show anything." },
  { key: "seeAllLeads", group: "Leads", label: "See every lead", desc: "Not just their own. Includes unassigned and other people's leads.", sensitive: true },
  { key: "editLeads", group: "Leads", label: "Add and edit leads", desc: "Create leads and correct their details (name, phone, email, notes)." },
  { key: "workLeads", group: "Leads", label: "Work leads", desc: "Log calls and meetings, move stages, add notes and follow-ups, send WhatsApp and email." },
  { key: "ownLeads", group: "Leads", label: "Can be given leads", desc: "Appears in “assign to” lists and can be given a meeting or onboarding call." },
  { key: "receiveLeads", group: "Leads", label: "Receives new leads", desc: "Included when the Lead Manager distributes the unassigned pool." },
  { key: "assignLeads", group: "Leads", label: "Assign leads", desc: "Change who owns a lead, in bulk or one at a time, and distribute the pool." },
  { key: "importLeads", group: "Leads", label: "Import leads", desc: "Upload CSV / Excel files and undo imports." },
  { key: "exportLeads", group: "Leads", label: "Export leads", desc: "Download lead lists as Excel or CSV.", sensitive: true },
  // ---- Calling
  { key: "callQueue", group: "Calling", label: "Use the call queue", desc: "The prioritised list of who to call next." },
  // ---- Money
  { key: "recordPayments", group: "Money", label: "Record payments", desc: "Mark a lead Paid by recording the money received." },
  { key: "seePayments", group: "Money", label: "See all payments", desc: "The Payments page: collections, who still has to pay, exports.", sensitive: true },
  { key: "verifyPayments", group: "Money", label: "Verify payments", desc: "Confirm that recorded money is actually in the account.", sensitive: true },
  // ---- Team
  { key: "manage", group: "Team", label: "Manage the team", desc: "Archive and restore leads, bulk stage changes, void payments, edit message templates, set targets, view other people's dashboards." },
  { key: "seeReports", group: "Team", label: "See reports", desc: "Conversion funnel, rep performance, source quality, revenue.", sensitive: true },
  { key: "seeTeam", group: "Team", label: "See the team page", desc: "People, their numbers, pipelines and targets." },
  // ---- Administration
  { key: "admin", group: "Administration", label: "Administer the system", desc: "Users, roles and permissions, settings and the audit log. Full control.", sensitive: true },
] as const satisfies readonly { key: string; group: CapGroup; label: string; desc: string; sensitive?: boolean }[];

export type Capability = (typeof CAPABILITIES)[number]["key"];
export const CAPABILITY_KEYS = CAPABILITIES.map((c) => c.key) as Capability[];
export const CAP_GROUPS: CapGroup[] = ["Leads", "Calling", "Money", "Team", "Administration"];
export const isCapability = (k: string): k is Capability => (CAPABILITY_KEYS as string[]).includes(k);
export const capLabel = (k: string) => CAPABILITIES.find((c) => c.key === k)?.label ?? k;
export const SENSITIVE_CAPS = CAPABILITIES.filter((c) => "sensitive" in c && c.sensitive).map((c) => c.key) as Capability[];

/** Which layout a role's dashboard uses. */
export const DASHBOARDS = [
  { key: "ADMIN", label: "Admin overview", blurb: "System health, people, data quality, access." },
  { key: "MANAGER", label: "Team overview", blurb: "Targets, scoreboard, what needs attention." },
  { key: "LEAD_OPS", label: "Lead pool", blurb: "Unassigned pool, fair distribution, source quality." },
  { key: "REP", label: "My day", blurb: "Call queue, today's schedule, my targets." },
  { key: "ONBOARDING", label: "My schedule", blurb: "Meetings and onboarding calls, payments to follow." },
  { key: "FINANCE", label: "Collections", blurb: "Payments to verify, collected vs verified." },
] as const;
export type DashboardKey = (typeof DASHBOARDS)[number]["key"];
export const isDashboard = (k: string): k is DashboardKey => DASHBOARDS.some((d) => d.key === k);

export type RoleDef = { key: string; name: string; description: string; dashboard: DashboardKey; capabilities: Capability[]; isSystem: boolean };

/** Admin holds everything except the two "frontline caller" behaviours (call queue, being dealt new leads). */
const ADMIN_CAPS = CAPABILITY_KEYS.filter((c) => c !== "callQueue" && c !== "receiveLeads");
export const DEFAULT_ROLES: RoleDef[] = [
  { key: "ADMIN", name: "Admin", dashboard: "ADMIN", isSystem: true, description: "Runs the system: people, access, settings, audit. Full control — this role can't be edited.", capabilities: ADMIN_CAPS },
  {
    key: "MANAGER", name: "Sales Manager", dashboard: "MANAGER", isSystem: true, description: "Owns team results: targets, reports, payments, reassigning leads.",
    capabilities: ["viewLeads", "seeAllLeads", "editLeads", "workLeads", "ownLeads", "assignLeads", "importLeads", "exportLeads", "callQueue", "recordPayments", "seePayments", "verifyPayments", "manage", "seeReports", "seeTeam"],
  },
  { key: "LEAD_OPS", name: "Lead Manager", dashboard: "LEAD_OPS", isSystem: true, description: "Collects and imports leads and hands them out to the team.", capabilities: ["viewLeads", "seeAllLeads", "editLeads", "assignLeads", "importLeads", "exportLeads"] },
  { key: "REP", name: "Sales Rep", dashboard: "REP", isSystem: true, description: "Calls leads, qualifies them and books meetings.", capabilities: ["viewLeads", "editLeads", "workLeads", "ownLeads", "receiveLeads", "callQueue", "recordPayments"] },
  { key: "ONBOARDING", name: "Onboarding Specialist", dashboard: "ONBOARDING", isSystem: true, description: "Takes meetings and onboarding calls; follows through to payment.", capabilities: ["viewLeads", "editLeads", "workLeads", "ownLeads", "recordPayments"] },
  { key: "FINANCE", name: "Finance", dashboard: "FINANCE", isSystem: true, description: "Verifies that money has actually been received.", capabilities: ["seePayments", "verifyPayments"] },
];
export const defaultRole = (key: string) => DEFAULT_ROLES.find((r) => r.key === key);

/** Roles can't be saved in a state that makes no sense. Returns a problem message, or null. */
export function roleProblem(r: { name: string; dashboard: string; capabilities: string[] }): string | null {
  if (!r.name.trim()) return "Give the role a name";
  if (r.name.trim().length > 60) return "Keep the name under 60 characters";
  if (!isDashboard(r.dashboard)) return "Choose a dashboard layout";
  if (r.capabilities.some((c) => !isCapability(c))) return "Unknown permission";
  if (r.dashboard === "ADMIN" && !r.capabilities.includes("admin")) return "The Admin overview dashboard needs the “Administer the system” permission";
  if (r.dashboard === "FINANCE" && !r.capabilities.some((c) => c === "seePayments" || c === "verifyPayments")) return "The Collections dashboard needs a payments permission";
  return null;
}

/** Warnings (not errors) that help the admin avoid building a role that confuses people. */
export function roleWarnings(caps: string[]): string[] {
  const has = (c: Capability) => caps.includes(c);
  const w: string[] = [];
  if (has("viewLeads") && !has("seeAllLeads") && !has("workLeads")) w.push("“Open the Leads list” shows nothing without “See every lead” or “Work leads”.");
  if (has("callQueue") && !has("workLeads")) w.push("The call queue needs “Work leads” to log calls.");
  if (has("recordPayments") && !has("workLeads")) w.push("“Record payments” works from a lead, so it also needs “Work leads”.");
  if (has("receiveLeads") && !has("ownLeads")) w.push("A person who receives leads should also be “Can be given leads”.");
  if (has("assignLeads") && !has("seeAllLeads") && !has("manage")) w.push("Assigning leads is easiest with “See every lead”.");
  return w;
}
