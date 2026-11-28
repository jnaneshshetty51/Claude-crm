export class SpreadsheetError extends Error {}

/**
 * An .xlsx is a zip. A tiny file can inflate to gigabytes ("zip bomb"), so read the zip's own table of contents
 * first and refuse anything that would expand too far, before a spreadsheet library ever touches it.
 */
export function assertSafeZip(buf: Buffer, maxUncompressed = 120 * 1024 * 1024, maxEntries = 400) {
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (eocd < 0 || eocd + 22 > buf.length) throw new SpreadsheetError("Couldn’t read that Excel file. Is it a valid .xlsx?");
  const entries = buf.readUInt16LE(eocd + 10), cdSize = buf.readUInt32LE(eocd + 12), cdOffset = buf.readUInt32LE(eocd + 16);
  if (entries > maxEntries) throw new SpreadsheetError("That Excel file has an unusual structure and was rejected.");
  let pos = cdOffset, total = 0;
  for (let i = 0; i < entries; i++) {
    if (pos + 46 > buf.length || buf.readUInt32LE(pos) !== 0x02014b50) throw new SpreadsheetError("Couldn’t read that Excel file. Is it a valid .xlsx?");
    total += buf.readUInt32LE(pos + 24);
    if (total > maxUncompressed) throw new SpreadsheetError("That Excel file expands to an unreasonable size and was rejected. Export it again as CSV.");
    pos += 46 + buf.readUInt16LE(pos + 28) + buf.readUInt16LE(pos + 30) + buf.readUInt16LE(pos + 32);
    if (pos > cdOffset + cdSize + 1) break;
  }
}
