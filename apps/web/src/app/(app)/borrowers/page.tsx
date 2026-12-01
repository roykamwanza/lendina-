import Link from "next/link";
import { Avatar, Empty, Icon, PageHead, RiskPill } from "@/components/ui";
import { api } from "@/lib/api";
import { money } from "@/lib/format";
import { can, getSession } from "@/lib/session";

export const metadata = { title: "Borrowers" };

export default async function Borrowers({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q = "" } = await searchParams;
  const [s, list] = await Promise.all([getSession(), api<any[]>(`/borrowers${q ? `?q=${encodeURIComponent(q)}` : ""}`)]);
  const cur = s.organization.currency;
  return (
    <>
      <PageHead title="Borrowers" sub={`${list.length} people and businesses${q ? " matching your search" : ""}`}>
        {can(s, "borrower.write") && <Link className="btn pri" href="/borrowers/new"><Icon name="plus" />Add borrower</Link>}
      </PageHead>
      <section className="card">
        <div className="toolbar"><form className="search" action="/borrowers"><input name="q" type="search" defaultValue={q} placeholder="Search name, phone or ID" aria-label="Search borrowers" /></form></div>
        {list.length ? (
          <div className="tw"><table className="stack"><thead><tr><th>Borrower</th><th>ID / reg. no.</th><th>Work or business</th><th className="n">Active loans</th><th className="n">Balance</th><th>Risk</th></tr></thead>
            <tbody>{list.map((b) => (
              <tr key={b.id} className="click">
                <td data-l="Borrower"><Link className="rowlink" href={`/borrowers/${b.id}`}><span className="who"><Avatar name={b.name} /><span><b>{b.name}</b><small>{b.phone || "No phone"}</small></span></span></Link></td>
                <td data-l="ID">{b.id_number}</td><td data-l="Work">{b.employer}</td>
                <td data-l="Active loans" className="n">{b.active_loans}</td>
                <td data-l="Balance" className="n">{b.active_loans ? <b>{money(b.balance, cur)}</b> : <span className="sub">—</span>}</td>
                <td data-l="Risk"><RiskPill band={b.risk.band} />{b.days_late > 0 && <div className="sub" style={{ color: "var(--red)", marginTop: 3 }}>{b.days_late} days late now</div>}</td>
              </tr>))}</tbody></table></div>
        ) : <Empty title="No borrowers found">{q ? "Try another search." : "Add your first borrower to get started."}</Empty>}
      </section>
    </>
  );
}
