/**
 * Export → publish pipeline helpers (DESIGN addendum §5), client-safe.
 *
 * Both studio tabs run the same three-step export:
 *   1. Render & store — POST /api/render/compose with postFolder:true
 *      (server flattens → WebP under posts/<user_id>/ in the renders bucket).
 *   2. Create the Post — createGalleryPost() below (USER-SCOPED client; RLS
 *      posts_author_insert enforces ownership).
 *   3. Queue for scheduler — queuePublishJob() below (status 'queued';
 *      Postiz is deferred, rows wait — cancel/delete UI + purpose-driven
 *      variants ship with the dashboard-consolidation session).
 *
 * Column tolerance: posts.purpose / is_published arrive with the §1 SQL
 * (owner's step). Until then the insert retries without them rather than
 * failing the whole export.
 */
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { isMissingColumnError } from "./posts";
import type { FreeTextBlock } from "@/lib/render/free-text";

export interface GalleryPostInput {
  userId: string;
  title: string;
  prompt: string;
  /** What produced the render (tier provider / model) — no-slop: pass the
   *  real generator when AI was involved, a deterministic label otherwise. */
  aiModel?: string;
  stylePreset: string;
  aspectRatio: string;
  imageUrl: string | null;
  /** Opt-out checkbox state, already inverted: true = show in gallery. */
  isPublished: boolean;
  purpose?: "social_post" | "feature_sheet" | "open_house";
  agentName?: string | null;
  brokerage?: string | null;
  price?: number | null;
  address?: string | null;
  listingNo?: string | null;
  /** Session 6 — free-form text blocks (AI Lab drafts persist for re-edit). */
  textBlocks?: FreeTextBlock[];
}

export interface CreatedPost {
  id: string;
}

/** Step 2 — insert the post row. Returns the new id or an honest error. */
export async function createGalleryPost(
  input: GalleryPostInput,
): Promise<{ post: CreatedPost | null; error: string | null }> {
  const supabase = getSupabaseBrowser();
  if (!supabase) return { post: null, error: "Supabase is not configured." };

  const row: Record<string, unknown> = {
    user_id: input.userId,
    title: input.title.slice(0, 200),
    prompt: input.prompt,
    ai_model: input.aiModel ?? "gemini-3.1-flash-lite-image",
    style_preset: input.stylePreset,
    aspect_ratio: input.aspectRatio,
    image_url: input.imageUrl,
    is_published: input.isPublished,
    purpose: input.purpose ?? "social_post",
  };
  if (input.agentName) row.agent_name = input.agentName;
  if (input.brokerage) row.brokerage = input.brokerage;
  if (input.price != null) row.price = input.price;
  if (input.address) row.address = input.address;
  if (input.listingNo) row.listing_no = input.listingNo;
  // Session 6 — blocks ride the row so a draft survives reload and re-edit.
  if (input.textBlocks?.length) row.text_blocks = input.textBlocks;

  let { data, error } = await supabase
    .from("posts")
    .insert(row)
    .select("id")
    .single();

  // §1 SQL not run yet — retry without the new columns (legacy behaviour:
  // the row is published via the table default).
  if (
    error &&
    (isMissingColumnError(error, "is_published") ||
      isMissingColumnError(error, "purpose"))
  ) {
    const legacy = { ...row };
    delete legacy.is_published;
    delete legacy.purpose;
    ({ data, error } = await supabase.from("posts").insert(legacy).select("id").single());
  }

  // Session 6 SQL not run yet — retry without text_blocks; the render
  // itself already carried the blocks, only re-edit persistence is lost.
  if (error && isMissingColumnError(error, "text_blocks")) {
    const legacy = { ...row };
    delete legacy.text_blocks;
    ({ data, error } = await supabase.from("posts").insert(legacy).select("id").single());
  }

  if (error || !data) return { post: null, error: error?.message ?? "Insert failed." };
  return { post: { id: data.id as string }, error: null };
}

/**
 * Step 3 — queue the scheduler row. Postiz is deferred, so rows simply wait;
 * tracking_url fills when landing links auto-attach (dashboard session).
 * platform defaults to instagram — the channel picker ships with the
 * scheduling UI. Failure here must NOT fail the export: the post exists;
 * the caller surfaces this as a warning.
 */
export async function queuePublishJob(input: {
  userId: string;
  postId: string;
}): Promise<{ error: string | null }> {
  const supabase = getSupabaseBrowser();
  if (!supabase) return { error: "Supabase is not configured." };

  const { error } = await supabase.from("publish_jobs").insert({
    user_id: input.userId,
    platform: "instagram",
    payload: { post_id: input.postId, tracking_url: null },
    scheduled_for: new Date().toISOString(),
    status: "queued",
    idempotency_key: `post-${input.postId}`,
  });
  return { error: error ? error.message : null };
}
