"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { isMissingColumnError } from "@/lib/data/posts";

/**
 * ModerationActions — admin gallery moderation on the dossier page
 * (DESIGN addendum §6). "Remove from Gallery" sets is_published=false and
 * stamps moderated_at/by; the post stays in the owner's Post Folder (they
 * see "Hidden by moderation").
 *
 * Runs through the admin's OWN user-scoped client — the posts_admin_moderate
 * policy (schema.sql, addendum §1) authorizes the update; the service role
 * is never used (§8). Owner re-request of publishing is intentionally not
 * built (§6 — code comment only).
 */
interface ModerationActionsProps {
  postId: string;
  isPublished: boolean;
}

export function ModerationActions({ postId, isPublished }: ModerationActionsProps) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const removeFromGallery = async () => {
    setBusy(true);
    setError(null);
    try {
      const supabase = getSupabaseBrowser();
      if (!supabase) throw new Error("Supabase is not configured.");
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) throw new Error("Sign in required.");

      const { data, error: updateError } = await supabase
        .from("posts")
        .update({
          is_published: false,
          moderated_at: new Date().toISOString(),
          moderated_by: user.id,
        })
        .eq("id", postId)
        .select("id");
      if (updateError) {
        if (
          isMissingColumnError(updateError, "is_published") ||
          isMissingColumnError(updateError, "moderated_at") ||
          isMissingColumnError(updateError, "moderated_by")
        ) {
          throw new Error(
            "Moderation columns aren't in the database yet — run the addendum §1 SQL first.",
          );
        }
        throw new Error(updateError.message);
      }
      if (!data || data.length === 0) {
        throw new Error(
          "Nothing was updated — the admin moderation policy may be missing (see the §1 block in supabase/schema.sql).",
        );
      }
      setDone(true);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Moderation failed.");
    } finally {
      setBusy(false);
    }
  };

  if (!isPublished || done) {
    return (
      <p className="text-[11px] text-amber-300">
        Hidden from the gallery{done ? " — just now" : ""}. The post stays in
        the owner&apos;s Post Folder.
      </p>
    );
  }

  return (
    <div className="space-y-2">
      <button
        onClick={removeFromGallery}
        disabled={busy}
        className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-amber-400/10 border border-amber-400/40 text-sm font-semibold text-amber-300 hover:bg-amber-400/20 disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {busy ? "Removing…" : "Remove from Gallery"}
      </button>
      {error && <p className="text-[11px] text-lum-error">{error}</p>}
    </div>
  );
}
