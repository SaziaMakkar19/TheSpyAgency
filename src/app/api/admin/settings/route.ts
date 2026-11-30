/**
 * POST /api/admin/settings — flip a site-wide switch (Session 4.7).
 *
 * Session required (401), then 403 unless the user's email is in the
 * ADMIN_EMAILS env allowlist. Body: `{ key, value }` — allowlisted keys
 * only, no wildcards. Writes go through the SERVICE-ROLE client because
 * site_settings intentionally has no write RLS policy.
 */
import { getCurrentUser } from "@/lib/supabase/server";
import { isAdminEmail } from "@/lib/admin";
import {
  LEAD_EMAIL_ENABLED_KEY,
  setLeadEmailEnabled,
} from "@/lib/site-settings";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user)
    return Response.json({ error: "Sign in required." }, { status: 401 });
  if (!isAdminEmail(user.email))
    return Response.json({ error: "Admin access required." }, { status: 403 });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  const { key, value } = (body ?? {}) as { key?: unknown; value?: unknown };

  // Allowlist: one key, boolean value — anything else is rejected outright.
  if (key !== LEAD_EMAIL_ENABLED_KEY || typeof value !== "boolean")
    return Response.json({ error: "Unknown setting." }, { status: 400 });

  const result = await setLeadEmailEnabled(value);
  if (!result.ok)
    return Response.json({ error: result.error }, { status: 500 });

  return Response.json({ ok: true, key, value });
}
