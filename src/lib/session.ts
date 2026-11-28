import { SignJWT, jwtVerify } from "jose";

/** Cookies are `Secure` + `__Host-` prefixed in production (the browser then refuses to send/accept them over http or from subdomains). */
export const SECURE_COOKIES = process.env.NODE_ENV === "production" && process.env.INSECURE_COOKIES !== "1";
export const SESSION_COOKIE = SECURE_COOKIES ? "__Host-crm_session" : "crm_session";

export const SESSION_ABSOLUTE_MS = 7 * 24 * 3_600_000; // sign in again at least weekly
export const SESSION_IDLE_MS = 12 * 3_600_000; // …and after 12h of inactivity

function key() {
  const s = process.env.SESSION_SECRET;
  const min = process.env.NODE_ENV === "production" ? 32 : 16;
  if (!s || s.length < min) throw new Error(`SESSION_SECRET must be set (${min}+ random characters)`);
  return new TextEncoder().encode(s);
}

/** The cookie holds a signed pointer to a server-side Session row (`sid`); `tv` is the user's tokenVersion. */
export async function signSession(userId: string, tv: number, sid: string) {
  return new SignJWT({ uid: userId, tv, sid })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(Math.floor((Date.now() + SESSION_ABSOLUTE_MS) / 1000))
    .sign(key());
}

export async function verifySession(token?: string | null): Promise<{ uid: string; tv: number; sid: string } | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ["HS256"] });
    if (typeof payload.uid !== "string" || typeof payload.sid !== "string") return null;
    return { uid: payload.uid, tv: typeof payload.tv === "number" ? payload.tv : 0, sid: payload.sid };
  } catch {
    return null;
  }
}

export const sessionCookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: SECURE_COOKIES,
  path: "/",
  maxAge: SESSION_ABSOLUTE_MS / 1000,
};
