import { CALL_OUTCOMES, PIPELINE, STAGES, STAGE_KEYS, type StageKey, type StageNeed } from "./constants";

const rank = (s: string) => PIPELINE.indexOf(s as StageKey);

/** Stage the UI should pre-select after a call with this outcome. Never moves a lead backwards. */
export function suggestStage(current: string, outcome: string): string {
  const o = CALL_OUTCOMES.find((x) => x.key === outcome);
  if (!o) return current;
  if (current === "WON" || current === "LOST") return current;
  if (o.suggest === "LOST") return current; // losing a lead is always an explicit choice
  return rank(o.suggest) > rank(current) ? o.suggest : current;
}

/** The furthest point a lead has reached on its way to paying. Lost leads keep the progress they made. */
export function furthest(prev: string, next: string): StageKey {
  const p = rank(prev), n = rank(next);
  return (PIPELINE[Math.max(p, n, 0)] ?? "NEW") as StageKey;
}

export const needsOf = (stage: string): StageNeed[] => [...(STAGES.find((s) => s.key === stage)?.needs ?? [])];
export const isClosed = (stage: string) => stage === "WON" || stage === "LOST";
export const isStage = (s: string): s is StageKey => (STAGE_KEYS as string[]).includes(s);

export type StageDetails = { lostReason?: string; meetingAt?: Date | null; onboardingAt?: Date | null; payment?: { amount: number } | null };

/** What is still missing before a lead may enter `stage`. Empty = fine. */
export function missingForStage(stage: string, d: StageDetails): StageNeed[] {
  return needsOf(stage).filter((n) => {
    if (n === "lostReason") return !d.lostReason?.trim();
    if (n === "meetingAt") return !d.meetingAt;
    if (n === "onboardingAt") return !d.onboardingAt;
    if (n === "payment") return !d.payment || !(d.payment.amount > 0);
    return false;
  });
}

/** Fill {{merge}} fields in a template. Unknown fields are left blank rather than printed raw. */
export function fillTemplate(tpl: string, vars: Record<string, string | undefined>): string {
  return tpl.replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (_, k: string) => vars[k.toLowerCase()] ?? "");
}

export const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? "";

/** Whole days a lead has sat in its current stage. */
export const daysInStage = (since: Date | string, now = new Date()) => Math.floor((now.getTime() - new Date(since).getTime()) / 86_400_000);

/**
 * Deal `count` new leads to people so everyone ends up with the same amount waiting:
 * each lead goes to whoever currently has the fewest. Ties go to the earlier person in the list.
 */
export function balancedDeal(count: number, people: { id: string; load: number }[]): string[] {
  if (!people.length) return [];
  const load = new Map(people.map((p) => [p.id, p.load]));
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    let best = people[0].id;
    for (const p of people) if ((load.get(p.id) ?? 0) < (load.get(best) ?? 0)) best = p.id;
    out.push(best);
    load.set(best, (load.get(best) ?? 0) + 1);
  }
  return out;
}
