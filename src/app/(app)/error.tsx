"use client";

export default function Error({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="page"><div className="card empty"><b>Something went wrong</b>We couldn’t load this page. Your data is safe.
      <div style={{ marginTop: 16 }}><button className="btn btn-primary" onClick={reset}>Try again</button></div></div></div>
  );
}
