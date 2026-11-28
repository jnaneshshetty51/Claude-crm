"use client";
import { useActionState } from "react";
import { changePassword } from "@/lib/auth-actions";

export function PasswordForm() {
  const [state, action, pending] = useActionState(changePassword, undefined);
  return (
    <form action={action} style={{ display: "grid", gap: 12 }}>
      <label className="field"><span>Current password</span><input className="input" type="password" name="current" autoComplete="current-password" required /></label>
      <label className="field"><span>New password</span><input className="input" type="password" name="next" autoComplete="new-password" minLength={10} required /></label>
      <label className="field"><span>Confirm new password</span><input className="input" type="password" name="confirm" autoComplete="new-password" minLength={10} required /></label>
      <p className="faint" style={{ fontSize: 12 }}>At least 10 characters with letters and numbers. You’ll be signed out on other devices.</p>
      {state && "error" in state && <div className="form-error" role="alert">{state.error}</div>}
      <div><button className="btn btn-primary" disabled={pending}>{pending ? "Saving…" : "Update password"}</button></div>
    </form>
  );
}
