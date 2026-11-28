/**
 * Who can do what. This is the single source of truth: the server checks it on every action and page,
 * and the UI uses it to decide what to show. Pure (no server imports) so client components can use it too.
 */
export const ROLES = [
  { key: "ADMIN", label: "Admin", blurb: "Runs the system: people, settings, audit. Sees everything." },
  { key: "MANAGER", label: "Sales Manager", blurb: "Owns team results: targets, reports, payments, reassigning leads." },
  { key: "LEAD_OPS", label: "Lead Manager", blurb: "Collects and imports leads and hands them out to the team." },
  { key: "REP", label: "Sales Rep", blurb: "Calls leads, qualifies them and books meetings." },
  { key: "ONBOARDING", label: "Onboarding Specialist", blurb: "Takes meetings and onboarding calls; follows through to payment." },
  { key: "FINANCE", label: "Finance", blurb: "Verifies that money has actually been received." },
] as const;
export type Role = (typeof ROLES)[number]["key"];
export const ROLE_KEYS = ROLES.map((r) => r.key) as Role[];
export const roleLabel = (r: string) => ROLES.find((x) => x.key === r)?.label ?? r;
export const isRole = (r: string): r is Role => (ROLE_KEYS as string[]).includes(r);

const ADMIN: Role[] = ["ADMIN"];
const MGMT: Role[] = ["ADMIN", "MANAGER"];

export const CAPABILITIES = {
  /** Team-level control: archive, void payments, templates, targets, team page. */
  manage: MGMT,
  admin: ADMIN,
  /** See every lead in the CRM (not just their own). */
  seeAllLeads: ["ADMIN", "MANAGER", "LEAD_OPS"],
  /** Work a lead: log calls and meetings, move stages, notes, follow-ups, message, record payments. */
  workLeads: ["ADMIN", "MANAGER", "REP", "ONBOARDING"],
  /** Can be the owner of a lead (appears in "assign to" lists). */
  ownLeads: ["ADMIN", "MANAGER", "REP", "ONBOARDING"],
  importLeads: ["ADMIN", "MANAGER", "LEAD_OPS"],
  assignLeads: ["ADMIN", "MANAGER", "LEAD_OPS"],
  exportLeads: ["ADMIN", "MANAGER", "LEAD_OPS"],
  /** Open the Leads list. */
  viewLeads: ["ADMIN", "MANAGER", "LEAD_OPS", "REP", "ONBOARDING"],
  /** Add or edit a lead's basic details. */
  editLeads: ["ADMIN", "MANAGER", "LEAD_OPS", "REP", "ONBOARDING"],
  seePayments: ["ADMIN", "MANAGER", "FINANCE"],
  verifyPayments: ["ADMIN", "MANAGER", "FINANCE"],
  seeReports: MGMT,
  seeTeam: MGMT,
  /** Start the calling workflow. */
  callQueue: ["MANAGER", "REP"],
} as const satisfies Record<string, readonly Role[]>;
export type Capability = keyof typeof CAPABILITIES;

export const can = (role: string, cap: Capability): boolean => (CAPABILITIES[cap] as readonly string[]).includes(role);

/** Each role's landing dashboard. */
export const DASHBOARD_FOR: Record<Role, string> = {
  ADMIN: "Admin overview", MANAGER: "Team overview", LEAD_OPS: "Lead pool", REP: "My day", ONBOARDING: "My schedule", FINANCE: "Collections",
};
