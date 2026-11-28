import { describe, it, expect } from "vitest";
import { CAPABILITIES, CAPABILITY_KEYS, DEFAULT_ROLES, DASHBOARDS, defaultRole, roleProblem, roleWarnings, isCapability, SENSITIVE_CAPS } from "./permissions";

const caps = (key: string) => defaultRole(key)!.capabilities as readonly string[];

describe("capability catalog", () => {
  it("every capability has a label, description and group", () => CAPABILITIES.forEach((c) => { expect(c.label).toBeTruthy(); expect(c.desc).toBeTruthy(); expect(c.group).toBeTruthy(); }));
  it("keys are unique", () => expect(new Set(CAPABILITY_KEYS).size).toBe(CAPABILITY_KEYS.length));
  it("knows what is sensitive", () => { expect(SENSITIVE_CAPS).toContain("seePayments"); expect(SENSITIVE_CAPS).toContain("admin"); expect(SENSITIVE_CAPS).not.toContain("callQueue"); });
  it("rejects unknown capabilities", () => { expect(isCapability("workLeads")).toBe(true); expect(isCapability("hack")).toBe(false); });
});

describe("default roles", () => {
  it("ships six roles, each with a valid dashboard", () => {
    expect(DEFAULT_ROLES).toHaveLength(6);
    DEFAULT_ROLES.forEach((r) => expect(DASHBOARDS.map((d) => d.key)).toContain(r.dashboard));
  });
  it("every default role is internally valid", () => DEFAULT_ROLES.forEach((r) => expect(roleProblem(r)).toBeNull()));
  it("only Admin can administer", () => DEFAULT_ROLES.forEach((r) => expect(caps(r.key).includes("admin")).toBe(r.key === "ADMIN")));
  it("admin has every capability except frontline calling", () => expect(caps("ADMIN")).toEqual(CAPABILITY_KEYS.filter((c) => c !== "callQueue" && c !== "receiveLeads")));

  it("reps and onboarding work their leads but can't import, see payments or reports", () => {
    for (const r of ["REP", "ONBOARDING"]) for (const c of ["importLeads", "seePayments", "seeReports", "manage", "seeAllLeads"]) expect(caps(r)).not.toContain(c);
    expect(caps("REP")).toContain("workLeads"); expect(caps("ONBOARDING")).toContain("workLeads");
  });
  it("the lead manager distributes leads but never works them or sees money", () => {
    for (const c of ["importLeads", "assignLeads", "seeAllLeads"]) expect(caps("LEAD_OPS")).toContain(c);
    for (const c of ["workLeads", "ownLeads", "seePayments", "recordPayments"]) expect(caps("LEAD_OPS")).not.toContain(c);
  });
  it("finance sees and verifies payments only", () => expect(caps("FINANCE")).toEqual(["seePayments", "verifyPayments"]));
  it("only reps receive distributed leads by default", () => DEFAULT_ROLES.forEach((r) => expect(caps(r.key).includes("receiveLeads")).toBe(r.key === "REP")));
});

describe("role validation", () => {
  const ok = { name: "Team Lead", dashboard: "MANAGER", capabilities: ["viewLeads", "seeAllLeads", "manage"] };
  it("accepts a sensible role", () => expect(roleProblem(ok)).toBeNull());
  it("needs a name", () => expect(roleProblem({ ...ok, name: "  " })).toMatch(/name/));
  it("needs a real dashboard", () => expect(roleProblem({ ...ok, dashboard: "NOPE" })).toMatch(/dashboard/));
  it("rejects unknown permissions", () => expect(roleProblem({ ...ok, capabilities: ["viewLeads", "godMode"] })).toMatch(/Unknown/));
  it("the Admin dashboard requires the admin permission", () => expect(roleProblem({ ...ok, dashboard: "ADMIN" })).toMatch(/Administer/));
  it("the Collections dashboard requires a payments permission", () => { expect(roleProblem({ ...ok, dashboard: "FINANCE" })).toMatch(/payments/); expect(roleProblem({ ...ok, dashboard: "FINANCE", capabilities: ["seePayments"] })).toBeNull(); });
});

describe("role warnings", () => {
  it("flags a Leads list that would be empty", () => expect(roleWarnings(["viewLeads"])).toHaveLength(1));
  it("flags a call queue with no way to log calls", () => expect(roleWarnings(["callQueue"]).join()).toMatch(/Work leads/));
  it("no warnings for a coherent role", () => expect(roleWarnings(["viewLeads", "workLeads", "ownLeads", "receiveLeads", "callQueue", "recordPayments"])).toEqual([]));
});
