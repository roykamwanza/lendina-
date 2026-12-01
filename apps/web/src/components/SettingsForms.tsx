"use client";
import { useState, useTransition } from "react";
import { addStaff, changePassword, removeStaff, saveProduct, saveSettings, setStaffRole } from "@/lib/actions";
import { FREQ, RATE_PERIOD, ROLE, money } from "@/lib/format";
import { Modal } from "./Modal";
import { Icon } from "./ui";

function useSubmit() {
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<any>, ok?: string, after?: () => void) => start(async () => {
    setErr(""); setMsg("");
    const r = await fn();
    if (r && !r.ok) setErr(r.error); else { if (ok) setMsg(ok); after?.(); }
  });
  return { err, msg, pending, run };
}

export function OrgSettings({ settings: s, editable }: { settings: any; editable: boolean }) {
  const { err, msg, pending, run } = useSubmit();
  return (
    <form className="form" onSubmit={(e) => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.currentTarget).entries()) as any;
      run(() => saveSettings({ ...f, penalty_pct: Number(f.penalty_pct), grace_days: Number(f.grace_days), lending_capital: Number(f.lending_capital || 0) }), "Settings saved."); }}>
      <fieldset disabled={!editable} style={{ border: 0, padding: 0, margin: 0, display: "contents" }}>
        <label className="fld wide">Business name<input name="name" defaultValue={s.name} required minLength={2} /></label>
        <label className="fld">Currency code<input name="currency" defaultValue={s.currency} maxLength={3} required /><small>Changing it relabels amounts; it doesn't convert them.</small></label>
        <label className="fld">Phone country code<input name="country_code" defaultValue={s.country_code} /><small>Turns 097… into +260 97… for WhatsApp.</small></label>
        <label className="fld">Late penalty (% of instalment)<input name="penalty_pct" type="number" step="0.01" min="0" defaultValue={s.penalty_pct} /></label>
        <label className="fld">Grace days before penalty<input name="grace_days" type="number" step="1" min="0" defaultValue={s.grace_days} /></label>
        <label className="fld wide">Lending capital<input name="lending_capital" type="number" step="0.01" min="0" defaultValue={s.lending_capital || ""} /><small>The money you lend from. Available to lend = capital − cash paid out + repayments collected.</small></label>
        <label className="fld wide">Reminder before the due date<textarea name="reminder_due_template" rows={3} defaultValue={s.reminder_due_template} /></label>
        <label className="fld wide">Reminder when a payment is late<textarea name="reminder_late_template" rows={4} defaultValue={s.reminder_late_template} /><small>Placeholders: {"{name} {amount} {due} {days} {balance} {loan} {org}"}</small></label>
      </fieldset>
      {err && <p className="err wide">{err}</p>}{msg && <p className="ok-msg wide">{msg}</p>}
      {editable && <div className="acts wide"><button className="btn pri" disabled={pending}>Save settings</button></div>}
    </form>
  );
}

export function Products({ products, currency, editable }: { products: any[]; currency: string; editable: boolean }) {
  const [edit, setEdit] = useState<any>(null);
  const { err, pending, run } = useSubmit();
  return (
    <>
      <div className="hd"><div><h2>Loan products</h2><p>Changing a product only affects new applications.</p></div>{editable && <button className="btn sm pri" onClick={() => setEdit({})}><Icon name="plus" />Add product</button>}</div>
      <div className="tw"><table className="stack"><thead><tr><th>Product</th><th>Interest</th><th>Repaid</th><th>Instalments</th><th>Amounts</th><th className="n">Fee</th><th></th></tr></thead>
        <tbody>{products.length ? products.map((p) => <tr key={p.id}><td data-l="Product"><b>{p.name}</b>{!p.is_active && <div className="sub">Not offered</div>}</td><td data-l="Interest">{p.rate}% {RATE_PERIOD[p.rate_period]}<div className="sub">{p.method === "reducing" ? "Reducing balance" : "Flat"}</div></td><td data-l="Repaid">{FREQ[p.frequency]}</td><td data-l="Instalments">{p.min_term}–{p.max_term ?? "any"}</td><td data-l="Amounts">{money(p.min_amount, currency, true)} – {p.max_amount ? money(p.max_amount, currency, true) : "any"}</td><td data-l="Fee" className="n">{p.fee_pct}%</td><td className="n">{editable && <button className="btn sm" onClick={() => setEdit(p)}>Edit</button>}</td></tr>)
          : <tr><td colSpan={7} className="sub">No loan products yet.{editable ? " Add one to start lending." : ""}</td></tr>}</tbody></table></div>
      {edit && (
        <Modal title={edit.id ? "Edit loan product" : "Add loan product"} onClose={() => setEdit(null)}>
          <form className="form" onSubmit={(e) => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.currentTarget).entries()) as any;
            const body = { name: f.name, method: f.method, rate: Number(f.rate), rate_period: f.rate_period, frequency: f.frequency, min_term: Number(f.min_term || 1), max_term: f.max_term ? Number(f.max_term) : null, min_amount: Number(f.min_amount || 0), max_amount: f.max_amount ? Number(f.max_amount) : null, fee_pct: Number(f.fee_pct || 0), is_active: f.is_active === "on" };
            run(() => saveProduct(edit.id || null, body), undefined, () => setEdit(null)); }}>
            <label className="fld wide">Product name<input name="name" required defaultValue={edit.name} placeholder="e.g. Salary loan" /></label>
            <label className="fld">Interest method<select name="method" defaultValue={edit.method || "flat"}><option value="flat">Flat (on the original amount)</option><option value="reducing">Reducing balance (on what is owed)</option></select></label>
            <label className="fld">Interest rate %<input name="rate" type="number" step="0.01" min="0" required defaultValue={edit.rate} /></label>
            <label className="fld">Rate is…<select name="rate_period" defaultValue={edit.rate_period || "month"}>{Object.entries(RATE_PERIOD).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <label className="fld">Repayments<select name="frequency" defaultValue={edit.frequency || "monthly"}>{Object.entries(FREQ).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <label className="fld">Min. instalments<input name="min_term" type="number" min="1" defaultValue={edit.min_term ?? 1} /></label>
            <label className="fld">Max. instalments<input name="max_term" type="number" min="1" defaultValue={edit.max_term ?? ""} /></label>
            <label className="fld">Min. amount<input name="min_amount" type="number" min="0" step="0.01" defaultValue={edit.min_amount ?? ""} /></label>
            <label className="fld">Max. amount<input name="max_amount" type="number" min="0" step="0.01" defaultValue={edit.max_amount ?? ""} /></label>
            <label className="fld">Upfront fee %<input name="fee_pct" type="number" min="0" step="0.01" defaultValue={edit.fee_pct ?? 0} /><small>Deducted when the loan is paid out.</small></label>
            <label className="check"><input type="checkbox" name="is_active" defaultChecked={edit.is_active ?? true} /><span>Offered for new loans</span></label>
            {err && <p className="err wide">{err}</p>}
            <div className="acts wide"><button className="btn pri" disabled={pending}>Save product</button><button type="button" className="btn" onClick={() => setEdit(null)}>Cancel</button></div>
          </form>
        </Modal>
      )}
    </>
  );
}

