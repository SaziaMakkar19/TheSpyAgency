/**
 * Server-side gallery fetchers — admin-aware (DESIGN addendum §1/§6).
 *
 * The public gallery filters `is_published = true`; admins see ALL posts
 * (moderation view — hidden rows carry a "Hidden" badge in their feed).
 *
 * Column tolerance: the §1 SQL (posts.is_published / purpose / moderated_*,
 * profiles.is_admin) is the owner's manual step. Until it runs, every query
 * here degrades to the pre-addendum behaviour instead of erroring:
 *   - filter falls back to the legacy `published` column
 *   - is_admin lookup failure simply means "not an admin"
 *
 * Server-only (cookie-aware client via next/headers) — never import from
 * client components; the shared Post type lives in ./posts.
 */
import { getSupabaseServer, getCurrentUser } from "@/lib/supabase/server";
import { SEED_POSTS, isMissingColumnError, type Post } from "./posts";

/** profiles.is_admin (addendum §1). Missing column / any error → false. */
export async function getAdminStatus(userId: string): Promise<boolean> {
  const supabase = await getSupabaseServer();
  if (!supabase) return false;
  const { data, error } = await supabase
    .from("profiles")
    .select("is_admin")
    .eq("id", userId)
    .single();
  if (error || !data) return false;
  return data.is_admin === true;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
function mapRow(row: any): Post {
  return {
    id: row.id,
    title: row.title,
    prompt: row.prompt,
    aiModel: row.ai_model,
    stylePreset: row.style_preset,
    aspectRatio: row.aspect_ratio,
    tags: row.tags ?? [],
    price: row.price ? String(row.price) : undefined,
    address: row.address ?? undefined,
    listingNo: row.listing_no ?? undefined,
    agentName: row.agent_name ?? "The Spy Agency",
    brokerage: row.brokerage ?? "",
    isProOnly: row.is_pro_only ?? false,
    likesCount: row.likes_count ?? 0,
    remixCount: row.remix_count ?? 0,
    gradientSeed: 0,
    imageUrl: row.image_url ?? undefined,
    createdAt: row.created_at,
    // §1 columns may be absent until the owner runs the SQL — fall back to
    // the legacy `published` flag, then to "visible".
    isPublished: row.is_published ?? row.published ?? true,
    purpose: row.purpose ?? "social_post",
    moderatedAt: row.moderated_at ?? null,
    textBlocks: row.text_blocks ?? undefined,
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/**
 * Gallery posts for the current viewer. Admins get every row (moderation
 * view); everyone else gets published-only. Falls back to the seed set when
 * Supabase is not configured (site renders out of the box).
 */
export async function getGalleryPosts(): Promise<Post[]> {
  const supabase = await getSupabaseServer();
  if (!supabase) return SEED_POSTS;

  const user = await getCurrentUser();
  const admin = user ? await getAdminStatus(user.id) : false;

  let query = supabase
    .from("posts")
    .select("*")
    .order("created_at", { ascending: false });
  if (!admin) query = query.eq("is_published", true);

  let { data, error } = await query;
  if (!admin && isMissingColumnError(error, "is_published")) {
    // §1 SQL not run yet — legacy visibility column.
    ({ data, error } = await supabase
      .from("posts")
      .select("*")
      .eq("published", true)
      .order("created_at", { ascending: false }));
  }

  if (error || !data || data.length === 0) return SEED_POSTS;
  return data.map(mapRow);
}

export async function getGalleryPost(id: string): Promise<Post | null> {
  const all = await getGalleryPosts();
  return all.find((p) => p.id === id) ?? null;
}
