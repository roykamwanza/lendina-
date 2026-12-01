import { Sidebar } from "@/components/Sidebar";
import { api } from "@/lib/api";
import { ROLE } from "@/lib/format";
import { getSession } from "@/lib/session";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const s = await getSession();
  const loans = await api<{ counts: Record<string, number> }>("/loans?status=late");
  return (
    <div className="app">
      <Sidebar org={s.organization.name} user={s.user.name} role={ROLE[s.role]} late={loans.counts.late} />
      <div style={{ minWidth: 0 }}>
        <div className="wrap">
          {s.user.must_change_password && (
            <div className="banner">You're using a temporary password. <a href="/settings#password">Choose your own password</a> to keep your account safe.</div>
          )}
          {children}
        </div>
      </div>
    </div>
  );
}
