import { getSupabaseBrowser } from "@/lib/supabase/client";
import { isMissingColumnError } from "@/lib/data/posts";

/**
 * Moderation writes — admin "Remove from Gallery" on a dossier
 * (DESIGN addendum §6). Sets is_published=false and stamps
 * moderated_at/by; the post stays in the owner's Post Folder (they see
 * "Hidden by moderation").
 *
 * Runs through the caller's OWN user-scoped browser client — the
 * posts_admin_moderate policy (schema.sql, addendum §1) authorizes the
 * update; the service role is never used (§8). Throws on failure; the
 * UI surfaces the message.
 */
export async function unpublishPost(postId: string): Promise<void> {
  const supabase = getSupabaseBrowser();
  if (!supabase) throw new Error("Supabase is not configured.");
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Sign in required.");

  const { data, error } = await supabase
    .from("posts")
    .update({
      is_published: false,
      moderated_at: new Date().toISOString(),
      moderated_by: user.id,
    })
    .eq("id", postId)
    .select("id");

  if (error) {
    if (
      isMissingColumnError(error, "is_published") ||
      isMissingColumnError(error, "moderated_at") ||
      isMissingColumnError(error, "moderated_by")
    ) {
      throw new Error(
        "Moderation columns aren't in the database yet — run the addendum §1 SQL first.",
      );
    }
    throw new Error(error.message);
  }
  if (!data || data.length === 0) {
    throw new Error(
      "Nothing was updated — the admin moderation policy may be missing (see the §1 block in supabase/schema.sql).",
    );
  }
}
