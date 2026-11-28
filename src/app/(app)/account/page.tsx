import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { roleLabel } from "@/lib/permissions";
import { PageHead } from "@/modules/sales/ui";
import { PasswordForm } from "@/modules/sales/PasswordForm";

export const metadata: Metadata = { title: "My account" };

export default async function AccountPage() {
  const u = await requireUser();
  return (
    <div className="page" style={{ maxWidth: 640 }}>
      <PageHead title="My account" />
      <section className="card card-pad" style={{ marginBottom: 16 }}>
        <div className="kv">
          <div><span>Name</span>{u.name}</div>
          <div><span>Email</span>{u.email}</div>
          <div><span>Role</span>{roleLabel(u.role)}</div>
          <div><span>Work number</span>{u.phone ?? <span className="faint">Not set — ask an admin to add yours</span>}</div>
        </div>
      </section>
      <section className="card card-pad">
        <div className="card-title">Change password</div>
        <PasswordForm />
      </section>
    </div>
  );
}
