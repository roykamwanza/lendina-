import Link from "next/link";
import { Avatar, DaysLate, Empty, Icon, PageHead } from "@/components/ui";
import { api } from "@/lib/api";
import { day, money } from "@/lib/format";
import { getSession } from "@/lib/session";

export const metadata = { title: "Arrears" };

export default async function Arrears() {
  const [s, d] = await Promise.all([getSession(), api<any>("/arrears")]);
  const cur = s.organization.currency;
  const overdue = d.late.reduce((a: number, l: any) => a + l.overdue, 0);
  return (
    <>
      <PageHead title="Arrears & collections" sub={`Penalty of ${d.penalty_pct}% per instalment paid more than ${d.grace_days} days late`} />
      <div className="stats">
        <div className="card stat"><div><span>Late loans</span><b className={d.late.length ? "bad" : ""}>{d.late.length}</b></div><span className="ichip r"><Icon name="alert" /></span></div>
        <div className="card stat"><div><span>Overdue amount</span><b className={overdue ? "bad" : ""}>{money(overdue, cur, true)}</b></div><span className="ichip r"><Icon name="cash" /></span></div>
        <div className="card stat"><div><span>Longest overdue</span><b>{d.late[0] ? `${d.late[0].days_late} days` : "—"}</b></div><span className="ichip k"><Icon name="arrears" /></span></div>
        <div className="card stat"><div><span>Early warnings</span><b>{d.warnings.length}</b></div><span className="ichip s"><Icon name="spark" /></span></div>
      </div>
      <section className="card" style={{ marginBottom: 18 }}>
        <div className="hd"><div><h2>Early warnings</h2><p>Not late yet, but likely to miss their next payment. Follow up before the due date.</p></div></div>
        {d.warnings.length ? <div className="tw"><table className="stack"><thead><tr><th>Borrower</th><th>Next due</th><th className="n">Amount</th><th>Why</th></tr></thead>
          <tbody>{d.warnings.map((w: any) => <tr key={w.loan_id} className="click"><td data-l="Borrower"><Link className="rowlink" href={`/loans/${w.loan_id}`}><span className="who"><Avatar name={w.borrower} /><span><b>{w.borrower}</b><small>{w.phone} · {w.reference}</small></span></span></Link></td><td data-l="Next due">{w.days === 0 ? <span className="pill appr">Today</span> : w.days === 1 ? "Tomorrow" : `In ${w.days} days`}</td><td data-l="Amount" className="n"><b>{money(w.amount, cur)}</b></td><td data-l="Why">{w.reasons.join(" · ")}</td></tr>)}</tbody></table></div>
          : <Empty title="No early warnings">No upcoming payments look at risk right now.</Empty>}
      </section>
      <section className="card" style={{ marginBottom: 18 }}>
        <div className="hd"><div><h2>Late loans</h2><p>Sorted by days late</p></div></div>
        {d.late.length ? <div className="tw"><table className="stack"><thead><tr><th>Borrower</th><th className="n">Days late</th><th className="n">Overdue</th><th className="n">Balance</th><th>Last reminder</th></tr></thead>
          <tbody>{d.late.map((l: any) => <tr key={l.id} className="click"><td data-l="Borrower"><Link className="rowlink" href={`/loans/${l.id}`}><span className="who"><Avatar name={l.borrower.name} /><span><b>{l.borrower.name}</b><small>{l.borrower.phone} · {l.reference}</small></span></span></Link></td><td data-l="Days late" className="n"><DaysLate days={l.days_late} /></td><td data-l="Overdue" className="n" style={{ color: "var(--red)", fontWeight: 600 }}>{money(l.overdue, cur)}</td><td data-l="Balance" className="n">{money(l.balance, cur)}</td><td data-l="Last reminder">{l.last_reminder ? day(l.last_reminder) : "Never"}</td></tr>)}</tbody></table></div>
          : <Empty title="No overdue instalments">Every active loan is up to date.</Empty>}
      </section>
      <section className="card">
        <div className="hd"><div><h2>Coming due in 7 days</h2><p>Remind borrowers before the due date</p></div></div>
        {d.upcoming.length ? <div className="tw"><table className="stack"><thead><tr><th>Borrower</th><th>Due</th><th className="n">Amount</th><th>Last reminder</th></tr></thead>
          <tbody>{d.upcoming.map((l: any) => <tr key={l.id + l.due} className="click"><td data-l="Borrower"><Link className="rowlink" href={`/loans/${l.id}`}><span className="who"><Avatar name={l.borrower.name} /><span><b>{l.borrower.name}</b><small>{l.borrower.phone}</small></span></span></Link></td><td data-l="Due">{day(l.due)}</td><td data-l="Amount" className="n"><b>{money(l.amount, cur)}</b></td><td data-l="Last reminder">{l.last_reminder ? day(l.last_reminder) : "Never"}</td></tr>)}</tbody></table></div>
          : <Empty title="Nothing due this week" />}
      </section>
    </>
  );
}
