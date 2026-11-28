#!/usr/bin/env node
/**
 * Post-deploy smoke test. Checks that a running instance is healthy and that the security basics are in place.
 *   node scripts/smoke.mjs https://crm.yourcompany.com
 * Exits non-zero if anything is wrong. Safe to run any time (read-only, no sign-in needed).
 */
const base = (process.argv[2] || "http://localhost:3000").replace(/\/$/, "");
const https = base.startsWith("https://");
let failed = 0;
const check = (name, ok, detail = "") => { console.log(`${ok ? "✓" : "✗"} ${name}${detail ? " — " + detail : ""}`); if (!ok) failed++; };
const get = (p, o = {}) => fetch(base + p, { redirect: "manual", ...o });

try {
  const h = await get("/api/health"); const hj = await h.json().catch(() => ({}));
  check("health endpoint reports the app and database are up", h.status === 200 && hj.ok === true && hj.db === "up", `HTTP ${h.status}`);

  const l = await get("/login"); const hd = (k) => l.headers.get(k) || "";
  check("login page loads", l.status === 200, `HTTP ${l.status}`);
  const csp = hd("content-security-policy");
  check("Content-Security-Policy uses a per-request nonce, no unsafe-inline scripts", /script-src[^;]*'nonce-/.test(csp) && !/script-src[^;]*'unsafe-inline'/.test(csp));
  check("framing is denied (clickjacking)", /DENY/i.test(hd("x-frame-options")) && /frame-ancestors 'none'/.test(csp));
  check("MIME sniffing disabled", /nosniff/i.test(hd("x-content-type-options")));
  check("server doesn't advertise its framework", !l.headers.has("x-powered-by"));
  if (https) check("HSTS is on (browsers will insist on HTTPS)", /max-age=\d{6,}/.test(hd("strict-transport-security")));
  else console.log("• not https — skipping HSTS and redirect checks (fine for local testing, NOT for production)");

  const s = await get("/sales");
  check("the app is not readable without signing in", s.status >= 300 && s.status < 400 && /\/login/.test(s.headers.get("location") || ""), `HTTP ${s.status}`);
  const r = await get("/api/reminders"); check("APIs refuse anonymous requests", r.status !== 200, `HTTP ${r.status}`);
  const x = await get("/sales/export?format=csv"); check("data exports refuse anonymous requests", x.status !== 200, `HTTP ${x.status}`);

  if (https) {
    const plain = await fetch(base.replace("https://", "http://") + "/login", { redirect: "manual" }).catch(() => null);
    check("plain http redirects to https", !!plain && plain.status >= 300 && plain.status < 400 && (plain.headers.get("location") || "").startsWith("https://"), plain ? `HTTP ${plain.status}` : "no response on port 80");
  }
} catch (e) {
  check("the site is reachable", false, e.message);
}
console.log(failed ? `\n${failed} check(s) failed` : "\nAll checks passed");
process.exit(failed ? 1 : 0);
