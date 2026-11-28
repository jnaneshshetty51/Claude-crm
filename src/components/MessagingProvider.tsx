"use client";
import { createContext, useContext } from "react";

export type Template = { id: string; channel: "EMAIL" | "WHATSAPP"; name: string; subject: string | null; body: string };
export type Messaging = { templates: Template[]; me: { name: string; email: string; phone: string | null }; orgName: string; waStatus: string };
const Ctx = createContext<Messaging>({ templates: [], me: { name: "", email: "", phone: null }, orgName: "", waStatus: "DISCONNECTED" });

export const MessagingProvider = ({ value, children }: { value: Messaging; children: React.ReactNode }) => <Ctx.Provider value={value}>{children}</Ctx.Provider>;
export const useMessaging = () => useContext(Ctx);
