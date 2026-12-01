"use client";
import { useEffect, useState, useTransition } from "react";
import { deleteLoan, disburse, loanAction, logReminder, recordPayment, reminderText, reversePayment } from "@/lib/actions";
import { day, money } from "@/lib/format";
import { Icon } from "./ui";
import { Modal } from "./Modal";

const today = () => new Date().toISOString().slice(0, 10);
type Perms = { approve: boolean; disburse: boolean; pay: boolean; remind: boolean; admin: boolean };

export function LoanActions({ loan: l, perms, currency }: { loan: any; perms: Perms; currency: string }) {
  const [open, setOpen] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const close = () => { setOpen(null); setErr(""); };
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>) => start(async () => { const r = await fn(); if (r.ok) close(); else setErr((r as any).error); });
  const b: React.ReactNode[] = [];
  if (l.status === "pending" && perms.approve) b.push(<button key="ap" className="btn pri" onClick={() => run(() => loanAction(l.id, "approve"))} disabled={pending}><Icon name="check" />Approve</button>, <button key="rj" className="btn warn" onClick={() => setOpen("reject")}>Reject</button>);
  if (l.status === "approved" && perms.disburse) b.push(<button key="db" className="btn pri" onClick={() => setOpen("disburse")}><Icon name="cash" />Pay out loan</button>);
  if (["active", "written_off"].includes(l.status) && perms.pay) b.push(<button key="py" className="btn pri" onClick={() => setOpen("pay")}><Icon name="plus" />Record payment</button>);
  if (l.status === "active" && perms.remind) b.push(<button key="rm" className="btn" onClick={() => setOpen("remind")}><Icon name="send" />Send reminder</button>);
  if (l.status === "active" && perms.admin) b.push(l.balance <= 0 ? <button key="cl" className="btn" onClick={() => run(() => loanAction(l.id, "close"))}>Mark closed</button> : <button key="wo" className="btn warn" onClick={() => setOpen("writeoff")}>Write off</button>);
  if (["pending", "approved", "rejected"].includes(l.status) && perms.admin) b.push(<button key="dl" className="btn warn" onClick={() => setOpen("delete")}>Delete</button>);

  return (
    <>
      <div className="acts">{b}</div>
      {err && !open && <p className="err" style={{ marginTop: 8 }}>{err}</p>}
      {open === "reject" && <Confirm title="Reject application?" text={`Reject ${l.reference} for ${l.borrower.name}?`} label="Reject" err={err} pending={pending} onClose={close} onYes={() => run(() => loanAction(l.id, "reject"))} />}
      {open === "writeoff" && <Confirm title="Write off this loan?" text={`The balance of ${money(l.balance, currency)} leaves the active portfolio. You can still record recovery payments.`} label="Write off" err={err} pending={pending} onClose={close} onYes={() => run(() => loanAction(l.id, "write-off"))} />}
      {open === "delete" && <Confirm title="Delete loan?" text={`Delete ${l.reference}? This can't be undone.`} label="Delete" err={err} pending={pending} onClose={close} onYes={() => run(() => deleteLoan(l.id))} />}
      {open === "disburse" && (
        <Modal title={`Pay out ${l.reference}`} onClose={close}>
          <form className="form" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); run(() => disburse(l.id, { disbursed_on: f.get("on"), method: f.get("method"), reference: f.get("ref") || null })); }}>
            <div className="preview wide"><dl className="kv"><div><dt>Loan amount</dt><dd>{money(l.principal, currency)}</dd></div><div><dt>Less fee</dt><dd>{money(l.fee, currency)}</dd></div><div><dt>Hand over</dt><dd>{money(l.principal - l.fee, currency)}</dd></div></dl></div>
            <label className="fld">Pay-out date<input name="on" type="date" defaultValue={today()} max={today()} required /></label>
            <label className="fld">Paid out by<select name="method"><option>Cash</option><option>Mobile money</option><option>Bank transfer</option></select></label>
            <label className="fld wide">Reference<input name="ref" placeholder="Transaction ID" /></label>
            {err && <p className="err wide">{err}</p>}
            <div className="acts wide"><button className="btn pri" disabled={pending}>Confirm pay-out</button><button type="button" className="btn" onClick={close}>Cancel</button></div>
          </form>
        </Modal>
      )}
      {open === "pay" && (
        <Modal title="Record payment" onClose={close}>
          <form className="form" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); run(() => recordPayment(l.id, { amount: Number(f.get("amount")), paid_on: f.get("on"), method: f.get("method"), reference: f.get("ref") || null })); }}>
            <div className="preview wide"><dl className="kv"><div><dt>Balance</dt><dd>{money(l.balance, currency)}</dd></div><div><dt>Overdue</dt><dd style={{ color: l.overdue ? "var(--red)" : undefined }}>{money(l.overdue, currency)}</dd></div><div><dt>Next instalment</dt><dd>{l.next_due ? `${money(l.next_amount, currency)} · ${day(l.next_due, false)}` : "—"}</dd></div></dl></div>
            <label className="fld">Amount received ({currency})<input name="amount" type="number" step="0.01" min="0.01" required defaultValue={l.overdue > 0 ? l.overdue : l.next_amount ?? l.balance} /></label>
            <label className="fld">Date received<input name="on" type="date" defaultValue={today()} max={today()} required /></label>
            <label className="fld">Method<select name="method"><option>Cash</option><option>Mobile money</option><option>Bank transfer</option><option>Payroll deduction</option></select></label>
            <label className="fld">Reference / receipt no.<input name="ref" /></label>
            {err && <p className="err wide">{err}</p>}
            <div className="acts wide"><button className="btn pri" disabled={pending}>Save payment</button><button type="button" className="btn" onClick={close}>Cancel</button></div>
          </form>
        </Modal>
      )}
      {open === "remind" && <Reminder loanId={l.id} name={l.borrower.name} onClose={close} />}
    </>
  );
}

