import Link from "next/link";
import { Attention } from "@/components/Attention";
import { PerformanceChart } from "@/components/PerformanceChart";
import { Delta, Icon, PageHead } from "@/components/ui";
import { api } from "@/lib/api";
import { compact, day, delta, money, monthName, plural } from "@/lib/format";
import { can, getSession } from "@/lib/session";

export const metadata = { title: "Dashboard" };

const PERIODS: [string, string][] = [["month", "This month"], ["last", "Last month"], ["3m", "Last 3 months"], ["ytd", "This year"], ["all", "All time"]];
const VIEWS: [string, string][] = [["paid_out", "Disbursements"], ["collected", "Repayments"], ["interest", "Interest income"]];
const RANGES: [string, string][] = [["3", "3M"], ["6", "6M"], ["12", "12M"], ["ytd", "YTD"]];
const BUCKET_COLOR = ["#14263D", "#f0b4b4", "#e07a7a", "#c62f2f", "#7d1b1b"];

export default async function Dashboard({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const period = PERIODS.some(([k]) => k === sp.period) ? sp.period! : "month";
  const range = RANGES.some(([k]) => k === sp.range) ? sp.range! : "6";
  const view = (VIEWS.some(([k]) => k === sp.view) ? sp.view : "collected") as "paid_out" | "collected" | "interest";
  const [s, d] = await Promise.all([getSession(), api<any>(`/dashboard?period=${period}&chart=${range}`)]);
  const cur = d.currency, F = d.flows, Pv = d.previous, S = d.summary, Br = d.briefing;
  const href = (o: Record<string, string>) => "/dashboard?" + new URLSearchParams({ period, range, view, ...o }).toString();

  const hr = new Date().getHours();
  const greet = hr < 12 ? "Good morning" : hr < 17 ? "Good afternoon" : "Good evening";
  const cards = [
    { k: "Disbursed", v: F.paid_out, sub: `${plural(F.loans_paid_out, "loan")} paid out`, d: delta(F.paid_out, Pv?.paid_out), ic: "cash", c: "k" },
    { k: "Collected", v: F.collected, sub: plural(F.payments, "payment"), d: delta(F.collected, Pv?.collected), ic: "check", c: "t" },
    { k: "Interest earned", v: F.interest_earned, sub: `+ ${money(F.penalties_collected, cur, true)} penalties · ${money(F.fees_charged, cur, true)} fees`, d: delta(F.interest_earned, Pv?.interest_earned), ic: "spark", c: "t" },
    { k: "Principal outstanding", v: S.principal_outstanding, sub: plural(S.active_loans, "active loan"), now: true, ic: "loans", c: "k" },
    { k: "Overdue", v: S.overdue, sub: `${S.late_loans} late · PAR30 ${S.par30}%`, now: true, ic: "alert", c: "r", bad: S.overdue > 0 },
    { k: "Available to lend", v: S.available_to_lend, sub: S.lending_capital ? `Capital ${money(S.lending_capital, cur, true)} − paid out + collected` : "", now: true, ic: "cash", c: "s", unset: S.available_to_lend == null },
  ];

  const rows = d.chart.months as any[], prev = d.chart.previous as any[];
  const tot = rows.reduce((a, r) => a + r[view], 0), ptot = prev.reduce((a, r) => a + r[view], 0);
  const best = rows.reduce((a: any, r: any) => (r[view] > (a?.[view] ?? -1) ? r : a), null);
  const vname = VIEWS.find(([k]) => k === view)![1];
  const rlabel = range === "ytd" ? "this year" : `the last ${range} months`;
  const prin = S.principal_outstanding;

  const brief = `${Br.due_today.count ? `${plural(Br.due_today.count, "repayment")} worth ${money(Br.due_today.amount, cur)} due today` : "Nothing due today"}, ${money(Br.expected_week.amount, cur)} expected this week. ${Br.overdue.count ? `${plural(Br.overdue.count, "borrower is", "borrowers are")} late with ${money(Br.overdue.amount, cur)} overdue.` : "Nobody is late."}${Br.warnings ? ` ${plural(Br.warnings, "borrower")} may miss their next payment.` : ""}`;

  return (
    <>
      <PageHead title="Portfolio overview" sub={`${greet}, ${s.user.name.split(" ")[0]} · ${d.organization}`}>
        {can(s, "borrower.write") && <Link className="btn" href="/borrowers/new"><Icon name="borrowers" />Add borrower</Link>}
        {can(s, "loan.apply") && <Link className="btn pri" href="/loans/new"><Icon name="plus" />New loan</Link>}
      </PageHead>

      <section className="card brief">
        <div className="bh">
          <span className="ichip t"><Icon name="spark" /></span>
          <div><h2>Today's briefing<small>{day(d.today)}</small></h2><p>{brief}</p></div>
        </div>
        <div className="chips">
          <Link className="chip" href="/arrears"><span>Due today</span><b>{Br.due_today.count ? `${money(Br.due_today.amount, cur, true)} · ${Br.due_today.count}` : "None"}</b></Link>
          <Link className="chip" href="/arrears"><span>Expected this week</span><b>{money(Br.expected_week.amount, cur, true)} · {Br.expected_week.count}</b></Link>
          <Link className={`chip${Br.overdue.count ? " r" : ""}`} href="/arrears"><span>Overdue</span><b>{Br.overdue.count ? `${money(Br.overdue.amount, cur, true)} · ${Br.overdue.count}` : "None"}</b></Link>
          <Link className="chip" href="/loans?status=pending"><span>Approvals</span><b>{Br.pending} to approve · {Br.approved} to pay out</b></Link>
          <Link className={`chip${Br.warnings ? " s" : ""}`} href="/arrears"><span>May miss payment</span><b>{Br.warnings}</b></Link>
        </div>
      </section>

      <div className="shead">
        <h2>Financial summary</h2>
        <nav className="seg" aria-label="Period">{PERIODS.map(([k, n]) => <Link key={k} className={period === k ? "on" : ""} href={href({ period: k })} scroll={false}>{n}</Link>)}</nav>
      </div>
      <div className="fin">
        {cards.map((x) => (
          <div className="card fc" key={x.k}>
            <div className="fct"><span>{x.k}<em>{x.now ? "Today" : d.period.label}</em></span><span className={`ichip ${x.c}`}><Icon name={x.ic} /></span></div>
            {x.unset ? (
              <><b className="fv muted">Not set</b><div className="fcs">{s.role === "admin" ? <Link className="lnk" href="/settings">Add your lending capital</Link> : "An admin can set the lending capital"}</div></>
            ) : (
              <><b className={`fv${x.bad ? " bad" : ""}`}>{money(x.v, cur, true)}</b><div className="fcs"><Delta d={x.d ?? null} /><span>{x.sub}</span></div></>
            )}
          </div>
        ))}
      </div>

      <section className="hero">
        <div className="phd">
          <nav className="hseg">{VIEWS.map(([k, n]) => <Link key={k} className={view === k ? "on" : ""} href={href({ view: k })} scroll={false}>{n}</Link>)}</nav>
          <nav className="hseg">{RANGES.map(([k, n]) => <Link key={k} className={range === k ? "on" : ""} href={href({ range: k })} scroll={false}>{n}</Link>)}</nav>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <span className="lbl">{vname} in {rlabel}</span>
          <div className="big"><small>{cur}</small>{Math.round(tot).toLocaleString("en")}</div>
          <p className="find"><Delta d={delta(tot, ptot)} /><span>compared with the previous period ({money(ptot, cur, true)})</span></p>
          <div className="mini">
            <div><span>Monthly average</span><b>{money(tot / rows.length, cur, true)}</b></div>
            <div><span>Best month</span><b>{best && best[view] ? `${monthName(best.month, true)} · ${cur} ${compact(best[view])}` : "—"}</b></div>
            <div><span>{view === "paid_out" ? "Loans paid out" : view === "collected" ? "Payments" : "Penalties"}</span><b>{view === "interest" ? money(rows.reduce((a, r) => a + r.penalty, 0), cur, true) : rows.reduce((a, r) => a + (view === "paid_out" ? r.loans : r.payments), 0)}</b></div>
          </div>
        </div>
        <PerformanceChart rows={rows} view={view} currency={cur} />
      </section>

      <div className="grid">
        <Attention data={d.attention} currency={cur} />
        <section className="card c5">
          <div className="hd"><div><h2>Portfolio health</h2><p>Principal still owed, by days late</p></div><Link className="btn sm" href="/reports">Reports</Link></div>
          <div className="bd">
            <div className="health">{prin > 0 && d.buckets.filter((b: any) => b.principal > 0).map((b: any) => <i key={b.name} style={{ width: `${(b.principal / prin) * 100}%`, background: BUCKET_COLOR[d.buckets.indexOf(b)] }} title={b.name} />)}</div>
            {d.buckets.map((b: any, i: number) => (
              <div className="hrow" key={b.name}><span className="dot" style={{ background: BUCKET_COLOR[i] }} /><span>{b.name}</span><em>{plural(b.loans, "loan")} · {prin ? Math.round((b.principal / prin) * 100) : 0}%</em><b>{money(b.principal, cur, true)}</b></div>
            ))}
          </div>
        </section>
      </div>
    </>
  );
}
