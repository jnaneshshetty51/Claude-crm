"use client";
import { createContext, useContext } from "react";

export type OrgClient = { sources: string[]; lostReasons: string[]; defaultCountryCode: string; hasSmtp: boolean; noAnswerRetryHours: number; maxCallAttempts: number; people: { id: string; name: string; role: string; roleName: string }[]; roleNames: Record<string, string> };
const Ctx = createContext<OrgClient>({ sources: [], lostReasons: [], defaultCountryCode: "", hasSmtp: false, noAnswerRetryHours: 4, maxCallAttempts: 6, people: [], roleNames: {} });

export const OrgProvider = ({ value, children }: { value: OrgClient; children: React.ReactNode }) => <Ctx.Provider value={value}>{children}</Ctx.Provider>;
export const useOrg = () => useContext(Ctx);
