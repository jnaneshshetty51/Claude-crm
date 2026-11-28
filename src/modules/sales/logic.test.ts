import { describe, it, expect } from "vitest";
import { suggestStage, fillTemplate, firstName } from "./logic";

describe("suggestStage", () => {
  it("moves NEW to CONTACTED after a missed call", () => expect(suggestStage("NEW", "NO_ANSWER")).toBe("CONTACTED"));
  it("moves to QUALIFIED when interested", () => expect(suggestStage("CONTACTED", "INTERESTED")).toBe("QUALIFIED"));
  it("never moves backwards", () => expect(suggestStage("PROPOSAL", "NO_ANSWER")).toBe("PROPOSAL"));
  it("never auto-loses", () => expect(suggestStage("QUALIFIED", "NOT_INTERESTED")).toBe("QUALIFIED"));
  it("leaves closed leads alone", () => expect(suggestStage("WON", "INTERESTED")).toBe("WON"));
});

describe("templates", () => {
  it("fills merge fields, blanking unknowns", () => expect(fillTemplate("Hi {{first_name}}, from {{ rep_name }} {{nope}}!", { first_name: "Ann", rep_name: "Sam" })).toBe("Hi Ann, from Sam !"));
  it("first name", () => expect(firstName("  Olivia  Chen ")).toBe("Olivia"));
});
