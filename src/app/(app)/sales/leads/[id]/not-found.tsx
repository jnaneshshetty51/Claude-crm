import Link from "next/link";

export default function NotFound() {
  return (
    <div className="page"><div className="card empty"><b>Lead not found</b>It may have been deleted, or it belongs to another rep.
      <div style={{ marginTop: 16 }}><Link className="btn btn-primary" href="/sales/leads">Back to leads</Link></div></div></div>
  );
}
