import { OrgSettings, PasswordForm, Products, Staff } from "@/components/SettingsForms";
import { PageHead } from "@/components/ui";
import { api } from "@/lib/api";
import { getSession } from "@/lib/session";

export const metadata = { title: "Settings" };

export default async function Settings({ searchParams }: { searchParams: Promise<{ welcome?: string }> }) {
  const [{ welcome }, s] = await Promise.all([searchParams, getSession()]);
  const [settings, products, staff] = await Promise.all([api<any>("/settings"), api<any[]>("/products"), api<any[]>("/staff")]);
  const admin = s.role === "admin";
  return (
    <>
      <PageHead title="Settings" sub={admin ? "Your business, loan products and staff" : "Only admins can change these."} />
      {welcome && <div className="banner"><b>Welcome to Lendina.</b> Start by adding your loan products and lending capital, then invite your staff.</div>}
      <div className="grid" style={{ marginTop: 0 }}>
        <section className="card c12"><Products products={products} currency={settings.currency} editable={admin} /></section>
        <section className="card c7"><div className="hd"><div><h2>Business & money</h2><p>Currency, penalties, capital and reminder messages</p></div></div><div className="bd"><OrgSettings settings={settings} editable={admin} /></div></section>
        <div className="c5" style={{ display: "grid", gap: 18, alignContent: "start" }}>
          <section className="card"><Staff staff={staff} me={s.user.id} editable={admin} /></section>
          <section className="card"><div className="hd"><h2>Your password</h2></div><div className="bd"><PasswordForm /></div></section>
        </div>
      </div>
    </>
  );
}
