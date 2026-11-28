import "server-only";
import ExcelJS from "exceljs";
import { assertSafeZip, SpreadsheetError } from "./zip-guard";
export { SpreadsheetError };

export const MAX_FILE_BYTES = 8 * 1024 * 1024;
export const MAX_ROWS = 10_000;

export type Parsed = { headers: string[]; rows: string[][]; sheet?: string };

/** Minimal RFC-4180 parser: quotes, escaped quotes, CRLF, custom delimiter. */
export function parseDelimited(text: string, delim = ","): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += c;
    } else if (c === '"' && cell === "") q = true;
    else if (c === delim) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((x) => x.trim() !== "")) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim() !== "")) rows.push(row);
  return rows;
}

/** Excel in some locales saves "CSV" with ; or tab. Pick whichever appears most in the header line. */
export function detectDelimiter(text: string): string {
  const first = text.split(/\r?\n/, 1)[0] ?? "";
  const counts = [",", ";", "\t", "|"].map((d) => [d, first.split(d).length - 1] as const);
  return counts.sort((a, b) => b[1] - a[1])[0][1] > 0 ? counts.sort((a, b) => b[1] - a[1])[0][0] : ",";
}

function cellText(v: ExcelJS.CellValue): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    const o = v as unknown as Record<string, unknown>;
    if (Array.isArray(o.richText)) return (o.richText as { text: string }[]).map((r) => r.text).join("");
    if ("result" in o) return cellText(o.result as ExcelJS.CellValue);
    if ("text" in o) return cellText(o.text as ExcelJS.CellValue);
    if ("hyperlink" in o) return String(o.hyperlink).replace(/^mailto:/, "");
    if ("error" in o) return "";
    return "";
  }
  if (typeof v === "number") return Number.isInteger(v) ? v.toLocaleString("fullwide", { useGrouping: false }) : String(v);
  return String(v).trim();
}



export async function parseSpreadsheet(buf: Buffer, filename: string): Promise<Parsed> {
  if (buf.length === 0) throw new SpreadsheetError("The file is empty.");
  if (buf.length > MAX_FILE_BYTES) throw new SpreadsheetError("File is too large (8 MB max). Split it into smaller files.");
  const isZip = buf[0] === 0x50 && buf[1] === 0x4b;
  const isOle = buf[0] === 0xd0 && buf[1] === 0xcf;
  let rows: string[][];
  let sheet: string | undefined;

  if (isOle) throw new SpreadsheetError("Old .xls files aren’t supported. Open it in Excel and choose Save As → .xlsx or .csv.");
  if (isZip) {
    assertSafeZip(buf);
    const wb = new ExcelJS.Workbook();
    try { await wb.xlsx.load(buf as unknown as ExcelJS.Buffer); } catch { throw new SpreadsheetError("Couldn’t read that Excel file. Is it a valid .xlsx?"); }
    const ws = wb.worksheets.find((w) => w.actualRowCount > 0);
    if (!ws) throw new SpreadsheetError("The workbook has no data.");
    sheet = ws.name;
    rows = [];
    const cols = ws.actualColumnCount;
    ws.eachRow({ includeEmpty: false }, (r) => {
      const out: string[] = [];
      for (let c = 1; c <= cols; c++) out.push(cellText(r.getCell(c).value));
      if (out.some((x) => x !== "")) rows.push(out);
    });
  } else {
    if (!/\.(csv|txt|tsv)$/i.test(filename)) throw new SpreadsheetError("Upload a .csv or .xlsx file.");
    let text = buf.toString("utf8");
    if (text.includes("�") && !text.includes("\u0000")) text = buf.toString("latin1"); // legacy Windows exports
    text = text.replace(/^﻿/, "");
    rows = parseDelimited(text, detectDelimiter(text));
  }

  if (rows.length < 2) throw new SpreadsheetError("Need a header row and at least one lead.");
  if (rows.length - 1 > MAX_ROWS) throw new SpreadsheetError(`That’s ${(rows.length - 1).toLocaleString()} rows. Import up to ${MAX_ROWS.toLocaleString()} at a time.`);
  const width = Math.max(...rows.slice(0, 50).map((r) => r.length));
  const headers = Array.from({ length: width }, (_, i) => (rows[0][i] ?? "").trim() || `Column ${i + 1}`);
  return { headers, rows: rows.slice(1).map((r) => Array.from({ length: width }, (_, i) => (r[i] ?? "").trim())), sheet };
}

export function toCsv(rows: (string | number | null | undefined)[][]): string {
  const esc = (v: string | number | null | undefined) => {
    let s = v === null || v === undefined ? "" : String(v);
    if (/^[=+\-@\t\r]/.test(s) && !/^\+?\d[\d\s-]*$/.test(s)) s = "'" + s; // neutralise spreadsheet formula injection
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "﻿" + rows.map((r) => r.map(esc).join(",")).join("\r\n") + "\r\n";
}

export async function toXlsx(sheetName: string, rows: (string | number | Date | null | undefined)[][]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(sheetName);
  rows.forEach((r) => ws.addRow(r.map((v) => (typeof v === "string" && /^[=+\-@]/.test(v) && !/^\+?\d[\d\s-]*$/.test(v) ? "'" + v : v))));
  ws.getRow(1).font = { bold: true };
  ws.views = [{ state: "frozen", ySplit: 1 }];
  ws.columns.forEach((c) => { c.width = 18; });
  return Buffer.from(await wb.xlsx.writeBuffer());
}
