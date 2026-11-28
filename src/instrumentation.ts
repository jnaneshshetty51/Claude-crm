/** Refuse to start in production with a configuration that would be unsafe; log server errors as JSON lines. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NODE_ENV !== "production") return;
  const problems: string[] = [];
  const secret = process.env.SESSION_SECRET ?? "";
  if (secret.length < 32) problems.push("SESSION_SECRET must be at least 32 random characters (openssl rand -base64 32)");
  if (/change-me|placeholder|secret|password/i.test(secret)) problems.push("SESSION_SECRET looks like a placeholder — generate a real one");
  if (!process.env.DATABASE_URL) problems.push("DATABASE_URL is not set");
  if (process.env.INSECURE_COOKIES === "1") console.warn("[security] INSECURE_COOKIES=1: session cookies are not marked Secure. Only acceptable on a trusted private network.");
  if (process.env.TRUST_PROXY !== "1") console.warn("[security] TRUST_PROXY is not set: per-IP sign-in throttling is off (per-email throttling still applies). Set TRUST_PROXY=1 when behind your reverse proxy.");
  if (problems.length) {
    console.error(`[startup] Refusing to start:\n - ${problems.join("\n - ")}`);
    throw new Error("Unsafe production configuration: " + problems.join("; "));
  }
}

export async function onRequestError(err: unknown, request: { path: string; method: string }, context: { routePath: string; routeType: string }) {
  const e = err as { message?: string; digest?: string };
  console.error(JSON.stringify({ level: "error", at: new Date().toISOString(), msg: e.message, digest: e.digest, path: request.path.split("?")[0], method: request.method, route: context.routePath, type: context.routeType }));
}
