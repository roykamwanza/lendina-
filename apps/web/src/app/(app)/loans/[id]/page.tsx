import Link from "next/link";
import { LoanActions, ReversePayment } from "@/components/LoanActions";
import { Avatar, Empty, RiskPill, StatusPill } from "@/components/ui";
import { api } from "@/lib/api";
import { FREQ, RATE_PERIOD, day, money } from "@/lib/format";
import { can, getSession } from "@/lib/session";

export const metadata = { title: "Loan" };
const ST: Record<string, [string, string]> = { paid: ["paid", "Paid"], part_paid: ["appr", "Part paid"], late: ["late", "Late"], due_today: ["appr", "Due today"], upcoming: ["done", "Upcoming"] };

export default async function LoanPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [s, l] = await Promise.all([getSession(), api<any>(`/loans/${id}`)]);
  const cur = s.organization.currency;
  const live = ["active", "closed", "written_off"].includes(l.status);
  const owed = l.total + l.penalty, pct = live && owed ? Math.min(100, (l.paid / owed) * 100) : 0;
  const perms = { approve: s.role === "admin", disburse: can(s, "loan.disburse"), pay: can(s, "payment.record"), remind: can(s, "reminder.send"), admin: s.role === "admin" };
  return (
    <>
      <div className="ph">
        <div>
          <p className="sub" style={{ marginBottom: 6 }}><Link href="/loans">Loans</Link> / {l.reference}</p>
          <Link href={`/borrowers/${l.borrower.id}`} className="who" style={{ textDecoration: "none" }}><Avatar name={l.borrower.name} large /><span><h1 style={{ fontSize: 28, padding: 0 }}>{l.borrower.name}</h1><small>{l.borrower.phone || "No phone"} · {l.product_name}</small></span></Link>
        </div>
        <StatusPill status={l.status} label={l.status_label} />
      </div>

      <div className="bal">
        {live ? (
          <>
            <div className="top"><div><span>Balance</span><div className="v">{money(l.balance, cur)}</div></div><div style={{ textAlign: "right" }}><span>Next instalment</span><b style={{ fontSize: 17 }}>{l.next_due ? `${money(l.next_amount, cur)} · ${day(l.next_due, false)}` : "—"}</b></div></div>
            <div className="prog"><i style={{ width: `${pct}%` }} /></div>
            <div className="meta"><span>{money(l.paid, cur)} paid of {money(owed, cur)}</span><span>{Math.round(pct)}%</span></div>
            <dl className="kv"><div><dt>Amount lent</dt><dd>{money(l.principal, cur)}</dd></div><div><dt>Interest</dt><dd>{money(l.interest, cur)}</dd></div><div><dt>Penalties</dt><dd className={l.penalty ? "bad" : ""}>{money(l.penalty, cur)}</dd></div><div><dt>Overdue</dt><dd className={l.overdue ? "bad" : ""}>{money(l.overdue, cur)}{l.days_late ? ` · ${l.days_late}d` : ""}</dd></div></dl>
          </>
        ) : (
          <>
            <div className="top"><div><span>{l.status === "approved" ? "To pay out" : "Requested"}</span><div className="v">{money(l.principal, cur)}</div></div><div style={{ textAlign: "right" }}><span>Each instalment</span><b style={{ fontSize: 17 }}>{money(l.schedule[0]?.total, cur)}</b></div></div>
            <dl className="kv"><div><dt>Total repayable</dt><dd>{money(l.total, cur)}</dd></div><div><dt>Interest</dt><dd>{money(l.interest, cur)}</dd></div><div><dt>Upfront fee</dt><dd>{money(l.fee, cur)}</dd></div><div><dt>Borrower receives</dt><dd>{money(l.principal - l.fee, cur)}</dd></div></dl>
          </>
        )}
      </div>

      <LoanActions loan={l} perms={perms} currency={cur} />
      <p className="sub" style={{ marginTop: 10 }}>{l.rate}% {RATE_PERIOD[l.rate_period]}, {l.method === "reducing" ? "reducing balance" : "flat"} · {l.term} {FREQ[l.frequency].toLowerCase()} instalments{l.fee_pct ? ` · ${l.fee_pct}% fee` : ""}{l.purpose ? ` · ${l.purpose}` : ""}</p>

      <div className="grid">
        {["pending", "approved"].includes(l.status) && (
          <section className="card c12"><div className="hd"><div><h2>Repayment risk</h2><p>From this borrower's record with you. You make the lending decision.</p></div><RiskPill band={l.risk.band} /></div>
            <div className="bd"><ul className="factors">{l.risk.factors.map((f: any) => <li key={f.text} className={f.weight > 0 ? "up" : f.weight < 0 ? "down" : ""}>{f.text}</li>)}</ul></div></section>
        )}
        <section className="card c12">
          <div className="hd"><div><h2>{live ? "Repayment schedule" : "Planned schedule"}</h2>{!live && <p>Dates move to the pay-out date</p>}</div></div>
          <div className="tw"><table className="stack"><thead><tr><th>#</th><th>Due</th><th className="n">Principal</th><th className="n">Interest</th><th className="n">Instalment</th>{live && <><th className="n">Paid</th><th className="n">Penalty</th><th>Status</th></>}</tr></thead>
            <tbody>{l.schedule.map((r: any) => (
              <tr key={r.number}><td data-l="#">{r.number}</td><td data-l="Due">{day(r.due)}</td><td data-l="Principal" className="n">{money(r.principal, cur)}</td><td data-l="Interest" className="n">{money(r.interest, cur)}</td><td data-l="Instalment" className="n"><b>{money(r.total, cur)}</b></td>
                {live && <><td data-l="Paid" className="n">{money(r.paid, cur)}</td><td data-l="Penalty" className="n">{r.penalty ? <span style={{ color: "var(--red)" }}>{money(r.penalty, cur)}</span> : <span className="sub">—</span>}</td><td data-l="Status"><span className={`pill ${ST[r.status][0]}`}>{ST[r.status][1]}{r.status === "paid" && r.paid_on ? ` ${day(r.paid_on, false)}` : ""}</span></td></>}
              </tr>))}</tbody></table></div>
        </section>
        {live && (
          <section className="card c8"><div className="hd"><div><h2>Payments received</h2><p>{l.payments.length} payment{l.payments.length === 1 ? "" : "s"} · {money(l.paid, cur)}</p></div></div>
            {l.payments.length ? <div className="tw"><table className="stack"><thead><tr><th>Date</th><th className="n">Amount</th><th className="n">Interest</th><th>Method</th><th>Recorded by</th><th></th></tr></thead>
              <tbody>{l.payments.map((p: any) => <tr key={p.id}><td data-l="Date">{day(p.paid_on)}</td><td data-l="Amount" className="n"><b>{money(p.amount, cur)}</b></td><td data-l="Interest" className="n">{money(p.interest, cur)}</td><td data-l="Method">{p.method}{p.reference ? <div className="sub">{p.reference}</div> : null}</td><td data-l="By">{p.recorded_by || "—"}</td><td className="n">{perms.admin && <ReversePayment loanId={l.id} payment={p} currency={cur} />}</td></tr>)}</tbody></table></div>
              : <Empty title="No payments yet" />}
          </section>
        )}
        <section className={`card ${live ? "c4" : "c12"}`}><div className="hd"><h2>Activity</h2></div><div className="bd"><div className="tl">{[...l.history].sort((a: any, b: any) => (a.on < b.on ? -1 : 1)).map((h: any, i: number) => <div key={i}><span>{h.event}</span><small className="sub">{day(h.on)}{h.by ? ` · ${h.by}` : ""}</small></div>)}</div></div></section>
      </div>
    </>
  );
}
