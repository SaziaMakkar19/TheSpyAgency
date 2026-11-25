"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DEFAULT_SLOT_TEMPLATE } from "@/lib/render/text-slots";
import { getTemplate } from "@/lib/render/templates";
import {
  POSTER_COLOURS,
  POSTER_MOTIFS,
  POSTER_NAVY,
  backgroundPrompt,
  suggestMotif,
} from "@/lib/render/poster";
import { createGalleryPost, queuePublishJob } from "@/lib/data/publish-post";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import {
  ContextFolder,
  imageFileToDataUrl,
  type ContextFile,
} from "./ContextFolder";
import { ExportSuccessCard } from "./ExportSuccessCard";

/**
 * ComposerStudio — the two-layer Co-Op composer (DESIGN §4 + addendum
 * §2/§5/§7.3).
 *
 * Workflow mirrors the campaign model:
 *   1. Pick a listing (MLS #) → verified specs + 3 AI copy variations —
 *      OR skip the listing and upload an image: custom-base mode (§2)
 *      renders the photo + copy + brand strip with NO MLS® claims.
 *   2. Choose an angle (lifestyle / value / feature) — fills editable fields
 *   3. Edit hook / headline / CTA and agent branding
 *   4. Drag the copy block on the preview to position it (server clamps to
 *      the safe band — credits/header can never be covered)
 *   5. Export → §5 pipeline: flatten server-side into the Post Folder →
 *      create the Post (opt-out checkbox controls gallery visibility) →
 *      queue the scheduler row
 *
 * §4 additions:
 *   1. Context Folder between the listing picker and the Locked Layer box —
 *      an uploaded image can REPLACE the listing photo as the base layer.
 *   2. Photo carousel — hover prev/next arrows step every Bridge photo; the
 *      selected photo becomes the base layer. (lookupListing previously
 *      returned only the first photo; the brief now carries the full array.)
 *   3. "AI Copy Variations" is now "Locked Layer" with TEMPLATES | PROMPT
 *      tabs — PROMPT regenerates the 3-angle variations from a free prompt.
 *   4. Export copy updated; post-live agent notification is a code comment
 *      only (Resend lead-mail pattern from Session 4.6 is the template).
 *
 * §7.3 — the TEMPLATES tab carries "Poster — Lifestyle": deterministic text
 * slots over an AI line-art background (motif auto-suggested from the
 * listing's city, overridable; §7.2 contract). Locked slots auto-fill from
 * Bridge; the agent edits headline/bullets/CTA.
 *
 * Previews whose base is a data URL (uploads, poster backgrounds) go through
 * POST compose with preview:true — too long for a GET query string.
 */

interface ListingSpecs {
  mlsNo: string;
  address: string;
  city: string;
  price: number;
  beds: number;
  baths: number;
  interiorSqft: number | null;
  propertyType: string;
  status: string;
  photos: string[];
}

interface CopyVariation {
  angle: "lifestyle" | "value" | "feature";
  hook: string;
  headline: string;
  cta: string;
}

interface ExportState {
  imageUrl: string | null;
  postId: string | null;
  published: boolean;
}

const TEMPLATES = [
  { id: "feed-4x5", label: "Feed 4:5", ratio: "4/5" },
  { id: "feed-1x1", label: "Square 1:1", ratio: "1/1" },
  { id: "story-9x16", label: "Story 9:16", ratio: "9/16" },
  { id: "wide-16x9", label: "Wide 16:9", ratio: "16/9" },
] as const;

/** §7.3 — the Poster template option in the TEMPLATES tab. */
const POSTER_TEMPLATE_ID = "poster-lifestyle";

const Y_MIN = 0.18;
const Y_MAX = 0.62;
const GHOST_HEIGHT_FRAC = 0.28; // approx. copy block height on canvas

const ANGLE_LABELS: Record<string, string> = {
  lifestyle: "Lifestyle",
  value: "Value",
  feature: "Feature",
};

