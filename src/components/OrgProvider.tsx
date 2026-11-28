"use client";
import { createContext, useContext } from "react";

export type OrgClient = { sources: string[]; lostReasons: string[]; defaultCountryCode: string; hasSmtp: boolean };
const Ctx = createContext<OrgClient>({ sources: [], lostReasons: [], defaultCountryCode: "", hasSmtp: false });

export const OrgProvider = ({ value, children }: { value: OrgClient; children: React.ReactNode }) => <Ctx.Provider value={value}>{children}</Ctx.Provider>;
export const useOrg = () => useContext(Ctx);
