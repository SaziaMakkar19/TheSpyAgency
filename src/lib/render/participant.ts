/**
 * Participant branding for the participant layer.
 *
 * `ParticipantBrand` is shaped exactly like what agent onboarding will
 * collect: verified identity from `profiles`, plus brand assets (headshot,
 * logo, accent color) uploaded during onboarding and stored in Supabase
 * Storage. The renderer only ever sees this resolved object, so onboarding
 * can later populate the asset fields (and a brand-kit table) without any
 * changes to the render code.
 *
 * Server-only — uses the service-role client.
 */
import { getSupabaseAdmin } from "@/lib/supabase/admin";

export interface ParticipantBrand {
  /** Display name — profiles.full_name (directory-verified at registration). */
  displayName: string;
  /** Participant's own brokerage (may differ from the listing brokerage). */
  brokerage: string | null;
  /** Contact particulars — onboarding collects these; null until provided. */
  phone: string | null;
  email: string | null;
  whatsapp?: string | null;
  /** Headshot URL (background-removed at onboarding) — null until uploaded. */
  headshotUrl: string | null;
  /** Brokerage/personal logo URL — null until uploaded. */
  logoUrl: string | null;
  /** Brokerage logo URL — null until uploaded or onboarded. */
  brokerageLogoUrl?: string | null;
  /** Brand accent color (hex). Brand kits are a paid-tier feature; the
   *  default spy-gold applies until onboarding/branding sets one. */
  accentColor: string;
}

export const DEFAULT_ACCENT = "#d4af6a"; // spy-gold

/**
 * Resolve a participant's brand from their profile. Asset fields come back
 * null until the onboarding flow exists — the renderer degrades gracefully
 * (initials monogram instead of headshot, no logo slot).
 */
export async function resolveParticipantBrand(userId: string): Promise<ParticipantBrand | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", userId)
    .single();
  if (error || !profile) return null;

  // Contact email falls back to the auth account until onboarding collects a
  // public-facing one.
  let email: string | null = null;
  try {
    const { data } = await supabase.auth.admin.getUserById(userId);
    email = data.user?.email ?? null;
  } catch {
    email = null;
  }

  // Safe cast: onboarding may introduce whatsapp or direct contact overrides
  // on public.profiles without breaking existing schemas.
  const p = profile as Record<string, unknown>;

  return {
    displayName: (p.full_name as string) || "Agent",
    brokerage: (p.brokerage as string) ?? null,
    phone: (p.phone as string) ?? null,        // onboarding
    email: (p.email as string) ?? email,
    whatsapp: (p.whatsapp as string) ?? null,  // onboarding
    headshotUrl: (p.headshot_url as string) ?? null,  // onboarding
    logoUrl: (p.logo_url as string) ?? null,      // onboarding
    brokerageLogoUrl: (p.brokerage_logo_url as string) ?? (p.logo_url as string) ?? null,  // onboarding
    accentColor: (p.accent_color as string) || DEFAULT_ACCENT,
  };
}