export function ComposerStudio() {
  // ── Listing + copy state ──
  const [mlsInput, setMlsInput] = useState("");
  const [specs, setSpecs] = useState<ListingSpecs | null>(null);
  const [variations, setVariations] = useState<CopyVariation[]>([]);
  const [selectedAngle, setSelectedAngle] = useState<string | null>(null);
  const [aiGenerated, setAiGenerated] = useState(false);
  const [loadingListing, setLoadingListing] = useState(false);

  // ── Base layer: listing photo carousel or a Context Folder upload (§4.1/4.2) ──
  const [photoIndex, setPhotoIndex] = useState(0);
  const [contextFiles, setContextFiles] = useState<ContextFile[]>([]);
  const [uploadedBase, setUploadedBase] = useState<{ name: string; dataUrl: string } | null>(null);
  const [preparingBase, setPreparingBase] = useState(false);

  // ── Locked Layer tabs (§4.3) ──
  const [lockedTab, setLockedTab] = useState<"templates" | "prompt">("templates");
  const [copyPrompt, setCopyPrompt] = useState("");
  const [generatingCopy, setGeneratingCopy] = useState(false);

  // ── Editable participant layer ──
  const [hook, setHook] = useState("");
  const [headline, setHeadline] = useState("");
  const [cta, setCta] = useState("");
  const [y, setY] = useState(0.35);
  const [template, setTemplate] = useState<string>("feed-4x5");

  // ── §7.3 Poster state ──
  const [posterMotif, setPosterMotif] = useState<string>("urban abstract");
  const [customMotif, setCustomMotif] = useState("");
  const [posterColourId, setPosterColourId] = useState<string>("navy");
  const [posterBullets, setPosterBullets] = useState(""); // one per line, max 3
  const [posterBgBusy, setPosterBgBusy] = useState(false);
  const [posterBgFallback, setPosterBgFallback] = useState(false);
  // §7.2 — backgrounds cache per (motif, colour) so repeated posts in one
  // region don't re-burn tokens. In-session client-side for now; a cache
  // table ships later.
  const posterBgCacheRef = useRef(new Map<string, { dataUrl: string; model: string | null }>());

  // ── Agent branding (pre-onboarding: manual; will hydrate from profile) ──
  const [brandName, setBrandName] = useState("");
  const [brandBrokerage, setBrandBrokerage] = useState("");
  const [brandPhone, setBrandPhone] = useState("");
  const [brandEmail, setBrandEmail] = useState("");
  const [brandAccent, setBrandAccent] = useState("#d4af6a");

  // ── Preview + export ──
  const [previewSrc, setPreviewSrc] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportResult, setExportResult] = useState<ExportState | null>(null);
  const [queueWarning, setQueueWarning] = useState<string | null>(null);
  const [optOut, setOptOut] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [landingUrl, setLandingUrl] = useState<string | null>(null);
  const [linking, setLinking] = useState(false);

  const previewBoxRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const regenCounter = useRef(0);
  const previewReqRef = useRef(0);

  const posterMode = template === POSTER_TEMPLATE_ID;
  const tpl = TEMPLATES.find((t) => t.id === template) ?? TEMPLATES[0];
  const previewRatio = posterMode ? "4/5" : tpl.ratio;
  const posterColourHex =
    POSTER_COLOURS.find((c) => c.id === posterColourId)?.value ?? POSTER_NAVY;
  const effectiveColourHex =
    posterColourId === "accent" ? brandAccent : posterColourHex;

  // §4.2 — the chosen carousel photo, or §4.1 — the uploaded base layer.
  const listingPhoto = specs?.photos[photoIndex] ?? null;
  const basePhoto = uploadedBase?.dataUrl ?? listingPhoto;

  const parsedBullets = useMemo(
    () =>
      posterBullets
        .split(/\r?\n/)
        .map((b) => b.trim())
        .filter(Boolean)
        .slice(0, 3),
    [posterBullets],
  );

  const resolvedMotif = () =>
    (posterMotif === "custom" ? customMotif.trim() : posterMotif) ||
    "urban abstract";

  const brandPayload = useCallback(
    () => ({
      displayName: brandName || "Agent",
      brokerage: brandBrokerage || null,
      phone: brandPhone || null,
      email: brandEmail || null,
      accentColor: brandAccent,
    }),
    [brandName, brandBrokerage, brandPhone, brandEmail, brandAccent],
  );

  // §7.2 — generate (or reuse) the poster background for the current
  // (motif, colour). Failure → flat colour (deterministic fallback).
  const ensurePosterBg = useCallback(async (): Promise<{
    dataUrl: string | null;
    model: string | null;
  }> => {
    const key = `${resolvedMotif()}|${effectiveColourHex}`;
    const cached = posterBgCacheRef.current.get(key);
    if (cached) return cached;
    setPosterBgBusy(true);
    try {
      const res = await fetch("/api/render/ai-generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: backgroundPrompt(resolvedMotif(), effectiveColourHex),
          aspectRatio: "4:5",
          background: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Background failed (${res.status})`);
      const entry = {
        dataUrl: data.imageDataUrl as string,
        model: typeof data.model === "string" ? data.model : null,
      };
      posterBgCacheRef.current.set(key, entry);
      setPosterBgFallback(false);
      return entry;
    } catch {
      setPosterBgFallback(true);
      return { dataUrl: null, model: null };
    } finally {
      setPosterBgBusy(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [posterMotif, customMotif, effectiveColourHex]);

  // ── Preview ──
  const buildPreviewUrl = useCallback(() => {
    if (!specs) return null;
    const p = new URLSearchParams({
      mls: specs.mlsNo,
      template,
      hook,
      headline,
      cta,
      y: y.toFixed(2),
      raw: "1",
      cb: String(++regenCounter.current),
    });
    if (basePhoto) p.set("photo", basePhoto);
    if (brandName) p.set("name", brandName);
    if (brandBrokerage) p.set("brokerage", brandBrokerage);
    if (brandPhone) p.set("phone", brandPhone);
    if (brandEmail) p.set("email", brandEmail);
    if (brandAccent) p.set("accent", brandAccent);
    return `/api/render/compose?${p.toString()}`;
  }, [specs, template, hook, headline, cta, y, basePhoto, brandName, brandBrokerage, brandPhone, brandEmail, brandAccent]);

  const regenerate = useCallback(async () => {
    if (!headline.trim()) return;
    const req = ++previewReqRef.current;

    // Poster mode: deterministic slots over the AI/flat background (§7.3).
    if (posterMode) {
      if (!specs) return;
      setPreviewLoading(true);
      const bg = await ensurePosterBg();
      try {
        const res = await fetch("/api/render/compose", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mlsNo: specs.mlsNo,
            templateId: "feed-4x5",
            poster: {
              headline,
              bullets: parsedBullets,
              cta,
              backgroundColor: effectiveColourHex,
              backgroundImage: bg.dataUrl,
            },
            participant: brandPayload(),
            preview: true,
          }),
        });
        const data = await res.json();
        if (req !== previewReqRef.current) return;
        if (!res.ok) throw new Error(data.error || `Preview failed (${res.status})`);
        setPreviewSrc(data.imageDataUrl);
      } catch (e) {
        if (req === previewReqRef.current) {
          setError(e instanceof Error ? e.message : "Preview render failed.");
        }
      } finally {
        if (req === previewReqRef.current) setPreviewLoading(false);
      }
      return;
    }

    // Data-URL bases (Context Folder upload) go through POST preview — the
    // string is too long for a GET query. With a listing loaded this is the
    // locked-layer render with the uploaded photo override; without one it's
    // the §2 custom-base mode ("Custom upload" header, no MLS® claims).
    if (uploadedBase) {
      setPreviewLoading(true);
      try {
        const res = await fetch("/api/render/compose", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...(specs ? { mlsNo: specs.mlsNo } : {}),
            templateId: template,
            photo: uploadedBase.dataUrl,
            hook,
            headline,
            cta,
            copyBlockOffset: y,
            participant: brandPayload(),
            preview: true,
          }),
        });
        const data = await res.json();
        if (req !== previewReqRef.current) return;
        if (!res.ok) throw new Error(data.error || `Preview failed (${res.status})`);
        setPreviewSrc(data.imageDataUrl);
      } catch (e) {
        if (req === previewReqRef.current) {
          setError(e instanceof Error ? e.message : "Preview render failed.");
        }
      } finally {
        if (req === previewReqRef.current) setPreviewLoading(false);
      }
      return;
    }

    // Listing photos: the GET stream (short URLs).
    const url = buildPreviewUrl();
    if (!url) return;
    setPreviewLoading(true);
    setPreviewSrc(url);
  }, [specs, uploadedBase, posterMode, headline, hook, cta, y, template, parsedBullets, effectiveColourHex, ensurePosterBg, brandPayload, buildPreviewUrl]);

  // Debounced regeneration on any editable change.
  useEffect(() => {
    if ((!specs && !uploadedBase) || !headline.trim()) return;
    const t = setTimeout(() => {
      void regenerate();
    }, 700);
    return () => clearTimeout(t);
  }, [regenerate, specs, uploadedBase, headline]);

  // ── Listing picker ──
  const loadListing = async () => {
    const mls = mlsInput.trim() || "sample";
    setLoadingListing(true);
    setError(null);
    setExportResult(null);
    try {
      const res = await fetch(`/api/render/copy?mls=${encodeURIComponent(mls)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Lookup failed (${res.status})`);
      setSpecs(data.specs);
      setVariations(data.variations);
      setAiGenerated(data.ai);
      setPhotoIndex(0); // §4.2 — new listing starts at its first photo
      setPosterMotif(suggestMotif(data.specs?.city)); // §7.2 motif auto-suggest
      const first = data.variations[0];
      if (first) {
        setSelectedAngle(first.angle);
        setHook(first.hook);
        setHeadline(first.headline);
        setCta(first.cta);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lookup failed");
      setSpecs(null);
    } finally {
      setLoadingListing(false);
    }
  };

  const chooseVariation = (v: CopyVariation) => {
    setSelectedAngle(v.angle);
    setHook(v.hook);
    setHeadline(v.headline);
    setCta(v.cta);
  };

  // ── §4.3 PROMPT tab — regenerate variations from a free prompt ──
  const generateFromPrompt = async () => {
    if (!specs || !copyPrompt.trim()) return;
    setGeneratingCopy(true);
    setError(null);
    try {
      const res = await fetch("/api/render/copy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mlsNo: specs.mlsNo, prompt: copyPrompt.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Generation failed (${res.status})`);
      setVariations(data.variations);
      setAiGenerated(data.ai);
      const first = data.variations[0];
      if (first) chooseVariation(first);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Generation failed");
    } finally {
      setGeneratingCopy(false);
    }
  };

  // ── §4.1 — an uploaded image replaces the listing photo as the base layer ──
  // (Named apply* — a use* name reads as a hook to the linter.)
  const applyUploadedAsBase = async (file: ContextFile) => {
    if (file.kind !== "image") return;
    setPreparingBase(true);
    setError(null);
    try {
      setUploadedBase({ name: file.name, dataUrl: await imageFileToDataUrl(file.file) });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not prepare the upload.");
    } finally {
      setPreparingBase(false);
    }
  };

  // ── Drag-to-position ──
  const yFromPointer = (clientY: number) => {
    const box = previewBoxRef.current;
    if (!box) return;
    const rect = box.getBoundingClientRect();
    const frac = (clientY - rect.top) / rect.height - GHOST_HEIGHT_FRAC / 2;
    setY(Math.min(Math.max(frac, Y_MIN), Y_MAX));
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    setDragging(true);
    yFromPointer(e.clientY);
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragging) yFromPointer(e.clientY);
  };
  const onPointerUp = () => {
    if (dragging) {
      setDragging(false);
      void regenerate(); // final render at drop position (server re-clamps)
    }
  };

  // ── Landing link ──
  const createLink = async () => {
    if (!specs) return;
    setLinking(true);
    setError(null);
    try {
      const res = await fetch("/api/landing/links", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ listingNo: specs.mlsNo }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Link failed (${res.status})`);
      setLandingUrl(data.url);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Link creation failed");
    } finally {
      setLinking(false);
    }
  };

  // ── §5 — Export Final Post: render & store → create the Post → queue. ──
  const exportPost = async () => {
    if ((!specs && !uploadedBase) || !headline.trim()) return;
    if (posterMode && !specs) return;
    setExporting(true);
    setError(null);
    setExportResult(null);
    setQueueWarning(null);
    try {
      const supabase = getSupabaseBrowser();
      if (!supabase) throw new Error("Supabase is not configured — the Composer runs in demo mode.");
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) throw new Error("Sign in to export your post.");

      // 1. Render & store — flatten server-side into the Post Folder.
      let body: Record<string, unknown>;
      let backgroundModel: string | null = null;
      if (posterMode) {
        const bg = await ensurePosterBg();
        backgroundModel = bg.model;
        body = {
          mlsNo: specs!.mlsNo,
          templateId: "feed-4x5",
          poster: {
            headline,
            bullets: parsedBullets,
            cta,
            backgroundColor: effectiveColourHex,
            backgroundImage: bg.dataUrl,
          },
          participant: brandPayload(),
          postFolder: true,
        };
      } else if (uploadedBase) {
        body = {
          ...(specs ? { mlsNo: specs.mlsNo } : {}), // no MLS → §2 custom-base
          templateId: template,
          photo: uploadedBase.dataUrl,
          hook,
          headline,
          cta,
          copyBlockOffset: y,
          participant: brandPayload(),
          postFolder: true,
        };
      } else {
        body = {
          mlsNo: specs!.mlsNo,
          templateId: template,
          photo: basePhoto,
          hook,
          headline,
          cta,
          copyBlockOffset: y,
          participant: brandPayload(),
          postFolder: true,
        };
      }
      const res = await fetch("/api/render/compose", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const rendered = await res.json();
      if (!res.ok) throw new Error(rendered.error || `Export failed (${res.status})`);

      // 2. Create the Post. ai_model names what produced the pixels — the
      // composer is deterministic unless the poster background was AI.
      const { post: created, error: postError } = await createGalleryPost({
        userId: user.id,
        title: headline.trim(),
        prompt:
          copyPrompt.trim() ||
          (specs
            ? `Co-op Composer render — MLS® #${specs.mlsNo}`
            : "Co-op Composer render — custom upload"),
        aiModel: backgroundModel ?? "deterministic-compose",
        stylePreset: posterMode ? "Lifestyle Poster" : `Co-op ${tpl.label}`,
        aspectRatio: posterMode ? "4:5" : getTemplate(template).aspect,
        imageUrl: rendered.publicUrl ?? null,
        isPublished: !optOut,
        // Feature Sheet / Open House purpose variants ship with the
        // dashboard-consolidation session (addendum §9).
        purpose: "social_post",
        agentName: brandName || null,
        brokerage: brandBrokerage || null,
        price: specs?.price ?? null,
        address: specs ? `${specs.address}, ${specs.city}` : null,
        listingNo: specs?.mlsNo ?? null,
      });
      if (postError || !created) {
        throw new Error(`Render stored, but creating the Post failed: ${postError}`);
      }

      // 3. Queue for the scheduler (Postiz deferred — rows wait).
      const { error: queueError } = await queuePublishJob({
        userId: user.id,
        postId: created.id,
      });
      if (queueError) setQueueWarning(queueError);

      setExportResult({
        imageUrl: rendered.publicUrl ?? null,
        postId: created.id,
        published: !optOut,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Export failed");
    } finally {
      setExporting(false);
    }
  };

  const inputCls =
    "w-full rounded-lg bg-lum-surface/60 border border-lum-border-glass px-3 py-2 text-sm text-lum-text-primary placeholder:text-lum-text-muted focus:outline-none focus:border-lum-primary";
  const labelCls =
    "block text-[11px] font-semibold uppercase tracking-[0.12em] text-lum-text-muted mb-1.5";

  const uploadedImages = contextFiles.filter((f) => f.kind === "image" && f.status === "ready");
  const canCompose = Boolean(specs || uploadedBase);

  return (
    <div className="grid lg:grid-cols-5 gap-6">
      {/* ── Preview canvas ── */}
      <div className="lg:col-span-3 space-y-4">
        <div className="glass-card p-4">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-lum-text-muted">
              Live Composite Preview
            </span>
            <span className="flex items-center gap-1.5 px-2 py-1 rounded bg-lum-tertiary/15 text-lum-tertiary-bright text-[10px] font-semibold uppercase tracking-wider">
              🔒 Locked layer protected
            </span>
          </div>

          <div
            ref={previewBoxRef}
            className="group relative w-full overflow-hidden rounded-lg border border-lum-border-glass bg-lum-void"
            style={{ aspectRatio: previewRatio }}
          >
            {previewSrc ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={previewSrc}
                alt="Composite preview"
                className="absolute inset-0 w-full h-full object-cover"
                onLoad={() => setPreviewLoading(false)}
                onError={() => {
                  setPreviewLoading(false);
                  setError("Preview render failed — check the listing and fields.");
                }}
              />
            ) : (
              <div className="absolute inset-0 flex items-center justify-center text-lum-text-muted text-sm px-8 text-center">
                Load a listing by MLS® number — or upload an image in the
                Context Folder to compose over your own photo.
              </div>
            )}

            {/* Drag ghost — marks where the copy block sits; drag vertically.
                (Poster slots are fixed — no drag in poster mode.) */}
            {canCompose && !posterMode && (
              <div
                className={`absolute inset-x-0 cursor-ns-resize touch-none select-none transition-colors ${
                  dragging ? "bg-lum-primary/10" : "bg-transparent hover:bg-lum-primary/5"
                }`}
                style={{
                  top: `${y * 100}%`,
                  height: `${GHOST_HEIGHT_FRAC * 100}%`,
                }}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                title="Drag to position the copy block"
              >
                <div
                  className={`absolute inset-x-2 inset-y-1 rounded-lg border-2 border-dashed transition-opacity ${
                    dragging ? "border-lum-primary opacity-100" : "border-lum-primary/50 opacity-0 hover:opacity-100"
                  }`}
                >
                  <span className="absolute -top-3 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded bg-lum-primary text-lum-void text-[10px] font-bold uppercase tracking-wider whitespace-nowrap">
                    ⇕ Drag copy block
                  </span>
                </div>
              </div>
            )}

            {/* §4.2 — photo carousel: hover prev/next arrows step every Bridge
                photo; the selected photo becomes the base layer. Hidden while
                an uploaded image is the base. */}
            {specs && !uploadedBase && (specs.photos.length > 1 || photoIndex > 0) && (
              <>
                <button
                  onClick={() => setPhotoIndex((i) => Math.max(0, i - 1))}
                  disabled={photoIndex === 0}
                  aria-label="Previous photo"
                  className="absolute left-2 top-1/2 -translate-y-1/2 h-10 w-10 rounded-full border border-white/20 bg-black/50 text-white/90 backdrop-blur-md transition-opacity disabled:opacity-0 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 hover:bg-black/70"
                >
                  ‹
                </button>
                <button
                  onClick={() =>
                    setPhotoIndex((i) => Math.min(specs.photos.length - 1, i + 1))
                  }
                  disabled={photoIndex >= specs.photos.length - 1}
                  aria-label="Next photo"
                  className="absolute right-2 top-1/2 -translate-y-1/2 h-10 w-10 rounded-full border border-white/20 bg-black/50 text-white/90 backdrop-blur-md transition-opacity disabled:opacity-0 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 hover:bg-black/70"
                >
                  ›
                </button>
                <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded bg-black/50 backdrop-blur text-[10px] font-medium text-white/70">
                  {photoIndex + 1} / {specs.photos.length}
                </span>
              </>
            )}

            {previewLoading && previewSrc && (
              <div className="absolute inset-0 flex items-center justify-center bg-lum-void/40">
                <span className="text-xs text-white/80 animate-pulse">Rendering…</span>
              </div>
            )}
          </div>

          {/* Base-layer indicator (§4.1/4.2 + §2 custom-base) */}
          {(specs || uploadedBase) && (
            <p className="mt-2 text-[11px] text-lum-text-muted">
              Base layer:{" "}
              {uploadedBase ? (
                <>
                  uploaded image <span className="text-lum-text-primary">{uploadedBase.name}</span>
                  <button
                    onClick={() => setUploadedBase(null)}
                    className="ml-2 text-lum-primary-bright hover:underline"
                  >
                    {specs ? "back to listing photos" : "remove"}
                  </button>
                </>
              ) : specs && specs.photos.length > 0 ? (
                <>
                  listing photo {photoIndex + 1} of {specs.photos.length}
                </>
              ) : (
                "listing photo"
              )}
              {!specs && uploadedBase && (
                <span className="ml-2 text-lum-text-muted">
                  · custom-base mode — no MLS® claims, header reads
                  &quot;Custom upload&quot;
                </span>
              )}
            </p>
          )}

          {/* Position slider (fine control) */}
          {canCompose && !posterMode && (
            <label className="block mt-3">
              <span className="flex justify-between text-[11px] font-semibold uppercase tracking-[0.08em] text-lum-on-surface-variant mb-1.5">
                Copy block position{" "}
                <span className="text-lum-primary-bright">{Math.round(y * 100)}%</span>
              </span>
              <input
                type="range"
                min={Y_MIN}
                max={Y_MAX}
                step={0.01}
                value={y}
                onChange={(e) => setY(Number(e.target.value))}
                className="w-full accent-lum-primary"
              />
            </label>
          )}

          <p className="mt-2 text-[11px] text-lum-text-muted">
            The header, credit strip and MLS® badge are the locked compliance
            layer — the server clamps your block so it can never cover them.
          </p>
        </div>

        {/* ── Copy editor ── */}
        <div className="glass-card p-5 space-y-4">
          <h3 className="font-jakarta text-sm font-bold text-lum-text-primary">
            Participant Layer — Editable Copy
          </h3>
          {!posterMode && (
            <div>
              <label className={labelCls}>Hook (kicker line)</label>
              <input className={inputCls} value={hook} onChange={(e) => setHook(e.target.value)}
                placeholder="e.g. Just listed in Cambie Village" maxLength={60} />
            </div>
          )}
          <div>
            <label className={labelCls}>Headline (required)</label>
            <textarea className={`${inputCls} resize-none`} rows={2} value={headline}
              onChange={(e) => setHeadline(e.target.value)}
              placeholder="Your main marketing line" maxLength={90} />
          </div>
          {posterMode && (
            <div>
              <label className={labelCls}>Feature bullets (up to 3, one per line)</label>
              <textarea className={`${inputCls} resize-none`} rows={3} value={posterBullets}
                onChange={(e) => setPosterBullets(e.target.value)}
                placeholder={"Morning light on the north shore\nLock-off suite\nWalk to the village"} />
            </div>
          )}
          <div>
            <label className={labelCls}>Call to action</label>
            <input className={inputCls} value={cta} onChange={(e) => setCta(e.target.value)}
              placeholder="e.g. Book a private tour" maxLength={40} />
          </div>
        </div>
      </div>

      {/* ── Right rail: picker, context folder, locked layer, brand, export ── */}
      <div className="lg:col-span-2 space-y-5">
        {/* Listing picker */}
        <div className="glass-card p-5 space-y-3">
          <h3 className="font-jakarta text-sm font-bold text-lum-text-primary">
            Listing
          </h3>
          <div className="flex gap-2">
            <input
              className={inputCls}
              value={mlsInput}
              onChange={(e) => setMlsInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && loadListing()}
              placeholder="MLS® # e.g. R3184362"
            />
            <button
              onClick={loadListing}
              disabled={loadingListing}
              className="px-4 py-2 rounded-lg lum-gradient-btn text-sm font-semibold whitespace-nowrap disabled:opacity-50"
            >
              {loadingListing ? "Loading…" : "Load"}
            </button>
          </div>
          {specs && (
            <div className="text-xs text-lum-text-muted space-y-1 pt-1">
              <p className="text-lum-text-primary font-semibold">
                {specs.address}, {specs.city}
              </p>
              <p>
                ${specs.price.toLocaleString()} · {specs.beds} bed · {specs.baths} bath
                {specs.interiorSqft ? ` · ${specs.interiorSqft.toLocaleString()} sqft` : ""}
              </p>
              <p className="uppercase tracking-wider text-[10px]">
                {specs.propertyType} · MLS® #{specs.mlsNo}
              </p>
            </div>
          )}
          {!specs && (
            <p className="text-[11px] text-lum-text-muted">
              No listing? Upload an image below and compose over it — the
              header reads &quot;Custom upload&quot; and nothing is claimed
              that isn&apos;t in your data.
            </p>
          )}
          {error && <p className="text-xs text-lum-error">{error}</p>}
        </div>

        {/* §4.1 — Context Folder between the picker and the Locked Layer */}
        <div className="space-y-2">
          <ContextFolder slotTemplate={DEFAULT_SLOT_TEMPLATE} onFilesChange={setContextFiles} />
          {uploadedImages.length > 0 && (
            <div className="glass-card p-3 space-y-2">
              {uploadedImages.map((f) => {
                const active = uploadedBase?.name === f.name;
                return (
                  <div key={f.id} className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 truncate text-xs text-lum-text-muted">
                      {f.name}
                    </span>
                    <button
                      onClick={() => (active ? setUploadedBase(null) : applyUploadedAsBase(f))}
                      disabled={preparingBase}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors ${
                        active
                          ? "bg-lum-primary text-lum-void border-lum-primary"
                          : "border-lum-border-glass text-lum-text-muted hover:text-lum-text-primary hover:border-lum-primary/50"
                      } disabled:opacity-50`}
                    >
                      {preparingBase ? "Preparing…" : active ? "Base layer ✓" : "Use as base layer"}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* §4.3 — "Locked Layer": TEMPLATES | PROMPT */}
        <div className="glass-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-jakarta text-sm font-bold text-lum-text-primary">
              Locked Layer
            </h3>
            <div className="inline-flex rounded-lg border border-lum-border-glass bg-lum-surface/40 p-0.5 gap-0.5">
              {(
                [
                  { id: "templates", label: "Templates" },
                  { id: "prompt", label: "Prompt" },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  onClick={() => setLockedTab(t.id)}
                  className={`px-3 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                    lockedTab === t.id
                      ? "bg-lum-primary text-lum-void"
                      : "text-lum-text-muted hover:text-lum-text-primary"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {lockedTab === "templates" ? (
            <div className="space-y-2">
              {/* The four default locked-layer templates + §7.3 "Poster —
                  Lifestyle". Listing-agent-approved template sets arrive with
                  the approval workflow — future session (DESIGN §4.3). */}
              <div className="flex flex-wrap gap-2">
                {TEMPLATES.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => setTemplate(t.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                      template === t.id
                        ? "bg-lum-primary text-lum-void border-lum-primary"
                        : "bg-lum-surface/60 text-lum-text-muted border-lum-border-glass hover:text-lum-text-primary"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
                <button
                  onClick={() => setTemplate(POSTER_TEMPLATE_ID)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                    posterMode
                      ? "bg-lum-primary text-lum-void border-lum-primary"
                      : "bg-lum-surface/60 text-lum-text-muted border-lum-border-glass hover:text-lum-text-primary"
                  }`}
                >
                  Poster — Lifestyle
                </button>
              </div>

              {posterMode ? (
                <div className="space-y-3 pt-1">
                  {!specs && (
                    <p className="text-[11px] text-amber-300/90">
                      Load a listing first — the Poster&apos;s locked slots
                      (address, price, specs, MLS® compliance) auto-fill from
                      Bridge.
                    </p>
                  )}
                  <div>
                    <span className="block text-[10px] font-semibold uppercase tracking-wider text-lum-text-muted mb-1.5">
                      Background motif
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {[...POSTER_MOTIFS, "custom"].map((m) => (
                        <button
                          key={m}
                          onClick={() => setPosterMotif(m)}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-semibold capitalize border transition-colors ${
                            posterMotif === m
                              ? "bg-lum-primary text-lum-void border-lum-primary"
                              : "bg-lum-surface/60 text-lum-text-muted border-lum-border-glass hover:text-lum-text-primary"
                          }`}
                        >
                          {m}
                        </button>
                      ))}
                    </div>
                    {posterMotif === "custom" && (
                      <input
                        className={`${inputCls} mt-2`}
                        value={customMotif}
                        onChange={(e) => setCustomMotif(e.target.value)}
                        placeholder="e.g. coastal cliffs, harbour marina"
                        maxLength={60}
                      />
                    )}
                    {specs && (
                      <p className="mt-1 text-[10px] text-lum-text-muted">
                        Auto-suggested from {specs.city} — override anytime.
                      </p>
                    )}
                  </div>
                  <div>
                    <span className="block text-[10px] font-semibold uppercase tracking-wider text-lum-text-muted mb-1.5">
                      Background colour
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {POSTER_COLOURS.map((c) => (
                        <button
                          key={c.id}
                          onClick={() => setPosterColourId(c.id)}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors ${
                            posterColourId === c.id
                              ? "bg-lum-primary text-lum-void border-lum-primary"
                              : "bg-lum-surface/60 text-lum-text-muted border-lum-border-glass hover:text-lum-text-primary"
                          }`}
                        >
                          {c.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <p className="text-[11px] text-lum-text-muted">
                    {posterBgBusy
                      ? "Painting the line-art background…"
                      : posterBgFallback
                      ? "AI background unavailable — flat colour used instead."
                      : "AI line-art background, cached per motif + colour this session. Every word stays a deterministic slot — nothing is baked into AI pixels."}
                  </p>
                </div>
              ) : (
                <p className="text-[11px] text-lum-text-muted">
                  The locked compliance layer (header, credits, MLS® badge) renders
                  in whichever format fits the placement.
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <label className={labelCls}>Direction for the generator</label>
                <textarea
                  className={`${inputCls} resize-none`}
                  rows={3}
                  value={copyPrompt}
                  onChange={(e) => setCopyPrompt(e.target.value)}
                  placeholder="e.g. Play up the morning light and the lock-off suite…"
                  maxLength={500}
                />
              </div>
              <button
                onClick={generateFromPrompt}
                disabled={!specs || !copyPrompt.trim() || generatingCopy}
                className="w-full px-4 py-2.5 rounded-lg lum-gradient-btn text-sm font-semibold disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {generatingCopy ? "Generating…" : "Generate AI Prompt"}
              </button>

              {/* The 3-angle generator output — picking one fills the fields. */}
              {variations.map((v) => (
                <button
                  key={v.angle}
                  onClick={() => chooseVariation(v)}
                  className={`w-full text-left rounded-lg border p-3 transition-colors ${
                    selectedAngle === v.angle
                      ? "border-lum-primary bg-lum-primary/10"
                      : "border-lum-border-glass bg-lum-surface/40 hover:border-lum-primary/50"
                  }`}
                >
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-lum-primary-bright mb-1">
                    {ANGLE_LABELS[v.angle] ?? v.angle} angle
                    {aiGenerated ? "" : " · template"}
                  </span>
                  <span className="block text-[11px] uppercase tracking-wider text-lum-text-muted">
                    {v.hook}
                  </span>
                  <span className="block text-sm font-semibold text-lum-text-primary">
                    {v.headline}
                  </span>
                  <span className="block text-xs text-lum-text-muted mt-1">→ {v.cta}</span>
                </button>
              ))}
              {variations.length > 0 && (
                <p className="text-[11px] text-lum-text-muted">
                  Pick an angle, then make it yours — every field stays editable.
                </p>
              )}
            </div>
          )}
        </div>

        {/* Agent branding */}
        <div className="glass-card p-5 space-y-3">
          <h3 className="font-jakarta text-sm font-bold text-lum-text-primary">
            Your Branding
          </h3>
          <input className={inputCls} value={brandName} onChange={(e) => setBrandName(e.target.value)} placeholder="Your name" />
          <input className={inputCls} value={brandBrokerage} onChange={(e) => setBrandBrokerage(e.target.value)} placeholder="Your brokerage" />
          <div className="grid grid-cols-2 gap-2">
            <input className={inputCls} value={brandPhone} onChange={(e) => setBrandPhone(e.target.value)} placeholder="Phone" />
            <input className={inputCls} value={brandEmail} onChange={(e) => setBrandEmail(e.target.value)} placeholder="Email" />
          </div>
          <label className="flex items-center gap-3">
            <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-lum-text-muted">
              Accent
            </span>
            <input
              type="color"
              value={brandAccent}
              onChange={(e) => setBrandAccent(e.target.value)}
              className="w-9 h-9 rounded cursor-pointer bg-transparent border border-lum-border-glass"
            />
            <span className="text-xs text-lum-text-muted">{brandAccent}</span>
          </label>
          <p className="text-[11px] text-lum-text-muted">
            Agent onboarding will pre-fill this from your verified profile —
            including headshot and logo once uploaded.
          </p>
        </div>

        {/* Export — §5 pipeline */}
        <div className="glass-card p-5 space-y-3">
          {/* TODO(owner) [OPEN]: the owner's notes end mid-sentence at the
              export section — "There should be a second …". Possibly a second
              export option or preview. Left un-built per DESIGN §4.6; revisit
              when confirmed. */}
          {/* Post-live agent notification (export description promises it):
              not built yet — when the post goes live, email the agent via the
              Resend lead-mail pattern from Session 4.6 (fire-and-forget after
              the status flip, replyTo set, skip silently when disarmed). */}
          <button
            onClick={exportPost}
            disabled={(!canCompose && !posterMode) || (posterMode && !specs) || !headline.trim() || exporting}
            className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl lum-gradient-btn text-sm font-semibold disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {exporting ? "Flattening layers…" : "Export Final Post"}
          </button>
          {/* Opt-OUT checkbox — checked = hidden from the gallery (§5). */}
          <label className="flex items-start gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={optOut}
              onChange={(e) => setOptOut(e.target.checked)}
              className="mt-0.5 accent-lum-primary"
            />
            <span className="text-[11px] text-lum-text-muted">
              Don&apos;t show in the Real Estate Post Gallery — work in progress
            </span>
          </label>
          {exportResult && (
            <ExportSuccessCard
              imageUrl={exportResult.imageUrl}
              postId={exportResult.postId}
              published={exportResult.published}
              queueWarning={queueWarning}
              landingCta={
                specs ? (
                  <div className="space-y-2 pt-1 border-t border-lum-border-glass">
                    {landingUrl ? (
                      <p className="text-[11px] text-lum-tertiary-bright break-all">
                        ✓ Landing link live:{" "}
                        <a href={landingUrl} target="_blank" rel="noreferrer" className="underline">
                          {landingUrl}
                        </a>
                      </p>
                    ) : (
                      <button
                        onClick={createLink}
                        disabled={linking}
                        className="text-[11px] font-semibold text-lum-primary-bright hover:underline disabled:opacity-50"
                      >
                        {linking ? "Creating…" : "Create a co-branded landing link for this listing"}
                      </button>
                    )}
                  </div>
                ) : undefined
              }
            />
          )}
          <p className="text-[11px] text-lum-text-muted text-center">
            Export flattens the layers, renders server-side and stores the Post
            in the dashboard folder — ready for campaign scheduling. Agents
            will be notified when the Post has gone live.
          </p>
        </div>

        {/* Landing link — §4.5: unchanged */}
        <div className="glass-card p-5 space-y-3">
          <h3 className="font-jakarta text-sm font-bold text-lum-text-primary">
            Co-Branded Landing Page
          </h3>
          <p className="text-[11px] text-lum-text-muted">
            Every post links to a page carrying <em>your</em> branding. Leads
            from it are attributed to you — not the listing brokerage.
          </p>
          <button
            onClick={createLink}
            disabled={!specs || linking}
            className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-lum-surface/60 border border-lum-border-glass text-sm font-semibold text-lum-text-primary hover:border-lum-primary disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {linking ? "Creating…" : "Create Landing Link"}
          </button>
          {landingUrl && (
            <div className="space-y-2">
              <p className="text-xs text-lum-tertiary-bright text-center">
                ✓ Your link is live
              </p>
              <div className="flex gap-2">
                <input
                  readOnly
                  value={landingUrl}
                  onFocus={(e) => e.target.select()}
                  className="flex-1 rounded-lg bg-lum-surface/60 border border-lum-border-glass px-3 py-2 text-xs text-lum-text-primary"
                />
                <button
                  onClick={() => navigator.clipboard.writeText(landingUrl)}
                  className="px-3 py-2 rounded-lg lum-gradient-btn text-xs font-semibold"
                >
                  Copy
                </button>
              </div>
              <a
                href={landingUrl}
                target="_blank"
                rel="noreferrer"
                className="block text-center text-xs text-lum-primary-bright underline"
              >
                Preview your page
              </a>
              <a
                href="/leads"
                className="block text-center text-xs text-lum-primary-bright underline"
              >
                View your leads inbox
              </a>
            </div>
          )}
          <p className="text-[11px] text-lum-text-muted text-center">
            Paste this link into your social posts for now — it will auto-attach
            when campaign publishing goes live.
          </p>
        </div>
      </div>
    </div>
  );
}
