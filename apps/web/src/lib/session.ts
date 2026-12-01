import "server-only";
import { cache } from "react";
import { api } from "./api";

export type Session = {
  user: { id: string; name: string; email: string; must_change_password: boolean };
  organization: { id: string; name: string; currency: string };
  role: "admin" | "officer" | "cashier";
};

const PERMS: Record<string, string[]> = {
  officer: ["borrower.write", "loan.apply", "reminder.send"],
  cashier: ["loan.disburse", "payment.record", "reminder.send"],
};

export const getSession = cache(async (): Promise<Session> => api<Session>("/auth/me"));

export function can(s: Session, perm: string): boolean {
  return s.role === "admin" || (PERMS[s.role] || []).includes(perm);
}
