import { describe, it, expect } from "vitest";
import { zonedToUtc, toInputValue, startOfDay } from "./tz";

describe("timezone helpers", () => {
  it("converts Kolkata wall time to UTC", () => expect(zonedToUtc("2026-11-29T09:00", "Asia/Kolkata")!.toISOString()).toBe("2026-11-29T03:30:00.000Z"));
  it("round-trips through the input format", () => {
    const d = zonedToUtc("2026-03-08T09:15", "America/New_York")!;
    expect(toInputValue(d, "America/New_York")).toBe("2026-03-08T09:15");
  });
  it("start of day respects the zone", () => {
    const d = new Date("2026-11-28T20:00:00Z"); // already Nov 29 in Kolkata
    expect(startOfDay(d, "Asia/Kolkata").toISOString()).toBe("2026-11-28T18:30:00.000Z");
  });
  it("rejects garbage", () => expect(zonedToUtc("nope")).toBeNull());
});

import { monthKey, monthRange } from "./tz";
describe("month helpers", () => {
  it("month key uses the org zone", () => expect(monthKey(new Date("2026-11-30T20:00:00Z"), "Asia/Kolkata")).toBe("2026-12"));
  it("month range covers the whole month", () => {
    const r = monthRange(new Date("2026-02-10T06:00:00Z"), "Asia/Kolkata");
    expect(r.days).toBe(28); expect(r.start.toISOString()).toBe("2026-01-31T18:30:00.000Z"); expect(r.elapsed).toBe(10);
  });
});
