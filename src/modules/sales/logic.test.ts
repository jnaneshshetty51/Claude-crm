import { describe, it, expect } from "vitest";
import { suggestStage, parseCsv, rowsToLeads, normalizePhone } from "./logic";

describe("suggestStage", () => {
  it("moves NEW to CONTACTED after a missed call", () => expect(suggestStage("NEW", "NO_ANSWER")).toBe("CONTACTED"));
  it("moves to QUALIFIED when interested", () => expect(suggestStage("CONTACTED", "INTERESTED")).toBe("QUALIFIED"));
  it("never moves backwards", () => expect(suggestStage("PROPOSAL", "NO_ANSWER")).toBe("PROPOSAL"));
  it("never auto-loses", () => expect(suggestStage("QUALIFIED", "NOT_INTERESTED")).toBe("QUALIFIED"));
  it("leaves closed leads alone", () => expect(suggestStage("WON", "INTERESTED")).toBe("WON"));
});

describe("csv import", () => {
  it("parses quotes and CRLF", () => {
    const rows = parseCsv('Name,Company\r\n"Doe, Jane","Acme ""Co"""\r\n');
    expect(rows).toEqual([["Name", "Company"], ["Doe, Jane", 'Acme "Co"']]);
  });
  it("maps headers and reports bad rows", () => {
    const { leads, errors } = rowsToLeads(parseCsv("Full Name,E-mail,Source,Deal Value\nAnn,ann@x.io,Referral,\"$1,200\"\n,b@x.io,,\nBob,nope,,"));
    expect(leads).toEqual([{ name: "Ann", company: undefined, email: "ann@x.io", phone: undefined, source: "REFERRAL", value: 1200, notes: undefined }]);
    expect(errors).toHaveLength(2);
  });
  it("requires a name column", () => expect(rowsToLeads(parseCsv("email\na@b.co")).errors[0]).toMatch(/name/));
});

describe("normalizePhone", () => {
  it("strips punctuation", () => expect(normalizePhone("(555) 123-4567")).toBe("5551234567"));
  it("rejects junk", () => expect(normalizePhone("12")).toBeNull());
});
