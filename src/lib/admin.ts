/**
 * Admin allowlist (Session 4.7). ADMIN_EMAILS is a comma-separated list of
 * emails allowed to flip site-wide switches. Server-only: no NEXT_PUBLIC
 * prefix, so only server components and route handlers can evaluate it —
 * the /leads page passes the result down to the client as a boolean.
 */
export function isAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const raw = process.env.ADMIN_EMAILS;
  if (!raw) return false;
  const needle = email.trim().toLowerCase();
  return raw
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .some((entry) => entry.length > 0 && entry === needle);
}
