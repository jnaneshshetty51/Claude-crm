/** Password policy. Pure, so it can be unit-tested and shared. */
export const PASSWORD_MIN = 10;
const COMMON = ["password", "passw0rd", "qwerty", "letmein", "welcome", "admin", "iloveyou", "123456", "12345678", "abc123", "monkey", "dragon", "sunshine", "football", "changeme", "atlas", "crm", "india", "company", "temp", "test"];
/** Why this password isn't acceptable, or null. `who` lets us reject passwords built from the person's own name or email. */
export function passwordProblem(pw: string, who?: { name?: string; email?: string }): string | null {
  if (pw.length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters`;
  if (pw.length > 128) return "That password is too long";
  if (!/[a-zA-Z]/.test(pw) || !/\d/.test(pw)) return "Include both letters and numbers";
  const low = pw.toLowerCase();
  if (COMMON.some((c) => low.startsWith(c) || low.replace(/[^a-z0-9]/g, "") === c)) return "That password is too easy to guess";
  if (/^(.)\1+$/.test(pw) || /(0123|1234|2345|3456|4567|5678|6789|abcd|bcde|cdef)/i.test(low.replace(/[^a-z0-9]/g, "")) && new Set(low).size < 8) return "That password is too predictable";
  const tokens = [...(who?.name?.toLowerCase().split(/\s+/) ?? []), who?.email?.split("@")[0]?.toLowerCase() ?? ""].filter((t) => t.length >= 4);
  if (tokens.some((t) => low.includes(t))) return "Don’t use your name or email in your password";
  return null;
}
