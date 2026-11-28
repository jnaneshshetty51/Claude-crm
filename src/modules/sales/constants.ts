export const STAGES = [
  { key: "NEW", label: "New", color: "#8e8e93", open: true },
  { key: "CONTACTED", label: "Contacted", color: "#5ac8fa", open: true },
  { key: "QUALIFIED", label: "Qualified", color: "#007aff", open: true },
  { key: "PROPOSAL", label: "Proposal", color: "#af52de", open: true },
  { key: "NEGOTIATION", label: "Negotiation", color: "#ff9f0a", open: true },
  { key: "WON", label: "Won", color: "#30d158", open: false },
  { key: "LOST", label: "Lost", color: "#ff453a", open: false },
] as const;
export type StageKey = (typeof STAGES)[number]["key"];
export const STAGE_KEYS = STAGES.map((s) => s.key) as StageKey[];
export const stageMeta = (k: string) => STAGES.find((s) => s.key === k) ?? STAGES[0];
export const OPEN_STAGES = STAGES.filter((s) => s.open).map((s) => s.key);


export const PRIORITIES = [
  { key: "LOW", label: "Low" },
  { key: "MEDIUM", label: "Medium" },
  { key: "HIGH", label: "High" },
] as const;

export const CALL_OUTCOMES = [
  { key: "CONNECTED", label: "Spoke with lead", connected: true, suggest: "CONTACTED" },
  { key: "INTERESTED", label: "Interested", connected: true, suggest: "QUALIFIED" },
  { key: "CALLBACK", label: "Asked to call back", connected: true, suggest: "CONTACTED" },
  { key: "NOT_INTERESTED", label: "Not interested", connected: true, suggest: "LOST" },
  { key: "NO_ANSWER", label: "No answer", connected: false, suggest: "CONTACTED" },
  { key: "VOICEMAIL", label: "Left voicemail", connected: false, suggest: "CONTACTED" },
  { key: "BUSY", label: "Busy", connected: false, suggest: "CONTACTED" },
  { key: "WRONG_NUMBER", label: "Wrong number", connected: false, suggest: "LOST" },
] as const;
export const outcomeMeta = (k?: string | null) => CALL_OUTCOMES.find((o) => o.key === k);


/** Legacy enum-style source keys (from the first release) → readable labels. New sources are stored as their label. */
const LEGACY_SOURCES: Record<string, string> = {
  WEBSITE: "Website", REFERRAL: "Referral", LINKEDIN: "LinkedIn", ADS: "Paid ads", EVENT: "Event",
  COLD_OUTREACH: "Cold outreach", PARTNER: "Partner", OTHER: "Other",
};
export const sourceLabel = (k: string) => LEGACY_SOURCES[k] ?? k;
