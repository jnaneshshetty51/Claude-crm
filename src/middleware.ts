import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySession } from "@/lib/session";

const PUBLIC = ["/login", "/api/health"];
const dev = process.env.NODE_ENV !== "production";

/** A fresh nonce per request: only scripts carrying it may run, so an injected <script> can't execute. */
function csp(nonce: string) {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
    ...(dev || process.env.INSECURE_COOKIES === "1" ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
}

export async function middleware(req: NextRequest) {
  const nonce = btoa(crypto.randomUUID());
  const policy = csp(nonce);
  const headers = new Headers(req.headers);
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", policy); // Next reads the nonce from here and stamps its own scripts

  const { pathname } = req.nextUrl;
  const withPolicy = (res: NextResponse) => { res.headers.set("Content-Security-Policy", policy); return res; };

  // /login decides "already signed in" itself, against the database (a validly-signed cookie can still be stale).
  if (PUBLIC.includes(pathname)) return withPolicy(NextResponse.next({ request: { headers } }));
  const s = await verifySession(req.cookies.get(SESSION_COOKIE)?.value);
  if (!s) return withPolicy(NextResponse.redirect(new URL("/login", req.url)));
  if (pathname === "/") return withPolicy(NextResponse.redirect(new URL("/sales", req.url)));
  return withPolicy(NextResponse.next({ request: { headers } }));
}

export const config = { matcher: [{ source: "/((?!_next/static|_next/image|favicon.ico|icon.svg).*)", missing: [{ type: "header", key: "next-router-prefetch" }, { type: "header", key: "purpose", value: "prefetch" }] }] };
