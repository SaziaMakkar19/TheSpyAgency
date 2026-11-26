"use client";

import { useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { parseDesignMd, type DesignMdResult, type TextSlotTemplate } from "@/lib/render/text-slots";

/**
 * ContextFolder — shared upload box for the studio tabs (DESIGN §6).
 *
 * Accepts image / video / PDF / DESIGN.md (25 MB cap per file). Files land
 * in the PRIVATE Supabase Storage bucket `context-uploads` at
 * `<user_id>/<file>` — the owner creates the bucket + owner-only RLS
 * policies FIRST (SQL in DESIGN §6, project ref cfovmrexruvowpfbbega).
 * Until then uploads degrade gracefully: the file stays in the session,
 * every feature that only needs the local blob still works, and the row
 * carries a warning.
 *
 * DESIGN.md semantics ([OPEN] default: design spec that styles the render):
 * parsed client-side into text-slot content + style tokens and handed to the
 * parent via onDesignMd. Graceful parse failure → plain reference context,
 * warned in the list.
 *
 * Uploads inform AI prompt generation as reference context: the parent
 * appends buildPromptContextBlock() to the queued prompt. (Image/PDF text
 * extraction server-side is the deterministic fallback path — no key → skip
 * silently, mirroring the existing AI degradation discipline.)
 */

export type ContextFileKind = "image" | "video" | "pdf" | "markdown";

export interface ContextFile {
  id: string;
  name: string;
  size: number;
  kind: ContextFileKind;
  /** The original blob — lets the composer downscale an image for base-layer export. */
  file: File;
  /** Storage object path when persistence succeeded, else null (session only). */
  storagePath: string | null;
  /** Object URL for images — lets the composer use an upload as base layer. */
  previewUrl: string | null;
  status: "uploading" | "ready";
  warning?: string;
}

interface ContextFolderProps {
  /** Slot template used to validate DESIGN.md directives. */
  slotTemplate: TextSlotTemplate;
  onFilesChange?: (files: ContextFile[]) => void;
  onDesignMd?: (result: DesignMdResult) => void;
  /** Raw markdown of the latest DESIGN.md upload (null when removed) — the
   *  AI Lab forwards it to /api/render/ai-generate as designMdText (§3). */
  onDesignMdText?: (text: string | null) => void;
}

const MAX_BYTES = 25 * 1024 * 1024; // 25 MB cap per file (DESIGN §6)
const ACCEPT = "image/*,video/*,application/pdf,.md,.markdown";

function classify(file: File): ContextFileKind | null {
  if (file.type.startsWith("image/")) return "image";
  if (file.type.startsWith("video/")) return "video";
  if (file.type === "application/pdf") return "pdf";
  if (
    file.type === "text/markdown" ||
    /\.(md|markdown)$/i.test(file.name) ||
    /^design$/i.test(file.name.replace(/\.[^.]+$/, ""))
  )
    return "markdown";
  return null;
}

const KIND_LABELS: Record<ContextFileKind, string> = {
  image: "Image",
  video: "Video",
  pdf: "PDF",
  markdown: "DESIGN.md",
};

/** Downscale an uploaded image for canvas-base / compose use — keeps the
 *  data URL (and any preview string) a sane length. Shared by both studio
 *  tabs (addendum §2: upload = canvas base + context entry, one action). */
export async function imageFileToDataUrl(file: File, maxDim = 1600): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not read the image."));
      el.src = objectUrl;
    });
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas unavailable");
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.85);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/** Reference block appended to the queued prompt so uploads inform
 *  generation (DESIGN §6). */
export function buildPromptContextBlock(files: ContextFile[]): string {
  const usable = files.filter((f) => f.status === "ready");
  if (usable.length === 0) return "";
  const lines = usable.map((f) => `- ${f.name} (${KIND_LABELS[f.kind]})`);
  return `\n\n[Context uploads — reference]\n${lines.join("\n")}`;
}

/** Owner-scoped storage object path for an upload (module-level: keeps
 *  Date.now() out of the component body for the purity lint). */
function storagePathFor(userId: string, fileName: string): string {
  return `${userId}/${Date.now()}-${fileName.replace(/[^\w.-]+/g, "_")}`;
}

