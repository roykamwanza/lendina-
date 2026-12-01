import Link from "next/link";
import { Avatar, Empty, Icon, PageHead, StatusPill } from "@/components/ui";
import { api } from "@/lib/api";
import { FREQ, day, money } from "@/lib/format";
import { can, getSession } from "@/lib/session";

export const metadata = { title: "Loans" };
const TABS: [string, string][] = [["all", "All"], ["pending", "To approve"], ["approved", "To pay out"], ["active", "Active"], ["late", "Late"], ["closed", "Closed"], ["other", "Rejected & written off"]];

export default async function Loans({ searchParams }: { searchParams: Promise<{ status?: string; q?: string }> }) {
  const sp = await searchParams;
  const status = TABS.some(([k]) => k === sp.status) ? sp.status! : "all";
  const q = sp.q || "";
  const [s, d] = await Promise.all([getSession(), api<any>(`/loans?status=${status}${q ? `&q=${encodeURIComponent(q)}` : ""}`)]);
  const cur = s.organization.currency;
  return (
    <>
      <PageHead title="Loans" sub={`${d.counts.all} loans on the books`}>
        {can(s, "loan.apply") && <Link className="btn pri" href="/loans/new"><Icon name="plus" />New loan application</Link>}
      </PageHead>
      <section className="card">
        <div className="toolbar">
          <nav className="seg">{TABS.map(([k, n]) => <Link key={k} className={status === k ? "on" : ""} href={`/loans?status=${k}${q ? `&q=${encodeURIComponent(q)}` : ""}`}>{n} <em>{d.counts[k]}</em></Link>)}</nav>
          <form className="search" action="/loans"><input type="hidden" name="status" value={status} /><input name="q" type="search" defaultValue={q} placeholder="Search borrower, phone or loan no." aria-label="Search loans" /></form>
        </div>
        {d.loans.length ? (
          <div className="tw"><table className="stack"><thead><tr><th>Borrower</th><th>Product</th><th className="n">Amount</th><th className="n">Balance</th><th>Next due</th><th>Status</th></tr></thead>
            <tbody>{d.loans.map((l: any) => (
              <tr key={l.id} className="click">
                <td data-l="Borrower"><Link className="rowlink" href={`/loans/${l.id}`}><span className="who"><Avatar name={l.borrower.name} /><span><b>{l.borrower.name}</b><small>{l.reference}</small></span></span></Link></td>
                <td data-l="Product">{l.product_name}<div className="sub">{l.term} × {FREQ[l.frequency].toLowerCase()}</div></td>
                <td data-l="Amount" className="n">{money(l.principal, cur)}</td>
                <td data-l="Balance" className="n">{l.balance != null ? <b>{money(l.balance, cur)}</b> : <span className="sub">—</span>}</td>
                <td data-l="Next due">{l.next_due ? day(l.next_due) : <span className="sub">—</span>}</td>
                <td data-l="Status"><StatusPill status={l.status} label={l.status_label} /></td>
              </tr>))}
            </tbody></table></div>
        ) : <Empty title="No loans here">{d.counts.all ? "Try another filter or search." : "Start with a new loan application."}</Empty>}
      </section>
    </>
  );
}
