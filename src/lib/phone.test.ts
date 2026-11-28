import { describe, it, expect } from "vitest";
import { normalizePhone, waDigits } from "./phone";

describe("normalizePhone", () => {
  it("handles formatted international numbers", () => expect(normalizePhone("+91 98765-43210")).toBe("+919876543210"));
  it("converts 00 prefix", () => expect(normalizePhone("0091 9876543210")).toBe("+919876543210"));
  it("applies default country code", () => expect(normalizePhone("9876543210", "91")).toBe("+919876543210"));
  it("drops a leading trunk zero", () => expect(normalizePhone("098765 43210", "+91")).toBe("+919876543210"));
  it("does not double-prefix", () => expect(normalizePhone("919876543210", "91")).toBe("+919876543210"));
  it("repairs spreadsheet floats", () => { expect(normalizePhone("9876543210.0", "91")).toBe("+919876543210"); expect(normalizePhone("9.876543210E9", "91")).toBe("+919876543210"); });
  it("without a default cc leaves local numbers as digits", () => expect(normalizePhone("(555) 123-4567")).toBe("5551234567"));
  it("rejects junk", () => { expect(normalizePhone("12")).toBeNull(); expect(normalizePhone("")).toBeNull(); expect(normalizePhone(null)).toBeNull(); });
  it("waDigits strips the plus", () => expect(waDigits("+919876543210")).toBe("919876543210"));
});
