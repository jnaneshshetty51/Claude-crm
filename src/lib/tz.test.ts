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
