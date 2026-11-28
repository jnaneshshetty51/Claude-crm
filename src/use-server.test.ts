import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

/** Next.js only allows async functions (and types) to be exported from a "use server" file — anything else fails at runtime, not at build time. */
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => { const p = path.join(dir, f); return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx)$/.test(f) ? [p] : []; });
}

describe('"use server" files', () => {
  const serverFiles = files(path.resolve(__dirname)).filter((f) => /^\s*["']use server["']/.test(readFileSync(f, "utf8").slice(0, 200)));
  it("finds the server action files", () => expect(serverFiles.length).toBeGreaterThan(5));
  for (const f of serverFiles) {
    it(`${path.relative(__dirname, f)} exports only async functions and types`, () => {
      const bad = readFileSync(f, "utf8").split("\n").filter((l) => /^export\s/.test(l) && !/^export\s+(async\s+function|type|interface)\b/.test(l));
      expect(bad).toEqual([]);
    });
  }
});
