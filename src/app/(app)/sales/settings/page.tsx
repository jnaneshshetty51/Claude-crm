import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { PageHead } from "@/modules/sales/ui";
import { SettingsForm } from "@/modules/sales/SettingsForm";

export const metadata: Metadata = { title: "Settings" };
export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  await requireAdmin();
  const s = await getSettings();
  return (
    <div className="page" style={{ maxWidth: 900 }}>
      <PageHead title="Settings" sub="Organisation-wide options for the Sales module" />
      <SettingsForm s={s} />
      <p className="faint" style={{ marginTop: 16, fontSize: 12 }}>Timezone and currency are set per deployment (NEXT_PUBLIC_ORG_TIMEZONE, NEXT_PUBLIC_CURRENCY).</p>
    </div>
  );
}
