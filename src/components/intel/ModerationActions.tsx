"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { unpublishPost } from "@/lib/data/moderation";

/**
 * ModerationActions — admin gallery moderation on the dossier page
 * (DESIGN addendum §6). "Remove from Gallery" hides the post from the
 * gallery; it stays in the owner's Post Folder (they see "Hidden by
 * moderation"). The Supabase write itself lives in
 * src/lib/data/moderation.ts (mobile-app data layer).
 *
 * Owner re-request of publishing is intentionally not built (§6 — code
 * comment only).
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
      await unpublishPost(postId);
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
