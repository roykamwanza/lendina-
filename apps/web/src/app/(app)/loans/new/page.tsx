import { redirect } from "next/navigation";
import { LoanForm } from "@/components/LoanForm";
import { PageHead } from "@/components/ui";
import { api } from "@/lib/api";
import { can, getSession } from "@/lib/session";

export const metadata = { title: "New loan application" };

export default async function NewLoan({ searchParams }: { searchParams: Promise<{ borrower?: string }> }) {
  const s = await getSession();
  if (!can(s, "loan.apply")) redirect("/loans");
  const [borrowers, products] = await Promise.all([api<any[]>("/borrowers"), api<any[]>("/products")]);
  const sp = await searchParams;
  return (
    <>
      <PageHead title="New loan application" sub="An admin approves it, then a cashier pays it out." />
      <LoanForm borrowers={borrowers} products={products.filter((p) => p.is_active)} currency={s.organization.currency} borrowerId={sp.borrower} isAdmin={s.role === "admin"} />
    </>
  );
}
