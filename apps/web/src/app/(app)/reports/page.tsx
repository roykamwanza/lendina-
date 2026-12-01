import Link from "next/link";
import { Delta, Empty, Icon, PageHead, RiskPill } from "@/components/ui";
import { api } from "@/lib/api";
import { DaysLate } from "@/components/ui";
import { day, delta, money, monthName, plural } from "@/lib/format";

export const metadata = { title: "Reports" };
const PERIODS: [string, string][] = [["month", "This month"], ["last", "Last month"], ["3m", "Last 3 months"], ["ytd", "This year"], ["lastyear", "Last year"], ["all", "All time"], ["custom", "Custom"]];

export default async function Reports({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const period = PERIODS.some(([k]) => k === sp.period) ? sp.period! : "month";
  const qs = new URLSearchParams({ period, ...(period === "custom" && sp.start ? { start: sp.start } : {}), ...(period === "custom" && sp.end ? { end: sp.end } : {}) }).toString();
  const d = await api<any>(`/reports?${qs}`);
  const cur = d.currency, F = d.flows, P = d.previous;
  const kpi = (k: string, v: number, dd?: any, sub?: string) => <div className="card fc" key={k}><div className="fct"><span>{k}</span></div><b className="fv">{money(v, cur, true)}</b><div className="fcs"><Delta d={dd ?? null} /><span>{sub}</span></div></div>;
  const sum = (k: string) => d.months.reduce((a: number, m: any) => a + m[k], 0);
  return (
    <>
      <PageHead title="Reports" sub={`${d.period.label} · ${day(d.period.start)} to ${day(d.period.end)}`}>
        <a className="btn pri" href={`/api/reports.csv?${qs}`}><Icon name="download" />Download CSV</a>
      </PageHead>
      <div className="card toolbar" style={{ borderRadius: 14, marginBottom: 8 }}>
        <nav className="seg">{PERIODS.map(([k, n]) => <Link key={k} className={period === k ? "on" : ""} href={`/reports?period=${k}`}>{n}</Link>)}</nav>
        {period === "custom" && <form className="acts" action="/reports"><input type="hidden" name="period" value="custom" /><input type="date" name="start" defaultValue={d.period.start} aria-label="From" style={{ width: "auto" }} /><span className="sub">to</span><input type="date" name="end" defaultValue={d.period.end} aria-label="To" style={{ width: "auto" }} /><button className="btn sm">Apply</button></form>}
      </div>
      <div className="shead"><h2>Income</h2></div>
      <div className="fin f4">{kpi("Interest earned", F.interest_earned, P && delta(F.interest_earned, P.interest_earned))}{kpi("Penalties collected", F.penalties_collected, P && delta(F.penalties_collected, P.penalties_collected))}{kpi("Fees charged", F.fees_charged, P && delta(F.fees_charged, P.fees_charged), "deducted at pay-out")}{kpi("Total income", d.total_income, P && delta(d.total_income, P.interest_earned + P.penalties_collected + P.fees_charged), P ? "vs the previous period" : "")}</div>
      <div className="shead"><h2>Cash flow</h2></div>
      <div className="fin f4">{kpi("Cash paid out", F.cash_paid_out, null, `${plural(F.loans_paid_out, "loan")} · ${money(F.paid_out, cur, true)} before fees`)}{kpi("Repayments collected", F.collected, P && delta(F.collected, P.collected), plural(F.payments, "payment"))}{kpi("Principal recovered", F.principal_repaid)}{kpi("Net cash flow", d.net_cash_flow, null, d.net_cash_flow >= 0 ? "more came in than went out" : "more went out than came in")}</div>
      <div className="grid">
        <section className="card c12"><div className="hd"><div><h2>Monthly breakdown</h2><p>{plural(d.months.length, "month")}</p></div></div>
          <div className="tw"><table><thead><tr><th>Month</th><th className="n">Loans</th><th className="n">Paid out</th><th className="n">Collected</th><th className="n">Principal</th><th className="n">Interest</th><th className="n">Penalties</th><th className="n">Fees</th></tr></thead>
            <tbody>{[...d.months].reverse().map((m: any) => <tr key={m.month}><td>{monthName(m.month, true)}</td><td className="n">{m.loans}</td><td className="n">{money(m.paid_out, cur)}</td><td className="n"><b>{money(m.collected, cur)}</b></td><td className="n">{money(m.principal, cur)}</td><td className="n">{money(m.interest, cur)}</td><td className="n">{money(m.penalty, cur)}</td><td className="n">{money(m.fees, cur)}</td></tr>)}
              <tr className="tot"><td><b>Total</b></td><td className="n"><b>{sum("loans")}</b></td>{["paid_out", "collected", "principal", "interest", "penalty", "fees"].map((k) => <td key={k} className="n"><b>{money(sum(k), cur)}</b></td>)}</tr></tbody></table></div></section>
        <section className="card c12"><div className="hd"><div><h2>Loan products</h2><p>Paid out, collected and interest for the period; balances and lateness as of today</p></div></div>
          {d.products.length ? <div className="tw"><table className="stack"><thead><tr><th>Product</th><th className="n">Active</th><th className="n">Paid out</th><th className="n">Collected</th><th className="n">Interest</th><th className="n">Outstanding</th><th className="n">Late</th><th className="n">PAR30</th></tr></thead>
            <tbody>{d.products.map((p: any) => <tr key={p.name}><td data-l="Product"><b>{p.name}</b><div className="sub">{plural(p.loans, "loan")} in total</div></td><td data-l="Active" className="n">{p.active}</td><td data-l="Paid out" className="n">{money(p.paid_out, cur)}</td><td data-l="Collected" className="n">{money(p.collected, cur)}</td><td data-l="Interest" className="n">{money(p.interest, cur)}</td><td data-l="Outstanding" className="n"><b>{money(p.outstanding, cur)}</b></td><td data-l="Late" className="n" style={{ color: p.late ? "var(--red)" : undefined }}>{p.late}</td><td data-l="PAR30" className="n">{p.par30}%</td></tr>)}</tbody></table></div> : <Empty title="No loans yet" />}</section>
        <section className="card c6"><div className="hd"><div><h2>Collections by method</h2><p>{d.period.label}</p></div></div><div className="bd">
          {d.methods.length ? d.methods.map((m: any) => <div className="hrow" key={m.method} style={{ gridTemplateColumns: "minmax(0,1fr) auto auto" }}><span>{m.method}</span><em>{plural(m.payments, "payment")} · {F.collected ? Math.round((m.amount / F.collected) * 100) : 0}%</em><b>{money(m.amount, cur)}</b></div>) : <p className="sub">No payments in this period.</p>}
          <div className="hrow" style={{ gridTemplateColumns: "minmax(0,1fr) auto" }}><span>New applications</span><b>{d.new_applications}</b></div>
          <div className="hrow" style={{ gridTemplateColumns: "minmax(0,1fr) auto" }}><span>Loans fully repaid</span><b>{d.closed}</b></div></div></section>
        <section className="card c6"><div className="hd"><div><h2>Largest balances</h2><p>As of today</p></div></div><div className="bd">
          {d.largest.length ? d.largest.map((l: any) => <Link key={l.id} href={`/loans/${l.id}`} className="hrow" style={{ gridTemplateColumns: "minmax(0,1fr) auto", textDecoration: "none" }}><span><b>{l.borrower.name}</b><span className="sub"> · {l.reference} · {l.status_label}</span></span><b>{money(l.balance, cur)}</b></Link>) : <p className="sub">No active loans.</p>}</div></section>
        <section className="card c12"><div className="hd"><div><h2>Overdue report</h2><p>{plural(d.overdue.length, "late loan")} · {money(d.summary.overdue, cur)} overdue as of today</p></div></div>
          {d.overdue.length ? <div className="tw"><table className="stack"><thead><tr><th>Borrower</th><th>Phone</th><th>Loan</th><th className="n">Days late</th><th className="n">Overdue</th><th className="n">Balance</th><th>Risk</th></tr></thead>
            <tbody>{d.overdue.map((l: any) => <tr key={l.id}><td data-l="Borrower"><Link href={`/loans/${l.id}`}><b>{l.borrower.name}</b></Link></td><td data-l="Phone">{l.borrower.phone}</td><td data-l="Loan">{l.reference}</td><td data-l="Days late" className="n"><DaysLate days={l.days_late} /></td><td data-l="Overdue" className="n" style={{ color: "var(--red)", fontWeight: 600 }}>{money(l.overdue, cur)}</td><td data-l="Balance" className="n">{money(l.balance, cur)}</td><td data-l="Risk"><RiskPill band={l.risk} /></td></tr>)}</tbody></table></div> : <Empty title="No overdue loans" />}</section>
      </div>
    </>
  );
}
