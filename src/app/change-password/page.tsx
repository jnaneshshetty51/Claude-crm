"use client";
import { useActionState } from "react";
import { changePassword, logout } from "@/lib/auth-actions";
import { Icon } from "@/components/Icon";

export default function ChangePasswordPage() {
  const [state, action, pending] = useActionState(changePassword, undefined);
  return (
    <div className="login">
      <div className="login-card">
        <div className="brand-mark"><Icon name="shield" size={28} /></div>
        <h1>Choose a new password</h1>
        <p className="muted">Use at least 10 characters with letters and numbers. You’ll be signed out on other devices.</p>
        <form action={action}>
          <label className="field"><span>Current password</span><input className="input" type="password" name="current" autoComplete="current-password" required autoFocus /></label>
          <label className="field"><span>New password</span><input className="input" type="password" name="next" autoComplete="new-password" minLength={10} required /></label>
          <label className="field"><span>Confirm new password</span><input className="input" type="password" name="confirm" autoComplete="new-password" minLength={10} required /></label>
          {state && "error" in state && <div className="form-error" role="alert">{state.error}</div>}
          <button className="btn btn-primary" disabled={pending}>{pending ? "Saving…" : "Update password"}</button>
        </form>
        <form action={logout}><button className="btn btn-plain" style={{ marginTop: 12 }}>Sign out</button></form>
      </div>
    </div>
  );
}
