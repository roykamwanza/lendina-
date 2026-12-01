import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

/** The FastAPI address. Only the Next.js server talks to it; browsers never see the token. */
export const API_URL = (process.env.API_URL || "http://localhost:8000").replace(/\/$/, "");
export const TOKEN_COOKIE = "lendina_token";

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function errorMessage(r: Response): Promise<string> {
  try {
    const j = await r.json();
    if (typeof j.detail === "string") return j.detail;
    if (Array.isArray(j.detail) && j.detail[0]?.msg) {
      const d = j.detail[0];
      const field = Array.isArray(d.loc) ? String(d.loc[d.loc.length - 1]).replace(/_/g, " ") : "";
      return field ? `${field}: ${d.msg}` : d.msg;
    }
  } catch {}
  return "Something went wrong. Please try again.";
}

export async function api<T = unknown>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const token = (await cookies()).get(TOKEN_COOKIE)?.value;
  const { json, headers, ...rest } = init;
  const r = await fetch(API_URL + path, {
    ...rest,
    body: json !== undefined ? JSON.stringify(json) : rest.body,
    headers: {
      "content-type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(headers || {}),
    },
    cache: "no-store",
  });
  if (r.status === 401 && token) redirect("/login?expired=1");
  if (!r.ok) throw new ApiError(r.status, await errorMessage(r));
  if (r.status === 204) return null as T;
  return (await r.json()) as T;
}

export type ActionResult = { ok: true; data?: any } | { ok: false; error: string };

/** Run an API call from a server action and turn failures into a message the form can show. */
export async function attempt(fn: () => Promise<unknown>): Promise<ActionResult> {
  try {
    const data = await fn();
    return { ok: true, data };
  } catch (e) {
    if (e instanceof ApiError) return { ok: false, error: e.message };
    // Re-throw Next.js redirects and unexpected errors.
    throw e;
  }
}
