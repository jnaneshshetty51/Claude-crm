import { describe, it, expect } from "vitest";
import { buildLeads, suggestMapping, roundRobin } from "./importing";

const opts = { defaultCc: "91", defaultSource: "Justdial", keepExtra: true };

describe("suggestMapping", () => {
  it("recognises common headers and keeps the rest as extra", () => {
    expect(suggestMapping(["Full Name", "Mobile No", "E-mail", "Company Name", "Budget", "Remarks", "Pincode"]))
      .toEqual(["name", "phone", "email", "company", "value", "notes", "extra"]);
  });
  it("uses each core field once", () => expect(suggestMapping(["Phone", "Mobile"])).toEqual(["phone", "extra"]));
  it("understands first/last name", () => expect(suggestMapping(["First Name", "Last Name"])).toEqual(["first_name", "last_name"]));
});

describe("buildLeads", () => {
  const headers = ["First Name", "Last Name", "Mobile", "Email", "City", "Budget", "Pincode"];
  const m = suggestMapping(headers);

  it("builds leads, normalises phones, keeps extras", () => {
    const { leads, errors } = buildLeads(headers, [["Ann", "Lee", "98765 43210", "ANN@X.IO", "Pune", "₹1,20,000", "411001"]], m, opts);
    expect(errors).toEqual([]);
    expect(leads[0]).toMatchObject({ name: "Ann Lee", phone: "+919876543210", email: "ann@x.io", city: "Pune", value: 120000, source: "Justdial", extra: { Pincode: "411001" } });
  });
  it("reports rows with no usable contact, with spreadsheet row numbers", () => {
    const { leads, errors } = buildLeads(headers, [["A", "", "12", "bad", "", "", ""], ["B", "", "9876543210", "", "", "", ""]], m, opts);
    expect(leads).toHaveLength(1);
    expect(errors).toEqual([{ row: 2, message: "No valid phone or email" }]);
  });
  it("skips in-file duplicates", () => {
    const { leads, duplicates } = buildLeads(headers, [["A", "", "9876543210", "", "", "", ""], ["B", "", "+91 98765 43210", "", "", "", ""]], m, opts);
    expect(leads).toHaveLength(1);
    expect(duplicates).toEqual([{ row: 3, message: "Duplicate within the file" }]);
  });
  it("falls back to company or phone when the name is blank", () => {
    const h = ["Company", "Phone"];
    const { leads } = buildLeads(h, [["Acme", "9876543210"], ["", "9123456789"]], suggestMapping(h), opts);
    expect(leads.map((l) => l.name)).toEqual(["Acme", "+919123456789"]);
  });
  it("uses a mapped source column over the default", () => {
    const h = ["Name", "Phone", "Source"];
    expect(buildLeads(h, [["A", "9876543210", "IndiaMART"]], suggestMapping(h), opts).leads[0].source).toBe("IndiaMART");
  });
  it("can drop unmapped columns", () => {
    const { leads } = buildLeads(headers, [["A", "", "9876543210", "", "", "", "411001"]], m, { ...opts, keepExtra: false });
    expect(leads[0].extra).toBeUndefined();
  });
  it("ignores fully blank rows", () => expect(buildLeads(headers, [["", "", "", "", "", "", ""]], m, opts)).toMatchObject({ leads: [], errors: [] }));
});

describe("roundRobin", () => {
  it("deals evenly in order", () => expect(roundRobin(5, [{ id: "a" }, { id: "b" }])).toEqual(["a", "b", "a", "b", "a"]));
  it("handles no reps", () => expect(roundRobin(3, [])).toEqual([]));
});
