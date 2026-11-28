import { describe, it, expect } from "vitest";
import { deflateRawSync } from "node:zlib";
import { assertSafeZip, SpreadsheetError } from "./zip-guard";

/** Builds a minimal valid zip with the given entries (names + uncompressed sizes), claiming `declared` bytes each. */
function zip(entries: { name: string; data: Buffer; declared?: number }[]) {
  const locals: Buffer[] = [], central: Buffer[] = []; let offset = 0;
  for (const e of entries) {
    const comp = deflateRawSync(e.data), name = Buffer.from(e.name);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(8, 8); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(e.declared ?? e.data.length, 22); lh.writeUInt16LE(name.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(8, 10); ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(e.declared ?? e.data.length, 24); ch.writeUInt16LE(name.length, 28); ch.writeUInt32LE(offset, 42);
    locals.push(lh, name, comp); central.push(ch, name); offset += 30 + name.length + comp.length;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

describe("zip bomb guard", () => {
  it("accepts a normal workbook-sized zip", () => expect(() => assertSafeZip(zip([{ name: "xl/sheet1.xml", data: Buffer.alloc(50_000, 97) }]))).not.toThrow());
  it("rejects a zip that expands enormously", () => expect(() => assertSafeZip(zip([{ name: "a", data: Buffer.from("x"), declared: 500 * 1024 * 1024 }]))).toThrow(/unreasonable size/));
  it("rejects many small entries adding up", () => expect(() => assertSafeZip(zip(Array.from({ length: 300 }, (_, i) => ({ name: `f${i}`, data: Buffer.from("x"), declared: 1024 * 1024 }))))).toThrow(SpreadsheetError));
  it("rejects too many entries", () => expect(() => assertSafeZip(zip(Array.from({ length: 500 }, (_, i) => ({ name: `f${i}`, data: Buffer.from("x") }))))).toThrow(/unusual structure/));
  it("rejects garbage", () => expect(() => assertSafeZip(Buffer.from("not a zip at all"))).toThrow(/valid \.xlsx/));
});
