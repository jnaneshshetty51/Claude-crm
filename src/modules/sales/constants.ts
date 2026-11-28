/**
 * The sales process:
 *   New → Contacted → Qualified → Meeting → Onboarding → Payment → Paid   (or Lost at any point)
 *
 * Calls qualify the lead; a meeting is booked; after the meeting there is an onboarding call; then the
 * customer pays. A lead is only "Paid" (key WON) when a payment is recorded.
 * `needs` = what the rep must provide when moving a lead INTO that stage.
 */
export type StageNeed = "meetingAt" | "onboardingAt" | "payment" | "lostReason";

export const STAGES = [
  { key: "NEW", label: "New", color: "#8e8e93", open: true, hint: "Collected, not called yet", needs: [] as StageNeed[] },
  { key: "CONTACTED", label: "Contacted", color: "#5ac8fa", open: true, hint: "We’ve tried or spoken, not yet assessed", needs: [] as StageNeed[] },
  { key: "QUALIFIED", label: "Qualified", color: "#007aff", open: true, hint: "Genuine interest and a fit", needs: [] as StageNeed[] },
  { key: "MEETING", label: "Meeting", color: "#af52de", open: true, hint: "Meeting booked or held", needs: ["meetingAt"] as StageNeed[] },
  { key: "ONBOARDING", label: "Onboarding", color: "#5e5ce6", open: true, hint: "Onboarding call booked or held", needs: ["onboardingAt"] as StageNeed[] },
  { key: "PAYMENT", label: "Payment", color: "#ff9f0a", open: true, hint: "Onboarded, waiting for payment", needs: [] as StageNeed[] },
  { key: "WON", label: "Paid", color: "#30d158", open: false, hint: "Payment received — customer", needs: ["payment"] as StageNeed[] },
  { key: "LOST", label: "Lost", color: "#ff453a", open: false, hint: "Not going ahead", needs: ["lostReason"] as StageNeed[] },
] as const;
export type StageKey = (typeof STAGES)[number]["key"];
export const STAGE_KEYS = STAGES.map((s) => s.key) as StageKey[];
export const stageMeta = (k: string) => STAGES.find((s) => s.key === k) ?? STAGES[0];
export const OPEN_STAGES = STAGES.filter((s) => s.open).map((s) => s.key);
/** The path a lead travels on its way to paying (Lost sits outside it). */
export const PIPELINE: StageKey[] = ["NEW", "CONTACTED", "QUALIFIED", "MEETING", "ONBOARDING", "PAYMENT", "WON"];
/** Stages whose live data lives on the lead and so can't be set blindly in bulk. */
export const BULK_SAFE_STAGES: StageKey[] = ["NEW", "CONTACTED", "QUALIFIED", "PAYMENT", "LOST"];

export const PRIORITIES = [
  { key: "LOW", label: "Low" },
  { key: "MEDIUM", label: "Medium" },
  { key: "HIGH", label: "High" },
] as const;

export const CALL_OUTCOMES = [
  { key: "CONNECTED", label: "Spoke with lead", connected: true, suggest: "CONTACTED" },
  { key: "INTERESTED", label: "Interested", connected: true, suggest: "QUALIFIED" },
  { key: "MEETING_SET", label: "Meeting booked", connected: true, suggest: "MEETING" },
  { key: "CALLBACK", label: "Asked to call back", connected: true, suggest: "CONTACTED" },
  { key: "NOT_INTERESTED", label: "Not interested", connected: true, suggest: "LOST" },
  { key: "NO_ANSWER", label: "No answer", connected: false, suggest: "CONTACTED" },
  { key: "VOICEMAIL", label: "Left voicemail", connected: false, suggest: "CONTACTED" },
  { key: "BUSY", label: "Busy", connected: false, suggest: "CONTACTED" },
  { key: "WRONG_NUMBER", label: "Wrong number", connected: false, suggest: "LOST" },
] as const;
export const outcomeMeta = (k?: string | null) => CALL_OUTCOMES.find((o) => o.key === k);
/** Outcomes that count as having actually spoken to someone. */
export const CONNECTED_OUTCOMES: string[] = CALL_OUTCOMES.filter((o) => o.connected).map((o) => o.key);

/** Meetings and onboarding calls are "sessions" with the lead. */
export const SESSION_KINDS = [
  { key: "MEETING", label: "Meeting", stage: "MEETING" },
  { key: "ONBOARDING", label: "Onboarding call", stage: "ONBOARDING" },
] as const;
export type SessionKind = (typeof SESSION_KINDS)[number]["key"];

export const SESSION_OUTCOMES: Record<SessionKind, { key: string; label: string; suggest: StageKey | null; reschedule?: boolean }[]> = {
  MEETING: [
    { key: "HELD_PROCEED", label: "Held — wants to go ahead", suggest: "ONBOARDING" },
    { key: "HELD_THINKING", label: "Held — needs time to decide", suggest: null },
    { key: "NO_SHOW", label: "No-show", suggest: null, reschedule: true },
    { key: "RESCHEDULED", label: "Rescheduled", suggest: null, reschedule: true },
    { key: "NOT_INTERESTED", label: "Not interested", suggest: "LOST" },
  ],
  ONBOARDING: [
    { key: "DONE", label: "Done — awaiting payment", suggest: "PAYMENT" },
    { key: "NO_SHOW", label: "No-show", suggest: null, reschedule: true },
    { key: "RESCHEDULED", label: "Rescheduled", suggest: null, reschedule: true },
    { key: "DROPPED", label: "Backed out", suggest: "LOST" },
  ],
};
export const sessionOutcomeLabel = (kind: string, key?: string | null) => SESSION_OUTCOMES[kind as SessionKind]?.find((o) => o.key === key)?.label ?? key ?? "";

export const PAYMENT_MODES = [
  { key: "UPI", label: "UPI" },
  { key: "BANK_TRANSFER", label: "Bank transfer (NEFT/IMPS/RTGS)" },
  { key: "CARD", label: "Card" },
  { key: "CASH", label: "Cash" },
  { key: "CHEQUE", label: "Cheque" },
  { key: "OTHER", label: "Other" },
] as const;
export const paymentModeLabel = (k: string) => PAYMENT_MODES.find((m) => m.key === k)?.label ?? k;

/** Legacy enum-style source keys (from the first release) → readable labels. New sources are stored as their label. */
const LEGACY_SOURCES: Record<string, string> = {
  WEBSITE: "Website", REFERRAL: "Referral", LINKEDIN: "LinkedIn", ADS: "Paid ads", EVENT: "Event",
  COLD_OUTREACH: "Cold outreach", PARTNER: "Partner", OTHER: "Other",
};
export const sourceLabel = (k: string) => LEGACY_SOURCES[k] ?? k;
