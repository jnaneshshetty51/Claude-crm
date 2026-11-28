import { describe, it, expect } from "vitest";
import { suggestStage, fillTemplate, firstName, furthest, missingForStage, daysInStage } from "./logic";

describe("suggestStage", () => {
  it("moves NEW to CONTACTED after a missed call", () => expect(suggestStage("NEW", "NO_ANSWER")).toBe("CONTACTED"));
  it("moves to QUALIFIED when interested", () => expect(suggestStage("CONTACTED", "INTERESTED")).toBe("QUALIFIED"));
  it("suggests MEETING when a meeting is booked", () => expect(suggestStage("QUALIFIED", "MEETING_SET")).toBe("MEETING"));
  it("never moves backwards", () => expect(suggestStage("ONBOARDING", "INTERESTED")).toBe("ONBOARDING"));
  it("never auto-loses", () => expect(suggestStage("QUALIFIED", "NOT_INTERESTED")).toBe("QUALIFIED"));
  it("leaves closed leads alone", () => { expect(suggestStage("WON", "INTERESTED")).toBe("WON"); expect(suggestStage("LOST", "MEETING_SET")).toBe("LOST"); });
});

describe("furthest stage reached", () => {
  it("keeps the highest stage", () => { expect(furthest("MEETING", "CONTACTED")).toBe("MEETING"); expect(furthest("QUALIFIED", "PAYMENT")).toBe("PAYMENT"); });
  it("ignores LOST so progress is kept", () => expect(furthest("ONBOARDING", "LOST")).toBe("ONBOARDING"));
  it("starts from NEW", () => expect(furthest("NEW", "NEW")).toBe("NEW"));
});

describe("stage requirements", () => {
  const when = new Date();
  it("meeting needs a time", () => { expect(missingForStage("MEETING", {})).toEqual(["meetingAt"]); expect(missingForStage("MEETING", { meetingAt: when })).toEqual([]); });
  it("onboarding needs a time", () => expect(missingForStage("ONBOARDING", {})).toEqual(["onboardingAt"]));
  it("paid needs a real payment", () => { expect(missingForStage("WON", {})).toEqual(["payment"]); expect(missingForStage("WON", { payment: { amount: 0 } })).toEqual(["payment"]); expect(missingForStage("WON", { payment: { amount: 5000 } })).toEqual([]); });
  it("lost needs a reason", () => { expect(missingForStage("LOST", { lostReason: "  " })).toEqual(["lostReason"]); expect(missingForStage("LOST", { lostReason: "Price" })).toEqual([]); });
  it("other stages need nothing", () => expect(missingForStage("QUALIFIED", {})).toEqual([]));
});

describe("templates", () => {
  it("fills merge fields, blanking unknowns", () => expect(fillTemplate("Hi {{first_name}}, from {{ rep_name }} {{nope}}!", { first_name: "Ann", rep_name: "Sam" })).toBe("Hi Ann, from Sam !"));
  it("first name", () => expect(firstName("  Olivia  Chen ")).toBe("Olivia"));
});

describe("time in stage", () => {
  it("counts whole days", () => expect(daysInStage(new Date("2026-11-20T10:00:00Z"), new Date("2026-11-28T09:00:00Z"))).toBe(7));
});

import { balancedDeal } from "./logic";
describe("balancedDeal", () => {
  const tally = (ids: string[]) => ids.reduce<Record<string, number>>((a, id) => ({ ...a, [id]: (a[id] ?? 0) + 1 }), {});
  it("evens out when everyone starts equal", () => expect(tally(balancedDeal(7, [{ id: "a", load: 0 }, { id: "b", load: 0 }, { id: "c", load: 0 }]))).toEqual({ a: 3, b: 2, c: 2 }));
  it("gives more to whoever has less waiting", () => expect(tally(balancedDeal(6, [{ id: "a", load: 10 }, { id: "b", load: 0 }]))).toEqual({ b: 6 }));
  it("converges to equal totals", () => {
    const r = tally(balancedDeal(10, [{ id: "a", load: 4 }, { id: "b", load: 0 }]));
    expect(4 + (r.a ?? 0)).toBe(7); expect(r.b).toBe(7);
  });
  it("handles nobody", () => expect(balancedDeal(5, [])).toEqual([]));
});
