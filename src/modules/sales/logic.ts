import { CALL_OUTCOMES, STAGE_KEYS } from "./constants";

/** Stage the UI should pre-select after a call with this outcome. Never moves a lead backwards. */
export function suggestStage(current: string, outcome: string): string {
  const o = CALL_OUTCOMES.find((x) => x.key === outcome);
  if (!o) return current;
  const ci = STAGE_KEYS.indexOf(current as never);
  const si = STAGE_KEYS.indexOf(o.suggest as never);
  if (current === "WON" || current === "LOST") return current;
  if (o.suggest === "LOST") return current; // losing a lead is always an explicit choice
  return si > ci ? o.suggest : current;
}

/** Fill {{merge}} fields in a template. Unknown fields are left blank rather than printed raw. */
export function fillTemplate(tpl: string, vars: Record<string, string | undefined>): string {
  return tpl.replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (_, k: string) => vars[k.toLowerCase()] ?? "");
}

export const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? "";
