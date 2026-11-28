/** Progress against a monthly target, and whether that's on pace for how far through the month we are. */
export function pace(actual: number, target: number, elapsedDays: number, monthDays: number) {
  if (!target) return { pct: 0, expected: 0, state: "none" as const };
  const expected = Math.round((target * Math.min(elapsedDays, monthDays)) / monthDays);
  const pct = Math.min(999, Math.round((actual / target) * 100));
  const state = actual >= target ? ("done" as const) : actual >= expected * 0.95 ? ("on" as const) : actual >= expected * 0.7 ? ("slightly" as const) : ("behind" as const);
  return { pct, expected, state };
}

export const paceLabel = { none: "No target", done: "Target met", on: "On pace", slightly: "Slightly behind", behind: "Behind pace" } as const;

/** Bucket ages (in days) for "how long has this been waiting". */
export function ageBuckets(ages: number[]) {
  const b = { under1: 0, d1to3: 0, d3to7: 0, over7: 0 };
  for (const a of ages) { if (a < 1) b.under1++; else if (a < 3) b.d1to3++; else if (a < 7) b.d3to7++; else b.over7++; }
  return b;
}
