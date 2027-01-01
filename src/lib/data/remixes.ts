import { getSupabaseBrowser } from "@/lib/supabase/client";

/**
 * REmix queue writes (DESIGN §5) — a queued remix row carries
 * source_post_id so the gallery "Remixed from" chips have lineage later
 * (Phase C). RLS (remixes_owner_all) requires a signed-in owner on every
 * row, so this resolves the current user itself. Throws on failure; the
 * UI surfaces the message.
 */
export interface QueueRemixInput {
  /** Source dossier id. Non-uuid ids (seed dossiers) are stored as null —
   *  lineage only links real posts. */
  sourcePostId: string;
  prompt: string;
  stylePreset: string;
  provider: string;
  aspectRatio: string;
  headline: string | null;
  creditsSpent: number;
}

export async function queueRemix(input: QueueRemixInput): Promise<void> {
  const supabase = getSupabaseBrowser();
  if (!supabase) {
    throw new Error("Supabase is not configured — REmix runs in demo mode.");
  }

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) throw new Error("Sign in to queue a REmix.");

  const { error: insertError } = await supabase.from("remixes").insert({
    user_id: user.id,
    source_post_id: /^[0-9a-f-]{36}$/i.test(input.sourcePostId)
      ? input.sourcePostId
      : null,
    prompt: input.prompt,
    style_preset: input.stylePreset,
    provider: input.provider,
    aspect_ratio: input.aspectRatio,
    headline: input.headline,
    status: "queued",
    credits_spent: input.creditsSpent,
  });
  if (insertError) throw insertError;
}
