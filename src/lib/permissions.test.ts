import { describe, it, expect } from "vitest";
import { can, ROLE_KEYS, ROLES, roleLabel, isRole } from "./permissions";

describe("permission matrix", () => {
  it("every role has a label and blurb", () => ROLES.forEach((r) => { expect(r.label).toBeTruthy(); expect(r.blurb).toBeTruthy(); }));
  it("admin can do everything a manager can", () => {
    for (const cap of ["manage", "seeAllLeads", "workLeads", "importLeads", "seePayments", "verifyPayments", "seeReports", "seeTeam"] as const) expect(can("ADMIN", cap)).toBe(true);
  });
  it("only admins are admins", () => ROLE_KEYS.filter((r) => can(r, "admin")).forEach((r) => expect(r).toBe("ADMIN")));

  it("reps and onboarding work their leads but can't import, see payments or reports", () => {
    for (const r of ["REP", "ONBOARDING"]) {
      expect(can(r, "workLeads")).toBe(true);
      expect(can(r, "seeAllLeads")).toBe(false);
      expect(can(r, "importLeads")).toBe(false);
      expect(can(r, "seePayments")).toBe(false);
      expect(can(r, "seeReports")).toBe(false);
      expect(can(r, "manage")).toBe(false);
    }
  });
  it("lead managers distribute leads but never work them or see money", () => {
    expect(can("LEAD_OPS", "importLeads")).toBe(true);
    expect(can("LEAD_OPS", "assignLeads")).toBe(true);
    expect(can("LEAD_OPS", "seeAllLeads")).toBe(true);
    expect(can("LEAD_OPS", "workLeads")).toBe(false);
    expect(can("LEAD_OPS", "ownLeads")).toBe(false);
    expect(can("LEAD_OPS", "seePayments")).toBe(false);
  });
  it("finance sees and verifies payments only", () => {
    expect(can("FINANCE", "seePayments")).toBe(true);
    expect(can("FINANCE", "verifyPayments")).toBe(true);
    for (const cap of ["workLeads", "seeAllLeads", "importLeads", "assignLeads", "seeReports", "manage", "callQueue"] as const) expect(can("FINANCE", cap)).toBe(false);
  });
  it("only roles that can work leads can own them", () => ROLE_KEYS.forEach((r) => expect(can(r, "ownLeads")).toBe(can(r, "workLeads"))));
  it("unknown roles can do nothing", () => { expect(can("HACKER", "workLeads")).toBe(false); expect(isRole("HACKER")).toBe(false); expect(roleLabel("HACKER")).toBe("HACKER"); });
});
