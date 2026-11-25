"use client";

import { useCallback, useEffect, useState } from "react";
import { getSupabaseBrowser } from "@/lib/supabase/client";

/**
 * MyPosts — the agent's Post Folder index (DESIGN addendum §5): own posts
 * with thumb, purpose, published state and created date, reachable from the
 * Studio header. The full dashboard treatment stays deferred (§9).
 *
 * Reads through the USER-SCOPED client — RLS (posts_public_read) lets the
 * author see their own rows including hidden ones. The §1 columns
 * (is_published / purpose / moderated_at) may not exist yet; mapping
 * tolerates their absence.
 */

interface MyPostRow {
  id: string;
  title: string;
  imageUrl: string | null;
  purpose: string;
  isPublished: boolean;
  moderatedAt: string | null;
  createdAt: string;
}

/** Raw posts row — the §1 columns are optional until the owner runs the SQL. */
interface PostRow {
  id: string;
  title: string;
  image_url: string | null;
  purpose?: string;
  is_published?: boolean;
  published?: boolean;
  moderated_at?: string | null;
  created_at: string;
}

const PURPOSE_LABELS: Record<string, string> = {
  social_post: "Social post",
  feature_sheet: "Feature sheet",
  open_house: "Open house",
};

export function MyPosts() {
  const [rows, setRows] = useState<MyPostRow[] | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "signed-out" | "unconfigured" | "error">(
    "loading",
  );

  const load = useCallback(async () => {
    const supabase = getSupabaseBrowser();
    if (!supabase) {
      setState("unconfigured");
      return;
    }
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      setState("signed-out");
      return;
    }
    const { data, error } = await supabase
      .from("posts")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });
    if (error) {
      setState("error");
      return;
    }
    setRows(
      ((data ?? []) as PostRow[]).map((row) => ({
        id: row.id,
        title: row.title,
        imageUrl: row.image_url ?? null,
        purpose: row.purpose ?? "social_post",
        isPublished: row.is_published ?? row.published ?? true,
        moderatedAt: row.moderated_at ?? null,
        createdAt: row.created_at,
      })),
    );
    setState("ready");
  }, []);

  useEffect(() => {
    // Deferred — no synchronous setState inside the effect body.
    queueMicrotask(() => void load());
  }, [load]);

  const fmtDate = (iso: string) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-CA", { year: "numeric", month: "short", day: "numeric" });
  };

  return (
    <div className="glass-card p-5 space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="font-jakarta text-sm font-bold text-lum-text-primary">
          My Posts
        </h2>
        <button
          onClick={() => void load()}
          className="text-[11px] font-semibold text-lum-primary-bright hover:underline"
        >
          Refresh
        </button>
      </div>

      {state === "loading" && (
        <p className="text-xs text-lum-text-muted animate-pulse">Loading your Post Folder…</p>
      )}
      {state === "unconfigured" && (
        <p className="text-xs text-lum-text-muted">
          Supabase isn&apos;t configured — the Post Folder appears once the
          project env vars are set.
        </p>
      )}
      {state === "signed-out" && (
        <p className="text-xs text-lum-text-muted">
          Sign in to see your Post Folder — every Export Final Post lands here.
        </p>
      )}
      {state === "error" && (
        <p className="text-xs text-lum-error">Couldn&apos;t load your posts — try Refresh.</p>
      )}

      {state === "ready" && rows && rows.length === 0 && (
        <p className="text-xs text-lum-text-muted">
          Nothing here yet — Export Final Post from either tab and it lands in
          your Post Folder.
        </p>
      )}

      {state === "ready" && rows && rows.length > 0 && (
        <ul className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {rows.map((row) => (
            <li
              key={row.id}
              className="rounded-lg border border-lum-border-glass bg-lum-surface/40 overflow-hidden"
            >
              {row.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={row.imageUrl}
                  alt={row.title}
                  className="w-full h-32 object-cover"
                />
              ) : (
                <div className="w-full h-32 bg-lum-void flex items-center justify-center text-[10px] uppercase tracking-wider text-lum-text-muted">
                  No render stored
                </div>
              )}
              <div className="p-3 space-y-1.5">
                <p className="text-xs font-semibold text-lum-text-primary truncate">
                  {row.title}
                </p>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-lum-high text-lum-on-surface-variant">
                    {PURPOSE_LABELS[row.purpose] ?? row.purpose}
                  </span>
                  {row.isPublished ? (
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-lum-tertiary/15 text-lum-tertiary-bright">
                      Published
                    </span>
                  ) : (
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-amber-400/15 text-amber-300">
                      {row.moderatedAt ? "Hidden by moderation" : "Hidden"}
                    </span>
                  )}
                </div>
                <p className="text-[10px] text-lum-text-muted">{fmtDate(row.createdAt)}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
