import { SignupForm } from "@/components/AuthForms";
import { AuthArt } from "@/components/AuthArt";

export const metadata = { title: "Create account" };

export default function SignupPage() {
  return (
    <main className="auth">
      <AuthArt />
      <div className="pane"><SignupForm /></div>
    </main>
  );
}
