import type { ReactNode } from "react";

const P: Record<string, string> = {
  dashboard: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
  loans: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.6"/><path d="M6 10v4M18 10v4"/>',
  borrowers: '<circle cx="9" cy="8" r="3.6"/><path d="M2.5 20c.6-3.6 3.3-5.6 6.5-5.6s5.9 2 6.5 5.6"/><path d="M16 4.6a3.4 3.4 0 0 1 0 6.6M18.4 14.8c1.8.8 2.9 2.6 3.1 5.2"/>',
  arrears: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  reports: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  settings: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  cash: '<path d="M3 12h4l3 6 4-12 3 6h4"/>',
  alert: '<path d="M12 3l10 18H2z"/><path d="M12 10v4M12 17.5v.5"/>',
  send: '<path d="M21 3L10 14M21 3l-7 18-4-7-7-4z"/>',
  doc: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>',
  spark: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>',
  download: '<path d="M12 4v11M7 10l5 5 5-5M4 20h16"/>',
  logout: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l5-5-5-5M15 12H4"/>',
  logo: '<path d="M4 19V9M10 19V5M16 19v-7M22 19H2"/><path d="M4 9l6-4 6 7 5-5"/>',
};

export function Icon({ name, className = "" }: { name: string; className?: string }) {
  return <svg className={`i ${className}`} viewBox="0 0 24 24" aria-hidden="true" dangerouslySetInnerHTML={{ __html: P[name] || "" }} />;
}

const AVC = ["#2F5BEA", "#7C3AED", "#0D9488", "#D97706", "#DB2777", "#0284C7", "#4F46E5", "#059669"];

export function Avatar({ name, large = false }: { name: string; large?: boolean }) {
  const parts = (name || "?").trim().split(/\s+/);
  const ini = ((parts[0]?.[0] || "?") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
  let h = 0;
  for (const ch of name || "") h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return <span className={`av${large ? " lg" : ""}`} style={{ background: AVC[h % AVC.length] }} aria-hidden="true">{ini}</span>;
}

export function StatusPill({ status, label }: { status: string; label: string }) {
  const cls = status === "active" ? (/late/.test(label) ? "late" : label === "Fully paid" ? "done" : "ok")
    : status === "pending" ? "pend" : status === "approved" ? "appr" : status === "written_off" ? "off" : "done";
  return <span className={`pill ${cls}`}>{label}</span>;
}

export function RiskPill({ band }: { band: string }) {
  return <span className={`pill ${band}`}>{band === "New" ? "New borrower" : `${band} risk`}</span>;
}

export function DaysLate({ days }: { days: number }) {
  return <span className={`dpd ${days > 60 ? "d3" : days > 30 ? "d2" : "d1"}`}>{days}</span>;
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="empty"><b>{title}</b>{children}</div>;
}

export function PageHead({ title, sub, children }: { title: string; sub?: ReactNode; children?: ReactNode }) {
  return (
    <div className="ph">
      <div><h1>{title}</h1>{sub && <p>{sub}</p>}</div>
      {children && <div className="acts">{children}</div>}
    </div>
  );
}

export function Delta({ d }: { d: { text: string; tone: string } | null }) {
  return d ? <span className={`dl ${d.tone}`}>{d.text}</span> : null;
}
