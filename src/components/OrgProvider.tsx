"use client";
import { createContext, useContext } from "react";

export type OrgClient = { sources: string[]; lostReasons: string[]; defaultCountryCode: string; hasSmtp: boolean; noAnswerRetryHours: number; maxCallAttempts: number };
const Ctx = createContext<OrgClient>({ sources: [], lostReasons: [], defaultCountryCode: "", hasSmtp: false, noAnswerRetryHours: 4, maxCallAttempts: 6 });

export const OrgProvider = ({ value, children }: { value: OrgClient; children: React.ReactNode }) => <Ctx.Provider value={value}>{children}</Ctx.Provider>;
export const useOrg = () => useContext(Ctx);
