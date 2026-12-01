"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deleteBorrower, saveBorrower } from "@/lib/actions";

export function BorrowerForm({ borrower, canDelete }: { borrower?: any; canDelete?: boolean }) {
  const router = useRouter();
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const b = borrower || {};
  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget).entries()) as Record<string, string>;
    const body: Record<string, unknown> = {};
    for (const k of ["name", "phone", "id_number", "employer", "address", "next_of_kin", "notes"]) body[k] = f[k]?.trim() || null;
    body.consent = f.consent === "on";
    setErr("");
    start(async () => {
      const r = await saveBorrower(b.id || null, body);
      if (!r.ok) setErr(r.error);
      else router.push(`/borrowers/${b.id || (r.data as any).id}`);
    });
  }
  return (
    <form className="card form" style={{ padding: 20 }} onSubmit={submit}>
      <label className="fld wide">Full name or business name<input name="name" required minLength={2} defaultValue={b.name} /></label>
      <label className="fld">Phone (WhatsApp)<input name="phone" type="tel" defaultValue={b.phone || ""} placeholder="e.g. 0971 234 567" /></label>
      <label className="fld">ID / NRC / registration no.<input name="id_number" defaultValue={b.id_number || ""} /></label>
      <label className="fld">Employer or business<input name="employer" defaultValue={b.employer || ""} /></label>
      <label className="fld">Address<input name="address" defaultValue={b.address || ""} /></label>
      <label className="fld wide">Next of kin / guarantor<input name="next_of_kin" defaultValue={b.next_of_kin || ""} /></label>
      <label className="fld wide">Notes<textarea name="notes" rows={3} defaultValue={b.notes || ""} /></label>
      <label className="check wide"><input type="checkbox" name="consent" defaultChecked={b.consent} /><span>The borrower agrees to their details being stored and to receive repayment reminders.</span></label>
      {err && <p className="err wide">{err}</p>}
      <div className="acts wide">
        <button className="btn pri" disabled={pending}>{b.id ? "Save changes" : "Add borrower"}</button>
        <button type="button" className="btn" onClick={() => router.back()}>Cancel</button>
        {canDelete && <button type="button" className="btn warn" style={{ marginLeft: "auto" }} onClick={() => start(async () => { const r = await deleteBorrower(b.id); if (r && !r.ok) setErr(r.error); })}>Delete borrower</button>}
      </div>
    </form>
  );
}
