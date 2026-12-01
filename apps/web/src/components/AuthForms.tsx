"use client";
import Link from "next/link";
import { useActionState } from "react";
import { login, signup } from "@/lib/actions";

export function LoginForm({ next, expired }: { next?: string; expired?: boolean }) {
  const [state, action, pending] = useActionState(login, null);
  return (
    <form action={action}>
      <h1>Sign in</h1>
      <p className="sub" style={{ fontSize: 15 }}>Welcome back to Lendina.</p>
      {expired && !state && <p className="err">Your session ended. Please sign in again.</p>}
      <input type="hidden" name="next" value={next || "/dashboard"} />
      <label className="fld">Email<input id="email" name="email" type="email" autoComplete="email" required /></label>
      <label className="fld">Password<input id="password" name="password" type="password" autoComplete="current-password" required /></label>
      {state && !state.ok && <p className="err" role="alert">{state.error}</p>}
      <button className="btn pri" disabled={pending}>{pending ? "Signing in…" : "Sign in"}</button>
      <p className="sub" style={{ fontSize: 14 }}>New to Lendina? <Link href="/signup">Create an account for your lending business</Link></p>
    </form>
  );
}

export function SignupForm() {
  const [state, action, pending] = useActionState(signup, null);
  return (
    <form action={action}>
      <h1>Create your account</h1>
      <p className="sub" style={{ fontSize: 15 }}>Set up Lendina for your lending business. You'll be its admin.</p>
      <label className="fld">Business name<input name="organization_name" required minLength={2} placeholder="e.g. Kafue Credit Ltd" /></label>
      <label className="fld">Your name<input name="name" required minLength={2} autoComplete="name" /></label>
      <label className="fld">Email<input name="email" type="email" required autoComplete="email" /></label>
      <label className="fld">Password<input name="password" type="password" required minLength={8} autoComplete="new-password" /><small>At least 8 characters.</small></label>
      <div className="form">
        <label className="fld">Currency<input name="currency" defaultValue="ZMW" maxLength={3} required /></label>
        <label className="fld">Phone country code<input name="country_code" defaultValue="260" maxLength={6} /></label>
      </div>
      {state && !state.ok && <p className="err" role="alert">{state.error}</p>}
      <button className="btn pri" disabled={pending}>{pending ? "Creating…" : "Create account"}</button>
      <p className="sub" style={{ fontSize: 14 }}>Already have an account? <Link href="/login">Sign in</Link></p>
    </form>
  );
}
