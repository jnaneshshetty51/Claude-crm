import { describe, it, expect } from "vitest";
import { passwordProblem } from "./password";

describe("password policy", () => {
  it("accepts a good password", () => expect(passwordProblem("Violet-Harbor-2291")).toBeNull());
  it("rejects short", () => expect(passwordProblem("Ab1")).toMatch(/at least 10/));
  it("rejects missing digits or letters", () => { expect(passwordProblem("onlyletterslong")).toMatch(/letters and numbers/); expect(passwordProblem("12345678901234")).toMatch(/letters and numbers/); });
  it("rejects common passwords and obvious variants", () => { for (const p of ["Password123456", "qwerty12345678", "Welcome12345", "changeme12345", "Admin12345678"]) expect(passwordProblem(p), p).toMatch(/easy/); });
  it("rejects passwords built from the person's own name or email", () => {
    expect(passwordProblem("Priya-Shah-2024!", { name: "Priya Shah", email: "x@y.com" })).toMatch(/name or email/);
    expect(passwordProblem("manager-secret-99", { name: "A B", email: "manager@crm.test" })).toMatch(/name or email/);
  });
  it("is fine with short name tokens", () => expect(passwordProblem("Violet-Harbor-2291", { name: "Al Jo", email: "aj@x.co" })).toBeNull());
  it("rejects absurdly long", () => expect(passwordProblem("a1" + "x".repeat(200))).toMatch(/too long/));
});
