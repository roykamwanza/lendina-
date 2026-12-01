import Link from "next/link";
import { BorrowerForm } from "@/components/BorrowerForm";
import { Avatar, Empty, Icon, RiskPill, StatusPill } from "@/components/ui";
import { api } from "@/lib/api";
import { day, money } from "@/lib/format";
import { can, getSession } from "@/lib/session";

export const metadata = { title: "Borrower" };

export default async function BorrowerPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ edit?: string }> }) {
  const [{ id }, { edit }] = await Promise.all([params, searchParams]);
  const [s, b] = await Promise.all([getSession(), api<any>(`/borrowers/${id}`)]);
  const cur = s.organization.currency;
  if (edit && can(s, "borrower.write")) {
    return (<><div className="ph"><div><p className="sub"><Link href={`/borrowers/${id}`}>{b.name}</Link> / Edit</p><h1>Edit borrower</h1></div></div><BorrowerForm borrower={b} canDelete={s.role === "admin" && !b.loans.length} /></>);
  }
  const facts: [string, string | null][] = [["Phone", b.phone], ["ID / registration no.", b.id_number], ["Work or business", b.employer], ["Address", b.address], ["Next of kin / guarantor", b.next_of_kin], ["Notes", b.notes]];
  return (
    <>
      <div className="ph">
        <div><p className="sub" style={{ marginBottom: 6 }}><Link href="/borrowers">Borrowers</Link></p><div className="who"><Avatar name={b.name} large /><span><h1 style={{ padding: 0, fontSize: 28 }}>{b.name}</h1><small>{b.phone || "No phone"}{b.consent ? " · consent recorded" : ""}</small></span></div></div>
        <div className="acts">
          {can(s, "loan.apply") && <Link className="btn pri" href={`/loans/new?borrower=${b.id}`}><Icon name="plus" />New loan</Link>}
          {can(s, "borrower.write") && <Link className="btn" href={`/borrowers/${b.id}?edit=1`}>Edit details</Link>}
        </div>
      </div>
      <div className="stats">
        <div className="card stat"><div><span>Current balance</span><b>{money(b.balance, cur, true)}</b></div><span className="ichip k"><Icon name="loans" /></span></div>
        <div className="card stat"><div><span>Total repaid</span><b>{money(b.total_repaid, cur, true)}</b></div><span className="ichip t"><Icon name="check" /></span></div>
        <div className="card stat"><div><span>Loans</span><b>{b.loans.length}</b></div><span className="ichip s"><Icon name="doc" /></span></div>
      </div>
      <div className="grid" style={{ marginTop: 0 }}>
        <section className="card c7"><div className="hd"><h2>Details</h2></div><div className="bd"><dl className="kv">{facts.filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd style={{ fontWeight: 500 }}>{v}</dd></div>)}</dl></div></section>
        <section className="card c5"><div className="hd"><div><h2>Repayment risk</h2><p>A guide from their record with you. You decide.</p></div><RiskPill band={b.risk.band} /></div>
          <div className="bd"><ul className="factors">{b.risk.factors.map((f: any) => <li key={f.text} className={f.weight > 0 ? "up" : f.weight < 0 ? "down" : ""}>{f.text}</li>)}</ul></div></section>
        <section className="card c12"><div className="hd"><h2>Loans</h2></div>
          {b.loans.length ? <div className="tw"><table className="stack"><thead><tr><th>Loan</th><th>Product</th><th className="n">Amount</th><th className="n">Balance</th><th>Next due</th><th>Status</th></tr></thead>
            <tbody>{b.loans.map((l: any) => <tr key={l.id} className="click"><td data-l="Loan"><Link className="rowlink" href={`/loans/${l.id}`}><b>{l.reference}</b></Link></td><td data-l="Product">{l.product_name}</td><td data-l="Amount" className="n">{money(l.principal, cur)}</td><td data-l="Balance" className="n">{l.balance != null ? money(l.balance, cur) : "—"}</td><td data-l="Next due">{day(l.next_due)}</td><td data-l="Status"><StatusPill status={l.status} label={l.status_label} /></td></tr>)}</tbody></table></div>
            : <Empty title="No loans yet" />}</section>
      </div>
    </>
  );
}
