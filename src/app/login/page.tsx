"use client";
import { useActionState } from "react";
import { login } from "@/lib/auth-actions";
import { Icon } from "@/components/Icon";

export default function LoginPage() {
  const [state, action, pending] = useActionState(login, undefined);
  return (
    <div className="login">
      <div className="login-card">
        <div className="brand-mark"><Icon name="spark" size={28} /></div>
        <h1>Sign in to Atlas</h1>
        <p className="muted">Your sales workspace, all in one place.</p>
        <form action={action}>
          <label className="field"><span>Email</span>
            <input className="input" name="email" type="email" autoComplete="email" autoFocus required defaultValue={state?.email} placeholder="you@company.com" /></label>
          <label className="field"><span>Password</span>
            <input className="input" name="password" type="password" autoComplete="current-password" required placeholder="••••••••" /></label>
          {state?.error && <div className="form-error" role="alert">{state.error}</div>}
          <button className="btn btn-primary" disabled={pending}>{pending ? "Signing in…" : "Continue"}</button>
        </form>
        {process.env.NODE_ENV !== "production" && (
          <p className="hint">Demo: admin@crm.test · manager@crm.test · sam@crm.test<br />Password: password123</p>
        )}
      </div>
    </div>
  );
}