/** Session-unique file row id (module-level — see storagePathFor). */
function newFileId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function ContextFolder({ slotTemplate, onFilesChange, onDesignMd, onDesignMdText }: ContextFolderProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<ContextFile[]>([]);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Id of the markdown file whose raw text was last handed to the parent.
  const designMdIdRef = useRef<string | null>(null);

  const publish = (next: ContextFile[]) => {
    setFiles(next);
    onFilesChange?.(next);
  };

  const removeFile = (id: string) => {
    const target = files.find((f) => f.id === id);
    if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
    if (target?.storagePath) {
      // Best effort — the list row goes away regardless.
      void getSupabaseBrowser()
        ?.storage.from("context-uploads")
        .remove([target.storagePath]);
    }
    if (designMdIdRef.current === id) {
      designMdIdRef.current = null;
      onDesignMdText?.(null);
    }
    publish(files.filter((f) => f.id !== id));
  };

  const addFiles = async (incoming: FileList | File[]) => {
    setError(null);

    const valid: { file: File; entry: ContextFile }[] = [];
    for (const file of Array.from(incoming)) {
      if (file.size > MAX_BYTES) {
        setError(`"${file.name}" exceeds the 25 MB cap.`);
        continue;
      }
      const kind = classify(file);
      if (!kind) {
        setError(`"${file.name}" isn't a supported type — image, video, PDF or DESIGN.md.`);
        continue;
      }

      const entry: ContextFile = {
        id: newFileId(),
        name: file.name,
        size: file.size,
        kind,
        file,
        storagePath: null,
        previewUrl: kind === "image" ? URL.createObjectURL(file) : null,
        status: "uploading",
      };
      valid.push({ file, entry });
    }

    if (valid.length === 0) return;

    // Publish entries IMMEDIATELY so list entry and canvas base update in <1s
    setFiles((current) => {
      const next = [...current, ...valid.map((v) => v.entry)];
      onFilesChange?.(next);
      return next;
    });

    const supabase = getSupabaseBrowser();

    // Wrap getUser in try/catch with ~3s timeout (protects against supabase-js Web Locks deadlock)
    let user: User | null = null;
    if (supabase) {
      try {
        const userPromise = supabase.auth.getUser().then(({ data }) => data?.user ?? null);
        const timeoutPromise = new Promise<null>((resolve) => setTimeout(() => resolve(null), 3000));
        user = await Promise.race([userPromise, timeoutPromise]);
      } catch {
        user = null;
      }
    }

    for (const { file, entry } of valid) {
      // ── DESIGN.md → slot pre-fill (client-side, no server needed) ──
      if (entry.kind === "markdown") {
        const text = await file.text().catch(() => "");
        const parsed = text ? parseDesignMd(text, slotTemplate) : null;
        designMdIdRef.current = entry.id;
        onDesignMdText?.(text || null);
        if (parsed) {
          onDesignMd?.(parsed);
          finish(entry, { warning: undefined });
        } else {
          finish(entry, { warning: "Couldn't parse DESIGN.md directives — kept as reference context." });
        }
        continue;
      }

      // ── Storage persistence (bucket + RLS per DESIGN §6 — SQL FIRST) ──
      if (!supabase) {
        finish(entry, { warning: "Supabase isn't configured — file kept for this session only." });
        continue;
      }
      if (!user) {
        finish(entry, { warning: "Sign in to persist uploads — file kept for this session only." });
        continue;
      }
      try {
        const path = storagePathFor(user.id, file.name);
        const { error: uploadError } = await supabase.storage
          .from("context-uploads")
          .upload(path, file);
        if (uploadError) {
          finish(entry, {
            warning:
              "Storage bucket 'context-uploads' isn't ready — run the §6 SQL, or the file stays session-only.",
          });
        } else {
          finish(entry, { storagePath: path });
        }
      } catch {
        finish(entry, {
          warning: "Upload to storage failed — file kept for this session only.",
        });
      }
    }
  };

  const finish = (entry: ContextFile, patch: Partial<ContextFile>) => {
    setFiles((current) => {
      const next = current.map((f) =>
        f.id === entry.id ? { ...f, ...patch, status: "ready" as const } : f,
      );
      onFilesChange?.(next);
      return next;
    });
  };

  const fmtSize = (bytes: number) =>
    bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`;

  return (
    <div className="glass-card p-5 space-y-3">
      <h3 className="font-jakarta text-sm font-bold text-lum-text-primary">Context Folder</h3>
      <p className="text-[11px] text-lum-text-muted leading-relaxed">
        Upload listing photos, floor plans, brand guides or a DESIGN.md spec —
        they ride along as reference context for generation. Images can also
        become the canvas base; videos and PDFs stay context-only (never a
        canvas base).
      </p>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (e.dataTransfer.files.length) {
            addFiles(e.dataTransfer.files).catch((err) =>
              setError(err instanceof Error ? err.message : "Failed to upload files.")
            );
          }
        }}
        className={`rounded-xl border-2 border-dashed px-4 py-6 text-center transition-colors ${
          dragging
            ? "border-lum-primary bg-lum-primary/10"
            : "border-lum-border-glass bg-lum-surface/30"
        }`}
      >
        <button
          onClick={() => inputRef.current?.click()}
          className="px-4 py-2 rounded-lg lum-gradient-btn text-sm font-semibold"
        >
          Upload Files
        </button>
        <p className="mt-2 text-[11px] text-lum-text-muted">
          or drag &amp; drop · image, video, PDF, DESIGN.md · 25 MB max
        </p>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={ACCEPT}
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) {
              addFiles(e.target.files).catch((err) =>
                setError(err instanceof Error ? err.message : "Failed to upload files.")
              );
            }
            e.target.value = "";
          }}
        />
      </div>

      {error && <p className="text-xs text-lum-error">{error}</p>}

      {files.length > 0 && (
        <ul className="space-y-2">
          {files.map((f) => (
            <li
              key={f.id}
              className="flex items-center gap-2 rounded-lg border border-lum-border-glass bg-lum-surface/40 px-3 py-2"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-medium text-lum-text-primary">
                  {f.name}
                  {f.status === "uploading" && (
                    <span className="ml-2 text-lum-text-muted">uploading…</span>
                  )}
                </span>
                <span className="block text-[10px] uppercase tracking-wider text-lum-text-muted">
                  {KIND_LABELS[f.kind]} · {fmtSize(f.size)}
                  {f.storagePath ? " · stored" : ""}
                </span>
                {f.warning && (
                  <span className="block text-[10px] text-amber-300/90">{f.warning}</span>
                )}
              </span>
              <button
                onClick={() => removeFile(f.id)}
                aria-label={`Remove ${f.name}`}
                className="px-2 py-1 rounded text-lum-text-muted hover:text-lum-error hover:bg-lum-surface/60 text-xs font-semibold"
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
