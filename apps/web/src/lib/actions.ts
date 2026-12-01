"use server";
/** Server actions: every change goes through here, then through the API's permission checks. */
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { API_URL, TOKEN_COOKIE, api, attempt, type ActionResult } from "./api";

async function setToken(token: string) {
  (await cookies()).set(TOKEN_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 12,
  });
}

async function authCall(path: string, body: unknown): Promise<ActionResult> {
  const r = await fetch(API_URL + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), cache: "no-store" });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = typeof j.detail === "string" ? j.detail : Array.isArray(j.detail) ? `${String(j.detail[0]?.loc?.at(-1) ?? "").replace(/_/g, " ")}: ${j.detail[0]?.msg}` : "Something went wrong.";
    return { ok: false, error: msg };
  }
  await setToken(j.token);
  return { ok: true };
}

export async function login(_: unknown, form: FormData): Promise<ActionResult> {
  const res = await authCall("/auth/login", { email: form.get("email"), password: form.get("password") });
  if (!res.ok) return res;
  const next = String(form.get("next") || "/dashboard");
  redirect(next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard");
}

export async function signup(_: unknown, form: FormData): Promise<ActionResult> {
  const res = await authCall("/auth/signup", {
    organization_name: form.get("organization_name"), name: form.get("name"), email: form.get("email"),
    password: form.get("password"), currency: String(form.get("currency") || "ZMW").toUpperCase(), country_code: form.get("country_code") || "260",
  });
  if (!res.ok) return res;
  redirect("/settings?welcome=1");
}

export async function logout() {
  (await cookies()).delete(TOKEN_COOKIE);
  redirect("/login");
}

const done = (paths: string[]) => paths.forEach((p) => revalidatePath(p));

export async function changePassword(body: { current_password: string; new_password: string }) {
  return attempt(() => api("/auth/password", { method: "POST", json: body }));
}

export async function saveSettings(body: Record<string, unknown>) {
  const r = await attempt(() => api("/settings", { method: "PUT", json: body }));
  if (r.ok) done(["/", "/settings"]);
  return r;
}

export async function saveProduct(id: string | null, body: Record<string, unknown>) {
  const r = await attempt(() => api(id ? `/products/${id}` : "/products", { method: id ? "PUT" : "POST", json: body }));
  if (r.ok) done(["/settings"]);
  return r;
}

export async function addStaff(body: Record<string, unknown>) {
  const r = await attempt(() => api("/staff", { method: "POST", json: body }));
  if (r.ok) done(["/settings"]);
  return r;
}

export async function setStaffRole(id: string, role: string) {
  const r = await attempt(() => api(`/staff/${id}`, { method: "PATCH", json: { role } }));
  if (r.ok) done(["/settings"]);
  return r;
}

export async function removeStaff(id: string) {
  const r = await attempt(() => api(`/staff/${id}`, { method: "DELETE" }));
  if (r.ok) done(["/settings"]);
  return r;
}

export async function saveBorrower(id: string | null, body: Record<string, unknown>) {
  const r = await attempt(() => api<{ id: string }>(id ? `/borrowers/${id}` : "/borrowers", { method: id ? "PUT" : "POST", json: body }));
  if (r.ok) done(["/borrowers", id ? `/borrowers/${id}` : "/borrowers"]);
  return r;
}

export async function deleteBorrower(id: string) {
  const r = await attempt(() => api(`/borrowers/${id}`, { method: "DELETE" }));
  if (r.ok) redirect("/borrowers");
  return r;
}

export async function quote(body: { product_id: string; principal: number; term: number }) {
  return attempt(() => api("/calc/quote", { method: "POST", json: body }));
}

export async function applyLoan(body: Record<string, unknown>) {
  const r = await attempt(() => api<{ id: string }>("/loans", { method: "POST", json: body }));
  if (r.ok) done(["/loans", "/dashboard"]);
  return r;
}

export async function loanAction(id: string, action: "approve" | "reject" | "write-off" | "close") {
  const r = await attempt(() => api(`/loans/${id}/${action}`, { method: "POST" }));
  if (r.ok) done([`/loans/${id}`, "/loans", "/dashboard", "/arrears"]);
  return r;
}

export async function disburse(id: string, body: Record<string, unknown>) {
  const r = await attempt(() => api(`/loans/${id}/disburse`, { method: "POST", json: body }));
  if (r.ok) done([`/loans/${id}`, "/loans", "/dashboard"]);
  return r;
}

export async function recordPayment(id: string, body: Record<string, unknown>) {
  const r = await attempt(() => api(`/loans/${id}/payments`, { method: "POST", json: body }));
  if (r.ok) done([`/loans/${id}`, "/loans", "/dashboard", "/arrears", "/reports"]);
  return r;
}

export async function reversePayment(loanId: string, paymentId: string) {
  const r = await attempt(() => api(`/payments/${paymentId}/reverse`, { method: "POST" }));
  if (r.ok) done([`/loans/${loanId}`, "/loans", "/dashboard", "/arrears", "/reports"]);
  return r;
}

export async function deleteLoan(id: string) {
  const r = await attempt(() => api(`/loans/${id}`, { method: "DELETE" }));
  if (r.ok) redirect("/loans");
  return r;
}

export async function reminderText(id: string) {
  return attempt(() => api(`/loans/${id}/reminder`));
}

export async function logReminder(id: string, channel: string, body: string) {
  const r = await attempt(() => api(`/loans/${id}/reminders`, { method: "POST", json: { channel, body } }));
  if (r.ok) done([`/loans/${id}`, "/arrears", "/dashboard"]);
  return r;
}
