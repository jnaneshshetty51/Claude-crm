"use client";
import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { Icon } from "@/components/Icon";
import { useOrg } from "@/components/OrgProvider";
import { FIELDS, type FieldKey } from "./importing";
import { roleLabel } from "@/lib/permissions";
import { previewImport, runImport, type ImportPreview, type ImportSummary } from "./import-actions";

type Rep = { id: string; name: string; role: string };
const STEPS = ["Upload", "Match columns", "Assign", "Review"];

export function ImportWizard({ reps }: { reps: Rep[] }) {
  const org = useOrg();
  const fileRef = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState(0);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [mapping, setMapping] = useState<FieldKey[]>([]);
  const [keepExtra, setKeepExtra] = useState(true);
  const [batchName, setBatchName] = useState("");
  const [source, setSource] = useState(org.sources[0] ?? "Other");
  const [strategy, setStrategy] = useState<"ROUND_ROBIN" | "SINGLE" | "UNASSIGNED">("ROUND_ROBIN");
  const [repIds, setRepIds] = useState<string[]>(reps.filter((r) => r.role === "REP").map((r) => r.id));
  const [dupes, setDupes] = useState<"skip" | "update">("skip");
  const [summary, setSummary] = useState<ImportSummary | null>(null);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const [pending, start] = useTransition();

  const form = (dry: boolean) => {
    const fd = new FormData();
    fd.set("file", file!);
    fd.set("mapping", JSON.stringify(mapping));
    fd.set("keepExtra", keepExtra ? "1" : "0");
    fd.set("batchName", batchName); fd.set("source", source);
    fd.set("strategy", strategy); fd.set("duplicates", dupes);
    repIds.forEach((id) => fd.append("repIds", id));
    if (dry) fd.set("dryRun", "1");
    return fd;
  };

  function pick(f: File | null | undefined) {
    if (!f) return;
    setError(null); setFile(f);
    start(async () => {
      const fd = new FormData(); fd.set("file", f);
      const r = await previewImport(null, fd);
      if (!r.ok) { setError(r.error); setFile(null); return; }
      setPreview(r.preview); setMapping(r.preview.mapping);
      setBatchName(`${f.name.replace(/\.[^.]+$/, "")} · ${new Date().toISOString().slice(0, 10)}`);
      setStep(1);
    });
  }

  const hasContact = mapping.includes("phone") || mapping.includes("email");
  const core = mapping.filter((f) => f !== "extra" && f !== "ignore");
  const dupField = core.find((f, i) => core.indexOf(f) !== i);
  const mapProblem = !hasContact ? "Match at least a Phone or an Email column." : dupField ? `“${FIELDS.find((x) => x.key === dupField)?.label}” is matched to more than one column.` : null;
  const assignProblem = strategy === "SINGLE" && repIds.length !== 1 ? "Choose exactly one person." : strategy === "ROUND_ROBIN" && repIds.length < 2 ? "Pick at least two people to split between." : null;

  function review() {
    setError(null);
    start(async () => {
      const r = await runImport(null, form(true));
      if (!r.ok) { setError(r.error); return; }
      setSummary(r.summary); setStep(3);
    });
  }
  function commit() {
    setError(null);
    start(async () => {
      const r = await runImport(null, form(false));
      if (!r.ok) { setError(r.error); return; }
      setSummary(r.summary); setDone(true);
    });
  }
  function reset() { setStep(0); setFile(null); setPreview(null); setSummary(null); setDone(false); setError(null); if (fileRef.current) fileRef.current.value = ""; }

  function downloadErrors() {
    if (!summary) return;
    const csv = "Row,Problem\r\n" + summary.errors.map((e) => `${e.row},"${e.message.replace(/"/g, '""')}"`).join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); a.download = "import-errors.csv"; a.click();
  }

  if (done && summary) {
    return (
      <section className="card card-pad" style={{ textAlign: "center", padding: 40 }} role="status">
        <div className="tl-icon call" style={{ margin: "0 auto 14px", width: 52, height: 52 }}><Icon name="check" size={24} /></div>
        <h2 style={{ fontSize: 22, letterSpacing: "-0.03em" }}>Imported {summary.toCreate.toLocaleString()} lead{summary.toCreate === 1 ? "" : "s"}</h2>
        <p className="muted" style={{ marginTop: 6 }}>
          {summary.toUpdate > 0 && `${summary.toUpdate} existing updated · `}{summary.skippedExisting > 0 && `${summary.skippedExisting} already in the CRM · `}
          {summary.fileDuplicates > 0 && `${summary.fileDuplicates} duplicates in file · `}{summary.invalid > 0 && `${summary.invalid} skipped as invalid`}
        </p>
        <div style={{ display: "flex", gap: 8, justifyContent: "center", marginTop: 22, flexWrap: "wrap" }}>
          <Link className="btn btn-primary" href={`/sales/leads?batch=${summary.batchId}`}>View imported leads</Link>
          {summary.errors.length > 0 && <button className="btn" onClick={downloadErrors}>Download error report</button>}
          <button className="btn" onClick={reset}>Import another file</button>
        </div>
      </section>
    );
  }

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <ol className="segmented" style={{ display: "flex", listStyle: "none", padding: 2 }} aria-label="Progress">
        {STEPS.map((s, i) => <li key={s} aria-current={i === step ? "step" : undefined} style={{ flex: 1, textAlign: "center", padding: "5px 8px", borderRadius: 7, fontSize: 13, fontWeight: 500, background: i === step ? "var(--surface)" : "transparent", color: i <= step ? "var(--text)" : "var(--text-3)" }}>{i + 1}. {s}</li>)}
      </ol>
      {error && <div className="form-error" role="alert">{error}</div>}

      {step === 0 && (
        <section className="card card-pad">
          <div
            className={`dropzone${drag ? " over" : ""}`} onClick={() => fileRef.current?.click()}
            onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files[0]); }}
            role="button" tabIndex={0} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && fileRef.current?.click()} aria-label="Choose a file to import"
          >
            <Icon name="upload" size={28} />
            <b>{pending ? "Reading file…" : "Drop a CSV or Excel file here"}</b>
            <span className="muted">or click to browse · .csv or .xlsx · up to 10,000 rows</span>
            <input ref={fileRef} type="file" hidden accept=".csv,.xlsx,.txt,.tsv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(e) => pick(e.target.files?.[0])} />
          </div>
          <p className="muted" style={{ marginTop: 14, fontSize: 13 }}>
            Any column layout works — you’ll match columns in the next step. Not sure of the format? <a className="link" href="/sales/import/template">Download a sample CSV</a>.
          </p>
        </section>
      )}

      {step === 1 && preview && (
        <section className="card" style={{ overflow: "hidden" }}>
          <div className="card-pad" style={{ paddingBottom: 12 }}>
            <b>{preview.filename}</b> <span className="muted">· {preview.total.toLocaleString()} rows{preview.sheet ? ` · sheet “${preview.sheet}”` : ""}</span>
            <p className="muted" style={{ marginTop: 4, fontSize: 13 }}>We matched what we could. Check each column and fix anything that’s off.</p>
          </div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Column in your file</th><th>Examples</th><th>Goes into</th></tr></thead>
              <tbody>
                {preview.headers.map((h, i) => (
                  <tr key={i}>
                    <td className="primary">{h}</td>
                    <td className="muted ellip" style={{ maxWidth: 280 }}>{preview.sample.slice(0, 3).map((r) => r[i]).filter(Boolean).join(" · ") || <span className="faint">empty</span>}</td>
                    <td><select className="select" style={{ height: 32, minWidth: 190 }} aria-label={`Field for ${h}`} value={mapping[i]} onChange={(e) => setMapping((m) => m.map((x, j) => (j === i ? (e.target.value as FieldKey) : x)))}>
                      {FIELDS.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}</select></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="card-pad" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", borderTop: "0.5px solid var(--line)" }}>
            <label style={{ display: "flex", gap: 8, alignItems: "center" }}><input type="checkbox" checked={keepExtra} onChange={(e) => setKeepExtra(e.target.checked)} /> Keep columns marked “extra detail” on each lead</label>
            <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
              {mapProblem && <span className="overdue" role="alert">{mapProblem}</span>}
              <button className="btn" onClick={reset}>Back</button>
              <button className="btn btn-primary" disabled={!!mapProblem} onClick={() => setStep(2)}>Continue</button>
            </span>
          </div>
        </section>
      )}

      {step === 2 && (
        <section className="card card-pad" style={{ display: "grid", gap: 20 }}>
          <div className="form-grid">
            <label className="field"><span>Batch name</span><input className="input" value={batchName} onChange={(e) => setBatchName(e.target.value)} maxLength={100} />
              <small className="faint">Helps you find or undo this import later.</small></label>
            <label className="field"><span>Source for these leads</span>
              <select className="select" value={source} onChange={(e) => setSource(e.target.value)}>{org.sources.map((s) => <option key={s}>{s}</option>)}</select>
              <small className="faint">Used when your file has no source column.</small></label>
          </div>
          <fieldset style={{ border: 0, padding: 0 }}>
            <legend className="card-title" style={{ marginBottom: 10 }}>Who gets these leads?</legend>
            {([["ROUND_ROBIN", "Split evenly between people", "Leads are dealt out one by one, so everyone gets the same share."], ["SINGLE", "Give all to one person", ""], ["UNASSIGNED", "Leave unassigned for now", "You can assign from the Leads page later."]] as const).map(([k, l, d]) => (
              <div key={k}>
                <label style={{ display: "flex", gap: 10, padding: "6px 0", alignItems: "flex-start" }}>
                  <input type="radio" name="strategy" checked={strategy === k} onChange={() => { setStrategy(k); if (k === "SINGLE") setRepIds((r) => r.slice(0, 1)); }} style={{ marginTop: 3 }} />
                  <span><b style={{ fontWeight: 500 }}>{l}</b>{d && <span className="muted" style={{ display: "block", fontSize: 13 }}>{d}</span>}</span>
                </label>
            {strategy === k && k !== "UNASSIGNED" && (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(200px,1fr))", gap: 8, margin: "4px 0 8px", paddingLeft: 26 }}>
                {reps.map((r) => (
                  <label key={r.id} className="badge" style={{ padding: "8px 12px", justifyContent: "flex-start", gap: 8 }}>
                    <input type={strategy === "SINGLE" ? "radio" : "checkbox"} name="reps" checked={repIds.includes(r.id)}
                      onChange={(e) => setRepIds((cur) => strategy === "SINGLE" ? [r.id] : e.target.checked ? [...cur, r.id] : cur.filter((x) => x !== r.id))} />
                    {r.name}<span className="faint">{r.role === "REP" ? "" : roleLabel(r.role)}</span>
                  </label>
                ))}
              </div>
            )}
              </div>
            ))}
            {mapping.includes("owner") && <p className="muted" style={{ marginTop: 10, fontSize: 13 }}>Rows with a matching rep in your “Assigned rep” column go to that rep instead.</p>}
          </fieldset>
          <fieldset style={{ border: 0, padding: 0 }}>
            <legend className="card-title" style={{ marginBottom: 10 }}>If a lead is already in the CRM (same phone or email)</legend>
            {([["skip", "Skip it", "Safest — nothing existing is touched."], ["update", "Fill in missing details", "Adds missing company, city or notes. Never overwrites, never changes the owner."]] as const).map(([k, l, d]) => (
              <label key={k} style={{ display: "flex", gap: 10, padding: "6px 0", alignItems: "flex-start" }}>
                <input type="radio" name="dupes" checked={dupes === k} onChange={() => setDupes(k)} style={{ marginTop: 3 }} />
                <span><b style={{ fontWeight: 500 }}>{l}</b><span className="muted" style={{ display: "block", fontSize: 13 }}>{d}</span></span>
              </label>
            ))}
          </fieldset>
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, alignItems: "center" }}>
            {assignProblem && <span className="overdue" role="alert">{assignProblem}</span>}
            <button className="btn" onClick={() => setStep(1)}>Back</button>
            <button className="btn btn-primary" disabled={!!assignProblem || pending} onClick={review}>{pending ? "Checking…" : "Review import"}</button>
          </div>
        </section>
      )}

      {step === 3 && summary && (
        <section className="card card-pad" style={{ display: "grid", gap: 18 }}>
          <div className="grid-kpi" style={{ marginBottom: 0 }}>
            <Stat label="Will be added" value={summary.toCreate} tone="up" />
            <Stat label={dupes === "update" ? "Existing to update" : "Already in CRM"} value={dupes === "update" ? summary.toUpdate : summary.skippedExisting} />
            <Stat label="Duplicates in file" value={summary.fileDuplicates} />
            <Stat label="Invalid rows" value={summary.invalid} tone={summary.invalid ? "down" : undefined} />
          </div>
          {summary.assignment.length > 0 && (
            <div><div className="card-title">Assignment</div>
              {summary.assignment.map((a) => <div key={a.name} className="list-row"><span className="grow">{a.name}</span><b className="num">{a.count}</b></div>)}
              {summary.unassigned > 0 && <div className="list-row"><span className="grow muted">Unassigned</span><b className="num">{summary.unassigned}</b></div>}
            </div>
          )}
          {summary.errors.length > 0 && (
            <details>
              <summary style={{ cursor: "pointer", fontWeight: 500 }}>{summary.invalid} invalid row{summary.invalid === 1 ? "" : "s"} will be skipped</summary>
              <ul style={{ margin: "10px 0 0 18px", color: "var(--text-2)", fontSize: 13 }}>{summary.errors.slice(0, 20).map((e) => <li key={e.row}>Row {e.row}: {e.message}</li>)}</ul>
              {summary.errors.length > 20 && <p className="faint" style={{ fontSize: 12, marginTop: 6 }}>…and more. Download the full report after importing.</p>}
            </details>
          )}
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <button className="btn" onClick={() => setStep(2)} disabled={pending}>Back</button>
            <button className="btn btn-primary" onClick={commit} disabled={pending || (summary.toCreate === 0 && summary.toUpdate === 0)}>{pending ? "Importing…" : `Import ${summary.toCreate.toLocaleString()} lead${summary.toCreate === 1 ? "" : "s"}`}</button>
          </div>
        </section>
      )}
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: "up" | "down" }) {
  return <div className="card kpi" style={{ boxShadow: "none", background: "var(--surface-2)" }}><div className="label">{label}</div><div className={`value num ${tone ?? ""}`} style={{ fontSize: 28 }}>{value.toLocaleString()}</div></div>;
}
