"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { logout } from "@/lib/actions";
import { Avatar, Icon } from "./ui";

const NAV: [string, string, string][] = [
  ["/dashboard", "Dashboard", "dashboard"],
  ["/loans", "Loans", "loans"],
  ["/borrowers", "Borrowers", "borrowers"],
  ["/arrears", "Arrears", "arrears"],
  ["/reports", "Reports", "reports"],
  ["/settings", "Settings", "settings"],
];

export function Sidebar({ org, user, role, late }: { org: string; user: string; role: string; late: number }) {
  const path = usePathname();
  return (
    <aside className="side">
      <Link href="/dashboard" className="logo">
        <span className="mark" style={{ color: "#14263D" }}><Icon name="logo" /></span>
        <div><b>Lendina</b><small>{org}</small></div>
      </Link>
      <nav className="nav" aria-label="Main">
        {NAV.map(([href, label, icon]) => {
          const on = path === href || path.startsWith(href + "/");
          return (
            <Link key={href} href={href} className={on ? "on" : ""} aria-current={on ? "page" : undefined}>
              <Icon name={icon} /><span>{label}</span>
              {href === "/arrears" && late > 0 && <span className="ct">{late}</span>}
            </Link>
          );
        })}
      </nav>
      <div className="me">
        <Avatar name={user} />
        <div style={{ minWidth: 0 }}><b>{user}</b><small>{role}</small></div>
        <form action={logout}><button type="submit" title="Sign out" aria-label="Sign out"><Icon name="logout" /></button></form>
      </div>
    </aside>
  );
}
