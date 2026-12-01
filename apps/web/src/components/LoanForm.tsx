"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { applyLoan, quote } from "@/lib/actions";
import { FREQ, RATE_PERIOD, day, money } from "@/lib/format";
import { RiskPill } from "./ui";

export function LoanForm({ borrowers, products, currency, borrowerId, isAdmin }: { borrowers: any[]; products: any[]; currency: string; borrowerId?: string; isAdmin: boolean }) {
  const router = useRouter();
  const [b, setB] = useState(borrowerId || borrowers[0]?.id || "");
  const [p, setP] = useState(products[0]?.id || "");
  const product = products.find((x) => x.id === p);
  const [amount, setAmount] = useState("");
  const [term, setTerm] = useState(String(product?.min_term || 1));
  const [purpose, setPurpose] = useState("");
  const [q, setQ] = useState<any>(null);
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const borrower = borrowers.find((x) => x.id === b);

  useEffect(() => {
    const principal = Number(amount), t = Number(term);
    if (!p || !(principal > 0) || !(t >= 1)) { setQ(null); return; }
    const id = setTimeout(async () => { const r = await quote({ product_id: p, principal, term: t }); if (r.ok) setQ(r.data); }, 300);
    return () => clearTimeout(id);
  }, [p, amount, term]);

  if (!products.length) return <div className="card bd" style={{ padding: 20 }}><p>No loan products yet. {isAdmin ? <Link href="/settings">Add one in Settings</Link> : "Ask an admin to add one."}</p></div>;
  if (!borrowers.length) return <div className="card" style={{ padding: 20 }}><p>No borrowers yet. <Link href="/borrowers/new">Add a borrower first</Link>.</p></div>;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    start(async () => {
      const r = await applyLoan({ borrower_id: b, product_id: p, principal: Number(amount), term: Number(term), purpose: purpose || null });
      if (!r.ok) setErr(r.error);
      else router.push(`/loans/${r.data.id}`);
    });
  }

  return (
    <div className="grid" style={{ marginTop: 0 }}>
      <form className="card c7" onSubmit={submit} style={{ padding: 20 }}>
        <div className="form">
          <label className="fld wide">Borrower
            <select value={b} onChange={(e) => setB(e.target.value)}>{borrowers.map((x) => <option key={x.id} value={x.id}>{x.name}{x.phone ? ` · ${x.phone}` : ""}</option>)}</select>
          </label>
          <label className="fld wide">Loan product
            <select value={p} onChange={(e) => { setP(e.target.value); const np = products.find((x) => x.id === e.target.value); setTerm(String(np?.min_term || 1)); }}>
              {products.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
            {product && <small>{product.rate}% {RATE_PERIOD[product.rate_period]}, {product.method === "reducing" ? "reducing balance" : "flat"}, repaid {FREQ[product.frequency].toLowerCase()} · {product.min_term}–{product.max_term ?? "any"} instalments · {money(product.min_amount, currency, true)} to {product.max_amount ? money(product.max_amount, currency, true) : "any amount"}</small>}
          </label>
          <label className="fld">Amount to lend ({currency})<input type="number" inputMode="decimal" min={0} step="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
          <label className="fld">Number of instalments<input type="number" min={1} step={1} required value={term} onChange={(e) => setTerm(e.target.value)} /></label>
          <label className="fld wide">Purpose<input value={purpose} onChange={(e) => setPurpose(e.target.value)} placeholder="e.g. school fees, stock for shop" /></label>
        </div>
        {err && <p className="err" style={{ marginTop: 12 }}>{err}</p>}
        <div className="acts" style={{ marginTop: 16 }}><button className="btn pri" disabled={pending}>{pending ? "Saving…" : "Submit application"}</button><Link className="btn" href="/loans">Cancel</Link></div>
      </form>
      <aside className="card c5" style={{ padding: 20, alignSelf: "start" }}>
        {borrower?.risk && <div style={{ marginBottom: 16 }}><h3 style={{ marginBottom: 8 }}>Borrower record</h3><RiskPill band={borrower.risk.band} /><ul className="factors" style={{ marginTop: 10 }}>{borrower.risk.factors.map((f: any) => <li key={f.text} className={f.weight > 0 ? "up" : f.weight < 0 ? "down" : ""}>{f.text}</li>)}</ul></div>}
        <h3 style={{ marginBottom: 8 }}>Repayments</h3>
        {q ? (
          <>
            {q.warning && <p className="err" style={{ marginBottom: 10 }}>{q.warning}</p>}
            <dl className="kv"><div><dt>Each instalment</dt><dd>{money(q.first_instalment, currency)}{q.first_instalment !== q.last_instalment ? " (first)" : ""}</dd></div><div><dt>Total interest</dt><dd>{money(q.total_interest, currency)}</dd></div><div><dt>Total repayable</dt><dd>{money(q.total_repayable, currency)}</dd></div><div><dt>Fee · receives</dt><dd>{money(q.fee, currency)} · {money(q.borrower_receives, currency)}</dd></div></dl>
            <div className="tw" style={{ marginTop: 14 }}><table><thead><tr><th>#</th><th>Due if paid out today</th><th className="n">Instalment</th></tr></thead><tbody>{q.schedule.map((r: any) => <tr key={r.number}><td>{r.number}</td><td>{day(r.due)}</td><td className="n">{money(r.total, currency)}</td></tr>)}</tbody></table></div>
          </>
        ) : <p className="sub">Enter an amount and number of instalments to see the repayments.</p>}
      </aside>
    </div>
  );
}
