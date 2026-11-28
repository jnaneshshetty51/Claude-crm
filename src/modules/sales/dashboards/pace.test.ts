import { describe, it, expect } from "vitest";
import { pace, ageBuckets } from "./pace";

describe("pace", () => {
  it("no target", () => expect(pace(10, 0, 5, 30).state).toBe("none"));
  it("on pace halfway through the month", () => expect(pace(50, 100, 15, 30)).toMatchObject({ pct: 50, expected: 50, state: "on" }));
  it("a little under is still on pace (5% grace)", () => expect(pace(48, 100, 15, 30).state).toBe("on"));
  it("slightly behind", () => expect(pace(40, 100, 15, 30).state).toBe("slightly"));
  it("behind", () => expect(pace(20, 100, 15, 30).state).toBe("behind"));
  it("done once the target is met", () => expect(pace(120, 100, 5, 30)).toMatchObject({ state: "done", pct: 120 }));
  it("early in the month nobody is behind", () => expect(pace(0, 100, 0, 30).state).toBe("on"));
});
describe("ageBuckets", () => it("buckets ages", () => expect(ageBuckets([0, 0.5, 1, 2.9, 3, 6, 7, 30])).toEqual({ under1: 2, d1to3: 2, d3to7: 2, over7: 2 })));