function Confirm({ title, text, label, err, pending, onClose, onYes }: { title: string; text: string; label: string; err: string; pending: boolean; onClose: () => void; onYes: () => void }) {
  return (
    <Modal title={title} onClose={onClose}>
      <p style={{ fontSize: 16 }}>{text}</p>
      {err && <p className="err" style={{ marginTop: 10 }}>{err}</p>}
      <div className="acts" style={{ marginTop: 18 }}><button className="btn warn" onClick={onYes} disabled={pending}>{label}</button><button className="btn" onClick={onClose}>Cancel</button></div>
    </Modal>
  );
}

function Reminder({ loanId, name, onClose }: { loanId: string; name: string; onClose: () => void }) {
  const [data, setData] = useState<any>(null);
  const [text, setText] = useState("");
  const [msg, setMsg] = useState("");
  useEffect(() => { reminderText(loanId).then((r) => { if (r.ok) { setData(r.data); setText((r.data as any).text); } }); }, [loanId]);
  const wa = data?.phone_international ? `https://wa.me/${data.phone_international}?text=${encodeURIComponent(text)}` : null;
  return (
    <Modal title={`Reminder to ${name}`} onClose={onClose}>
      {!data ? <p className="sub">Preparing the message…</p> : (
        <>
          <p className="sub" style={{ marginBottom: 10 }}>{data.phone ? `Phone: ${data.phone}${data.phone_international ? ` (+${data.phone_international})` : ""}` : "No phone number on file."}</p>
          <label className="fld">Message<textarea rows={7} value={text} onChange={(e) => setText(e.target.value)} /></label>
          <div className="acts" style={{ marginTop: 14 }}>
            {wa && <a className="btn pri" href={wa} target="_blank" rel="noopener noreferrer" onClick={() => logReminder(loanId, "WhatsApp", text)}><Icon name="send" />Open in WhatsApp</a>}
            <button className="btn" onClick={async () => { try { await navigator.clipboard.writeText(text); await logReminder(loanId, "SMS", text); setMsg("Copied and logged."); } catch { setMsg("Couldn't copy. Select the text and copy it."); } }}>Copy for SMS</button>
            <button className="btn" onClick={onClose}>Done</button>
          </div>
          {msg && <p className="ok-msg" style={{ marginTop: 10 }}>{msg}</p>}
          <p className="sub" style={{ marginTop: 10 }}>WhatsApp opens with the message ready; you press send. Each reminder is logged against the loan.</p>
        </>
      )}
    </Modal>
  );
}

export function ReversePayment({ loanId, payment, currency }: { loanId: string; payment: any; currency: string }) {
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  return (
    <>
      <button className="btn sm warn" onClick={() => setOpen(true)}>Reverse</button>
      {open && <Confirm title="Reverse payment?" text={`Remove the payment of ${money(payment.amount, currency)} on ${day(payment.paid_on)}? Use this for payments recorded by mistake.`} label="Reverse payment" err={err} pending={pending}
        onClose={() => setOpen(false)} onYes={() => start(async () => { const r = await reversePayment(loanId, payment.id); if (r.ok) setOpen(false); else setErr((r as any).error); })} />}
    </>
  );
}
