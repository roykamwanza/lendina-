export function money(v: number | null | undefined, currency = "ZMW", short = false): string {
  const n = Number(v || 0);
  const digits = short ? 0 : 2;
  try {
    return new Intl.NumberFormat("en", { style: "currency", currency, currencyDisplay: "code", minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n);
  } catch {
    return `${currency} ${n.toLocaleString("en", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
  }
}

export function compact(v: number): string {
  const a = Math.abs(v);
  if (a >= 1e6) return (v / 1e6).toFixed(a >= 1e7 ? 0 : 1) + "M";
  if (a >= 1e3) return (v / 1e3).toFixed(a >= 1e4 ? 0 : 1) + "k";
  return String(Math.round(v));
}

const parse = (s: string) => {
  const [y, m, d] = s.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d || 1));
};

export function day(s?: string | null, withYear = true): string {
  if (!s) return "—";
  return parse(s).toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(withYear ? { year: "numeric" } : {}), timeZone: "UTC" });
}

export function monthName(s: string, long = false): string {
  return parse(s + (s.length === 7 ? "-01" : "")).toLocaleDateString("en-GB", { month: long ? "long" : "short", ...(long ? { year: "numeric" } : {}), timeZone: "UTC" });
}

export function plural(n: number, word: string, many = word + "s") {
  return `${n} ${n === 1 ? word : many}`;
}

export function delta(cur: number, prev: number | null | undefined, goodUp = true): { text: string; tone: "up" | "dn" | "fl" } | null {
  if (prev == null) return null;
  if (!prev) return cur ? { text: "New", tone: goodUp ? "up" : "dn" } : null;
  const p = ((cur - prev) / Math.abs(prev)) * 100;
  if (Math.abs(p) < 0.5) return { text: "No change", tone: "fl" };
  const good = p > 0 === goodUp;
  const text = Math.abs(p) >= 100 ? `${(Math.round((p / 100) * 10) / 10).toString()}×` : `${Math.round(Math.abs(p))}%`;
  return { text: `${p > 0 ? "▲" : "▼"} ${text}`, tone: good ? "up" : "dn" };
}

export const FREQ: Record<string, string> = { weekly: "Weekly", fortnightly: "Every 2 weeks", monthly: "Monthly" };
export const RATE_PERIOD: Record<string, string> = { month: "per month", year: "per year", term: "flat for the whole loan" };
export const ROLE: Record<string, string> = { admin: "Admin", officer: "Loan officer", cashier: "Cashier" };
