import { LoginForm } from "@/components/AuthForms";
import { AuthArt } from "@/components/AuthArt";

export const metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; expired?: string }> }) {
  const sp = await searchParams;
  return (
    <main className="auth">
      <AuthArt />
      <div className="pane"><LoginForm next={sp.next} expired={sp.expired === "1"} /></div>
    </main>
  );
}
