/**
 * site_settings — DB-backed feature flags (Session 4.7).
 *
 * Reads are allowed for any authenticated user (RLS `site_settings_auth_read`);
 * there is deliberately NO write policy — all writes go through the service
 * role from the admin route. Server-only module: it imports the service-role
 * client factory, so never pull it into a client component.
 *
 * Deferred: per-AGENT notification preference (`profiles.lead_email_enabled`)
 * is the natural v2 once agents onboard — for now the switch is site-wide.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

export const LEAD_EMAIL_ENABLED_KEY = "lead_email_enabled";

/** Raw read through whatever client the caller passes (RLS applies). */
async function readLeadEmailEnabled(
  client: SupabaseClient
): Promise<boolean | null> {
  const { data, error } = await client
    .from("site_settings")
    .select("value")
    .eq("key", LEAD_EMAIL_ENABLED_KEY)
    .maybeSingle();
  if (error) {
    console.error("site_settings read failed:", error);
    return null;
  }
  if (!data) return null;
  // jsonb: seeded as boolean true; tolerate the string form defensively.
  return data.value === true || data.value === "true";
}

/**
 * Current flag for UI display. Fails OPEN (true) so a missing/erroring row
 * preserves pre-4.7 behavior: email sends whenever RESEND_API_KEY exists.
 */
export async function getLeadEmailEnabled(
  client: SupabaseClient
): Promise<boolean> {
  return (await readLeadEmailEnabled(client)) ?? true;
}

// 60s in-memory cache for the send path — keeps the lead route from paying
// a DB round-trip per notification. Per-instance on serverless; acceptable.
let cache: { value: boolean; expiresAt: number } | null = null;
const CACHE_TTL_MS = 60_000;

/** Cached service-role read for the email send path; never throws. */
export async function isLeadEmailEnabledCached(): Promise<boolean> {
  if (cache && cache.expiresAt > Date.now()) return cache.value;
  const supabase = getSupabaseAdmin();
  if (!supabase) return true;
  const value = await readLeadEmailEnabled(supabase);
  if (value === null) return true; // fail open, and don't cache errors
  cache = { value, expiresAt: Date.now() + CACHE_TTL_MS };
  return value;
}

/** Service-role write (admin route only — no write RLS policy exists). */
export async function setLeadEmailEnabled(
  enabled: boolean
): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return { ok: false, error: "Service unavailable." };
  const { error } = await supabase.from("site_settings").upsert({
    key: LEAD_EMAIL_ENABLED_KEY,
    value: enabled,
    updated_at: new Date().toISOString(),
  });
  if (error) {
    console.error("site_settings write failed:", error);
    return { ok: false, error: "Could not save the setting." };
  }
  cache = null; // same-instance readers see the flip immediately
  return { ok: true };
}