export function Staff({ staff, me, editable }: { staff: any[]; me: string; editable: boolean }) {
  const [adding, setAdding] = useState(false);
  const { err, pending, run } = useSubmit();
  return (
    <>
      <div className="hd"><div><h2>Staff & roles</h2><p>Loan officers add borrowers and applications. Cashiers pay out loans and record repayments. Admins can do everything.</p></div>{editable && <button className="btn sm pri" onClick={() => setAdding(true)}><Icon name="plus" />Add staff</button>}</div>
      <div className="tw"><table className="stack"><thead><tr><th>Name</th><th>Email</th><th>Role</th><th></th></tr></thead>
        <tbody>{staff.map((m) => <tr key={m.id}><td data-l="Name"><b>{m.name}</b>{m.user_id === me && <span className="sub"> (you)</span>}</td><td data-l="Email">{m.email}</td>
          <td data-l="Role">{editable && m.user_id !== me ? <select defaultValue={m.role} onChange={(e) => run(() => setStaffRole(m.id, e.target.value))} style={{ width: "auto", minHeight: 34 }}>{Object.entries(ROLE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select> : ROLE[m.role]}</td>
          <td className="n">{editable && m.user_id !== me && <button className="btn sm warn" onClick={() => run(() => removeStaff(m.id))} disabled={pending}>Remove</button>}</td></tr>)}</tbody></table></div>
      {err && <p className="err" style={{ padding: "8px 18px" }}>{err}</p>}
      {adding && (
        <Modal title="Add staff member" onClose={() => setAdding(false)}>
          <form className="form" onSubmit={(e) => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.currentTarget).entries()); run(() => addStaff(f), undefined, () => setAdding(false)); }}>
            <label className="fld wide">Name<input name="name" required minLength={2} /></label>
            <label className="fld">Email<input name="email" type="email" required /></label>
            <label className="fld">Role<select name="role" defaultValue="officer">{Object.entries(ROLE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <label className="fld wide">Temporary password<input name="temporary_password" type="text" required minLength={8} /><small>Share it with them privately. Lendina asks them to choose their own after signing in.</small></label>
            {err && <p className="err wide">{err}</p>}
            <div className="acts wide"><button className="btn pri" disabled={pending}>Add staff member</button><button type="button" className="btn" onClick={() => setAdding(false)}>Cancel</button></div>
          </form>
        </Modal>
      )}
    </>
  );
}

export function PasswordForm() {
  const { err, msg, pending, run } = useSubmit();
  return (
    <form className="form" id="password" onSubmit={(e) => { e.preventDefault(); const el = e.currentTarget; const f = Object.fromEntries(new FormData(el).entries()) as any;
      if (f.new_password !== f.confirm) { run(async () => ({ ok: false, error: "The new passwords don't match." })); return; }
      run(() => changePassword({ current_password: f.current_password, new_password: f.new_password }), "Password changed.", () => el.reset()); }}>
      <label className="fld">Current password<input name="current_password" type="password" required autoComplete="current-password" /></label>
      <label className="fld">New password<input name="new_password" type="password" required minLength={8} autoComplete="new-password" /></label>
      <label className="fld">Repeat new password<input name="confirm" type="password" required minLength={8} autoComplete="new-password" /></label>
      {err && <p className="err wide">{err}</p>}{msg && <p className="ok-msg wide">{msg}</p>}
      <div className="acts wide"><button className="btn" disabled={pending}>Change password</button></div>
    </form>
  );
}
