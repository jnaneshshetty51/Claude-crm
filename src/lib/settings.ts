import "server-only";
import { cache } from "react";
import { db } from "./db";

export type OrgSettings = {
  sources: string[];
  lostReasons: string[];
  defaultCountryCode: string; // digits, e.g. "91"
  noAnswerRetryHours: number; // call queue: when a no-answer lead becomes callable again
  maxCallAttempts: number; // call queue: stop resurfacing after this many attempts
  orgName: string;
};

export const DEFAULT_SETTINGS: OrgSettings = {
  sources: ["Website", "Referral", "LinkedIn", "Paid ads", "Event", "Cold outreach", "Partner", "Other"],
  lostReasons: ["Price", "Chose a competitor", "No budget", "No response", "Bad timing", "Not a fit", "Wrong contact", "Other"],
  defaultCountryCode: "91", // India
  noAnswerRetryHours: 4,
  maxCallAttempts: 6,
  orgName: "Atlas CRM",
};

export const getSettings = cache(async (): Promise<OrgSettings> => {
  const row = await db.setting.findUnique({ where: { key: "org" } });
  const v = (row?.value ?? {}) as Partial<OrgSettings>;
  return {
    ...DEFAULT_SETTINGS,
    ...v,
    sources: v.sources?.length ? v.sources : DEFAULT_SETTINGS.sources,
    lostReasons: v.lostReasons?.length ? v.lostReasons : DEFAULT_SETTINGS.lostReasons,
  };
});
