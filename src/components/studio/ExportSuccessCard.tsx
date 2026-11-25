"use client";

import type { ReactNode } from "react";

/**
 * ExportSuccessCard — the post-export panel shared by both studio tabs
 * (DESIGN addendum §5): image preview, "View in Gallery" (only when the
 * post is published), "Open Post Folder", and a slot for the existing
 * landing-link CTA. Scheduler-queue failures surface here as a warning —
 * the Post exists even when the queue row doesn't.
 */
interface ExportSuccessCardProps {
  /** Public URL of the flattened WebP in the agent's Post Folder. */
  imageUrl: string | null;
  /** Created posts row id — null when the insert failed (error shown instead). */
  postId: string | null;
  /** Gallery visibility chosen at export (opt-out checkbox inverted). */
  published: boolean;
  /** Honest surface: the scheduler queue insert failed. */
  queueWarning?: string | null;
  /** Existing landing-link CTA (each tab wires its own listing context). */
  landingCta?: ReactNode;
}

export function ExportSuccessCard({
  imageUrl,
  postId,
  published,
  queueWarning,
  landingCta,
}: ExportSuccessCardProps) {
  return (
    <div className="rounded-xl border border-lum-tertiary/40 bg-lum-tertiary/10 p-4 space-y-3">
      <p className="text-xs font-semibold text-lum-tertiary-bright">
        ✓ Exported — flattened server-side and stored in your Post Folder
      </p>

      {imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={imageUrl}
          alt="Exported post"
          className="w-full rounded-lg border border-lum-border-glass object-cover"
        />
      )}

      <div className="flex flex-wrap gap-2">
        {published && postId && (
          <a
            href={`/intel/${postId}`}
            className="px-3 py-1.5 rounded-lg lum-gradient-btn text-[11px] font-semibold"
          >
            View in Gallery
          </a>
        )}
        <a
          href="#my-posts"
          className="px-3 py-1.5 rounded-lg bg-lum-surface/60 border border-lum-border-glass text-[11px] font-semibold text-lum-text-primary hover:border-lum-primary"
        >
          Open Post Folder
        </a>
        {imageUrl && (
          <a
            href={imageUrl}
            download
            className="px-3 py-1.5 rounded-lg bg-lum-surface/60 border border-lum-border-glass text-[11px] font-semibold text-lum-text-primary hover:border-lum-primary"
          >
            Download WebP
          </a>
        )}
      </div>

      {!published && (
        <p className="text-[11px] text-lum-text-muted">
          Hidden from the gallery per your choice — it stays in your Post
          Folder as a work in progress.
        </p>
      )}
      {queueWarning && (
        <p className="text-[11px] text-amber-300/90">
          Post created, but the scheduler queue refused the row: {queueWarning}
        </p>
      )}
      {landingCta}
    </div>
  );
}
