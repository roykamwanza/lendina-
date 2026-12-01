"use client";
import Link from "next/link";
import { useState } from "react";
import { money } from "@/lib/format";
import { Avatar, DaysLate, Empty, RiskPill } from "./ui";

type Item = { loan_id: string; borrower: string; line: string; amount: number; amount_note: string; action?: string | null; tag?: any };
const TABS: [string, string, string][] = [["overdue", "Overdue", "/arrears"], ["approvals", "Approvals", "/loans?status=pending"], ["upcoming", "Upcoming", "/arrears"], ["followup", "Follow-up", "/arrears"]];

export function Attention({ data, currency }: { data: Record<string, Item[]>; currency: string }) {
  const first = TABS.find(([k]) => data[k]?.length)?.[0] || "overdue";
  const [tab, setTab] = useState(first);
  const list = data[tab] || [];
  const more = TABS.find(([k]) => k === tab)![2];
  return (
    <section className="card c7">
      <div className="hd"><div><h2>Needs your attention</h2><p>Select a row to open the loan</p></div></div>
      <div className="atabs" role="tablist">
        {TABS.map(([k, n]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>
            {n}<em className={data[k]?.length && (k === "overdue" || k === "followup") ? "hot" : ""}>{data[k]?.length || 0}</em>
          </button>
        ))}
      </div>
      <div className="alist">
        {list.length ? list.slice(0, 6).map((x) => (
          <Link key={x.loan_id + x.line} className="arow" href={`/loans/${x.loan_id}`}>
            <Avatar name={x.borrower} />
            <div style={{ minWidth: 0 }}><b>{x.borrower}</b><small>{x.line}</small></div>
            <div>{x.tag?.days_late ? <DaysLate days={x.tag.days_late} /> : x.tag?.risk ? <RiskPill band={x.tag.risk} /> : x.tag?.warning ? <span className="pill appr">May miss</span> : null}</div>
            <div className="aamt"><b>{money(x.amount, currency)}</b><small className="sub" style={{ display: "block" }}>{x.amount_note}</small></div>
          </Link>
        )) : <Empty title="Nothing here">All clear for now.</Empty>}
      </div>
      {list.length > 6 && <Link className="btn sm" style={{ margin: "0 18px 16px" }} href={more}>View all {list.length}</Link>}
    </section>
  );
}
