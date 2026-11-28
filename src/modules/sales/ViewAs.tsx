"use client";
import { useRouter } from "next/navigation";

/** Managers and admins can open anyone's dashboard to see exactly what they see. */
export function ViewAs({ people, current }: { people: { id: string; name: string; role: string }[]; current?: string }) {
  const router = useRouter();
  return (
    <label className="field" style={{ minWidth: 190 }}>
      <span className="sr-only">View dashboard as</span>
      <select className="select" style={{ height: 34 }} aria-label="View dashboard as" value={current ?? ""} onChange={(e) => router.push(e.target.value ? `/sales?as=${e.target.value}` : "/sales")}>
        <option value="">View as…</option>
        {people.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.role}</option>)}
      </select>
    </label>
  );
}
