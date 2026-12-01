import { redirect } from "next/navigation";
import { BorrowerForm } from "@/components/BorrowerForm";
import { PageHead } from "@/components/ui";
import { can, getSession } from "@/lib/session";

export const metadata = { title: "Add borrower" };

export default async function NewBorrower() {
  const s = await getSession();
  if (!can(s, "borrower.write")) redirect("/borrowers");
  return (<><PageHead title="Add borrower" /><BorrowerForm /></>);
}
