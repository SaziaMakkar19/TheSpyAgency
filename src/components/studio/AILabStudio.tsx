"use client";

import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { SEED_POSTS, STYLE_PRESETS, type Post } from "@/lib/data/posts";
import { createGalleryPost, queuePublishJob } from "@/lib/data/publish-post";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import {
  DEFAULT_SLOT_TEMPLATE,
  renderBadgeDate,
  SLOT_COLORS,
  type DesignMdResult,
  type TextSlotStyle,
} from "@/lib/render/text-slots";
import {
  newTextBlock,
  type FreeTextBlock,
} from "@/lib/render/free-text";
import { DEFAULT_TIER_VALUE, resolveTier } from "@/lib/generation/tiers";
import { templateIdForAspect } from "@/lib/render/templates";
import {
  POSTER_MOTIFS,
  POSTER_NAVY,
  backgroundPrompt,
  suggestMotif,
} from "@/lib/render/poster";
import { PromptInput } from "./PromptInput";
import { StylePresetSelector } from "./StylePresetSelector";
import { ModelTierSelector } from "./ModelTierSelector";
import {
  ContextFolder,
  buildPromptContextBlock,
  imageFileToDataUrl,
  type ContextFile,
} from "./ContextFolder";
import { FreeTextBlocksLayer, FreeTextInspector } from "./FreeTextEditor";
import { ExportSuccessCard } from "./ExportSuccessCard";

interface AILabStudioProps {
  sourcePost?: Post | null;
}

interface LiveListing {
  mlsNo: string;
  status: string;
  agentName: string;
  brokerage: string | null;
}

interface CanvasBase {
  dataUrl: string;
  source: "upload" | "generated";
  name?: string;
}

const POSTER_PRESET = "Lifestyle Poster";

/**
 * AILabStudio — Tab 1 "AI Lab" (DESIGN §3 + addendum §2/§3/§5/§7.3).
 *
 * §2  Upload-to-canvas: an image uploaded via the Context Folder becomes the
 *     canvas background full-bleed (object-cover) with the text blocks
 *     overlaid — the live WYSIWYG preview. The gradient is the empty state.
 * §3  Generate Prompt is image-to-image: the current canvas base + prompt +
 *     Style Preset (+ DESIGN.md guidelines) → /api/render/ai-generate; the
 *     result REPLACES the canvas base so the agent can iterate. ✨ Suggest
 *     prompt drafts the prompt text via /api/render/suggest-prompt.
 * §7.3 The "Lifestyle Poster" preset drives the poster pipeline free-form:
 *     AI line-art background from a motif (§7.2 contract) + deterministic
 *     text slots — never text baked into pixels.
 * §5  Export Final Post: flatten server-side into the Post Folder → create
 *     the Post (opt-out checkbox controls gallery visibility) → queue the
 *     scheduler row.
 */
export function AILabStudio({ sourcePost }: AILabStudioProps) {
  const searchParams = useSearchParams();
  const sourceId = sourcePost?.id ?? searchParams.get("source");
  const post =
    sourcePost ?? SEED_POSTS.find((p) => p.id === sourceId) ?? SEED_POSTS[0];

  const [basePrompt, setBasePrompt] = useState(post.prompt);
  const [preset, setPreset] = useState(post.stylePreset);
  const [aspect, setAspect] = useState<string>(post.aspectRatio);
  const [tierValue, setTierValue] = useState(DEFAULT_TIER_VALUE);
  const [sessionTokens, setSessionTokens] = useState(0);
  const [contextFiles, setContextFiles] = useState<ContextFile[]>([]);
  const [designWarnings, setDesignWarnings] = useState<string[]>([]);
  const [designMdText, setDesignMdText] = useState<string | null>(null);

  // ── §2 — the canvas base: uploaded or AI-generated image. Gradient only
  // while the canvas is empty. ──
  const [canvasBase, setCanvasBase] = useState<CanvasBase | null>(null);
  const baseFileIdRef = useRef<string | null>(null);
  const dismissedBaseIdsRef = useRef<Set<string>>(new Set());

  // ── §7.3 — Lifestyle Poster preset: motif auto-suggested (generic fallback
  // — no listing city in free-form mode), agent-overridable. Colour is deep
  // navy here; the brand-accent option arrives with profile branding. ──
  const isPosterPreset = preset === POSTER_PRESET;
  const [posterMotif, setPosterMotif] = useState<string>(() =>
    suggestMotif(post.address),
  );
  const [customMotif, setCustomMotif] = useState("");

  const [generating, setGenerating] = useState(false);
  const [suggesting, setSuggesting] = useState(false);
  const [lastGeneratedModel, setLastGeneratedModel] = useState<string | null>(null);

  // ── Session 6 — free-form text blocks (HANDOFF-2026-12-05 §6). Replaces
  // the named-slot model on this path: draggable anywhere, rotatable, font
  // pick from the OFL registry, satori-safe effects only. Blocks persist on
  // the exported Post row so drafts survive reload and re-edit. ──
  const [blocks, setBlocks] = useState<FreeTextBlock[]>(() => {
    if (post.textBlocks?.length) return post.textBlocks;
    // Seed one block from the dossier title, where there is one — the
    // free-form editor starts empty otherwise ("Add text block").
    return post.title ? [newTextBlock(crypto.randomUUID(), post.title)] : [];
  });
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);
  const canvasRef = useRef<HTMLDivElement>(null);

  // ── §5 — export pipeline ──
  const [exporting, setExporting] = useState(false);
  const [exportResult, setExportResult] = useState<{
    imageUrl: string | null;
    postId: string | null;
    published: boolean;
  } | null>(null);
  const [queueWarning, setQueueWarning] = useState<string | null>(null);
  const [optOut, setOptOut] = useState(false);
  const [landingUrl, setLandingUrl] = useState<string | null>(null);
  const [linking, setLinking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // ── Live listing verification (§3.1) — badge + credits render ONLY
  // when the canvas is backed by a real Bridge listing. ──
  const [live, setLive] = useState<LiveListing | null>(null);
  useEffect(() => {
    const mls = post.listingNo;
    let cancelled = false;
    if (!mls) {
      // Deferred — no synchronous setState inside the effect body.
      queueMicrotask(() => {
        if (!cancelled) setLive(null);
      });
      return () => {
        cancelled = true;
      };
    }
    fetch(`/api/render/listing?mls=${encodeURIComponent(mls)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: LiveListing | null) => {
        if (!cancelled) setLive(data?.mlsNo ? data : null);
      })
      .catch(() => {
        if (!cancelled) setLive(null);
      });
    return () => {
      cancelled = true;
    };
  }, [post.listingNo]);

  // §2 — a successful upload ALWAYS lands in the Context Folder (handled
  // there) AND becomes the canvas base (here). Latest image wins;
  // videos/PDFs never become the base.
  const handleFilesChange = (files: ContextFile[]) => {
    setContextFiles(files);
    const newest = [...files]
      .reverse()
      .find((f) => f.kind === "image");
    if (!newest) {
      if (canvasBase?.source === "upload") setCanvasBase(null);
      baseFileIdRef.current = null;
      return;
    }
    if (newest.id === baseFileIdRef.current) return;
    if (dismissedBaseIdsRef.current.has(newest.id)) return;
    baseFileIdRef.current = newest.id;
    imageFileToDataUrl(newest.file)
      .then((dataUrl) =>
        setCanvasBase({ dataUrl, source: "upload", name: newest.name }),
      )
      .catch(() => setError("Could not read the uploaded image."));
  };

  const clearCanvasBase = () => {
    if (canvasBase?.source === "upload" && baseFileIdRef.current) {
      dismissedBaseIdsRef.current.add(baseFileIdRef.current);
    }
    baseFileIdRef.current = null;
    setCanvasBase(null);
  };

  // DESIGN.md slot blocks → free text blocks, one per named zone (upserted
  // by a deterministic id so re-applying the file updates, not duplicates).
  const applyDesignMd = (result: DesignMdResult) => {
    setDesignWarnings(result.warnings);
    setBlocks((current) => {
      const next = [...current];
      for (const [slotId, patch] of Object.entries(result.slots)) {
        const def = DEFAULT_SLOT_TEMPLATE.slots.find((s) => s.id === slotId);
        const content = patch.content?.trim();
        if (!def || !content) continue;
        const id = `design-md-${slotId}`;
        const idx = next.findIndex((b) => b.id === id);
        const style = (patch.style ?? {}) as Partial<TextSlotStyle>;
        const mapped: FreeTextBlock = {
          ...(idx >= 0 ? next[idx] : newTextBlock(id, content)),
          content: content.slice(0, 120),
          x: def.anchor.x,
          y: def.anchor.y,
          fontSize:
            style.size === "sm" ? 21 : style.size === "lg" ? 42 : 29,
          color: SLOT_COLORS[style.color ?? "white"]?.value.startsWith("#")
            ? SLOT_COLORS[style.color ?? "white"].value
            : "#ffffff",
          weight: style.weight === "regular" ? 400 : style.weight === "bold" ? 700 : 800,
          align: style.align === "left" || style.align === "right" ? style.align : "center",
        };
        if (idx >= 0) next[idx] = mapped;
        else next.push(mapped);
      }
      return next;
    });
  };

  const resolvedMotif = () =>
    (posterMotif === "custom" ? customMotif.trim() : posterMotif) ||
    "urban abstract";

  // ── §3 — Generate Prompt: image-to-image (or §7.2 text-to-image poster
  // background). The result replaces the canvas base; failures leave the
  // canvas unchanged. ──
  const generate = async () => {
    const promptText = isPosterPreset
      ? backgroundPrompt(resolvedMotif(), POSTER_NAVY)
      : basePrompt.trim();
    if (!promptText) return;
    setGenerating(true);
    setError(null);
    try {
      const res = await fetch("/api/render/ai-generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageDataUrl:
            !isPosterPreset && canvasBase ? canvasBase.dataUrl : undefined,
          prompt: promptText,
          stylePreset: isPosterPreset ? undefined : preset,
          designMdText: designMdText ?? undefined,
          tier: tierValue,
          aspectRatio: aspect,
          background: isPosterPreset || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Generation failed (${res.status})`);
      setCanvasBase({ dataUrl: data.imageDataUrl, source: "generated" });
      setLastGeneratedModel(typeof data.model === "string" ? data.model : null);
      setSessionTokens(
        (n) => n + (typeof data.tokensCharged === "number" ? data.tokensCharged : tier.costTokens),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Generation failed — the canvas is unchanged.");
    } finally {
      setGenerating(false);
    }
  };

  // ── §3 — "✨ Suggest prompt": gpt-4o-mini drafts/enriches the prompt from
  // the base prompt + preset + Context Folder uploads. ──
  const suggestPrompt = async () => {
    setSuggesting(true);
    setError(null);
    try {
      const res = await fetch("/api/render/suggest-prompt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: basePrompt,
          stylePreset: preset,
          context: contextFiles.filter((f) => f.status === "ready").map((f) => f.name),
          hasBaseImage: !!canvasBase,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Suggest failed (${res.status})`);
      if (data.suggestion) setBasePrompt(String(data.suggestion));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Suggestion failed.");
    } finally {
      setSuggesting(false);
    }
  };

  // ── §5 — Export Final Post: render & store → create the Post → queue the
  // scheduler. Each failure surfaces honestly. ──
  const exportPost = async () => {
    if (!canvasBase) {
      setError("Add an image to the canvas first — upload one via the Context Folder or generate.");
      return;
    }
    setExporting(true);
    setError(null);
    setExportResult(null);
    setQueueWarning(null);
    try {
      const supabase = getSupabaseBrowser();
      if (!supabase) throw new Error("Supabase is not configured — the AI Lab runs in demo mode.");
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) throw new Error("Sign in to export your post.");

      // 1. Render & store — custom-base flatten (§2/§4): the canvas base +
      // text blocks, no listing claims; the "Custom upload" tag is the
      // composer's header stand-in, not wanted on gallery renders.
      const res = await fetch("/api/render/compose", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          photo: canvasBase.dataUrl,
          templateId: templateIdForAspect(aspect),
          textBlocks: blocks,
          noTag: true,
          postFolder: true,
        }),
      });
      const rendered = await res.json();
      if (!res.ok) throw new Error(rendered.error || `Render failed (${res.status})`);

      // 2. Create the Post — ai_model is the model that actually produced
      // the pixels; a plain upload flattened deterministically says so.
      const headline = blocks[0]?.content?.trim().split("\n")[0];
      const { post: created, error: postError } = await createGalleryPost({
        userId: user.id,
        title: headline || "AI Lab render",
        prompt: basePrompt + buildPromptContextBlock(contextFiles),
        aiModel: lastGeneratedModel ?? "deterministic-compose",
        stylePreset: preset,
        aspectRatio: aspect,
        imageUrl: rendered.publicUrl ?? null,
        isPublished: !optOut,
        purpose: "social_post",
        agentName: live?.agentName ?? post.agentName ?? null,
        brokerage: live?.brokerage ?? post.brokerage ?? null,
        listingNo: post.listingNo ?? null,
        textBlocks: blocks,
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
      setError(e instanceof Error ? e.message : "Export failed.");
    } finally {
      setExporting(false);
    }
  };

  // Landing-link CTA on the success card — only with a listing context
  // (the links API is keyed by MLS® number).
  const createLandingLink = async () => {
    if (!post.listingNo) return;
    setLinking(true);
    setError(null);
    try {
      const res = await fetch("/api/landing/links", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ listingNo: post.listingNo }),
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

  const { tier } = resolveTier(tierValue);
  const listedBy = (() => {
    const brokerage = live?.brokerage ?? post.brokerage;
    const agent = live?.agentName ?? post.agentName;
    if (!brokerage && !agent) return null;
    return agent && brokerage !== agent ? `${brokerage} – ${agent}` : brokerage || agent;
  })();
  const isActive = live?.status === "Active";
  const gradient = `linear-gradient(160deg, hsl(${post.gradientSeed} 45% 26%), hsl(${(post.gradientSeed + 30) % 360} 55% 14%) 45%, #0b0f17)`;

  const suggestButton = (
    <button
      type="button"
      onClick={suggestPrompt}
      disabled={suggesting}
      className="px-2 py-1 rounded-md text-[10px] font-semibold border border-lum-border-glass text-lum-primary-bright hover:border-lum-primary/60 disabled:opacity-50"
    >
      {suggesting ? "Drafting…" : "✨ Suggest prompt"}
    </button>
  );

  return (
    <div className="grid lg:grid-cols-5 gap-6">
      {/* ── Canvas (composited layers) ── */}
      <div className="lg:col-span-3 space-y-4">
        <div className="glass-card p-4">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-white">
              Composite Preview
            </span>
          </div>

          {/* §2 — uploaded/generated image IS the canvas; gradient is the
              empty state. Text blocks overlay either way (WYSIWYG). */}
          <div
            ref={canvasRef}
            className="relative w-full overflow-hidden rounded-lg border border-lum-border-glass"
            style={{
              aspectRatio: aspect.replace(":", "/"),
              background: canvasBase ? "#0b0f17" : gradient,
            }}
          >
            {canvasBase ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={canvasBase.dataUrl}
                alt="Canvas base"
                className="absolute inset-0 w-full h-full object-cover"
              />
            ) : (
              <>
                {/* L0: locked MLS geometry layer */}
                <div className="absolute inset-0" aria-hidden>
                  <div
                    className="absolute inset-0 opacity-60"
                    style={{
                      background: `radial-gradient(ellipse 70% 55% at 65% 30%, hsl(${(post.gradientSeed + 20) % 360} 70% 55% / 0.35), transparent 70%)`,
                    }}
                  />
                </div>

                {/* L1: twilight grade layer (blend weight curated per preset) */}
                <div className="absolute inset-0 pointer-events-none opacity-65" aria-hidden>
                  <div className="absolute inset-0 bg-gradient-to-tr from-indigo-900/50 via-transparent to-amber-600/20 mix-blend-soft-light" />
                </div>
              </>
            )}

            {/* Session 6 — free-form text blocks: draggable, rotatable,
                styled in the inspector. The server export renders the same
                model through satori (one render path). */}
            <FreeTextBlocksLayer
              blocks={blocks}
              selectedId={selectedBlockId}
              onSelect={setSelectedBlockId}
              onMove={(id, x, y) =>
                setBlocks((cur) => cur.map((b) => (b.id === id ? { ...b, x, y } : b)))
              }
              canvasRef={canvasRef}
            />

            {/* §3.1 — live-listing badge, top-right of the image. Renders
                ONLY for a verified Bridge listing; otherwise nothing. */}
            {live && post.listingNo && (
              <span
                className="absolute top-3 right-3 px-2 py-1 rounded bg-black/50 backdrop-blur text-[10px] font-medium"
                style={{ color: isActive ? "#4ade80" : "#fbbf24" }}
              >
                ✓ MLS #{post.listingNo} ·{" "}
                {isActive ? "Verified Active" : live.status} · {renderBadgeDate()}
              </span>
            )}

            {/* §3.1 — "Listed by" credit chip replaces the old lock chip */}
            {post.listingNo && listedBy && (
              <span className="absolute top-3 left-3 px-2 py-1 rounded bg-black/50 backdrop-blur text-[10px] font-medium text-white/70">
                Listed by: {listedBy}
              </span>
            )}
          </div>

          {/* Base-layer indicator (§2) */}
          {canvasBase && (
            <p className="mt-2 text-[11px] text-lum-text-muted">
              Canvas base:{" "}
              {canvasBase.source === "upload" ? (
                <>
                  uploaded image{" "}
                  <span className="text-lum-text-primary">{canvasBase.name}</span>
                </>
              ) : (
                "AI-generated image"
              )}
              <button
                onClick={clearCanvasBase}
                className="ml-2 text-lum-primary-bright hover:underline"
              >
                remove
              </button>
            </p>
          )}

          <p className="mt-3 text-[11px] text-lum-text-muted">
            Click a text block on the canvas to select it, drag it anywhere,
            then style it in the editor below — the exported post renders
            exactly what you see.
          </p>
        </div>

        {/* Session 6 — the free-text block editor (replaces the slot tuner) */}
        <FreeTextInspector
          blocks={blocks}
          onChange={setBlocks}
          selectedId={selectedBlockId}
          onSelect={setSelectedBlockId}
        />
      </div>

      {/* ── Right rail (§3.2, top → bottom) ── */}
      <div className="lg:col-span-2 space-y-5">
        <ContextFolder
          slotTemplate={DEFAULT_SLOT_TEMPLATE}
          onFilesChange={handleFilesChange}
          onDesignMd={applyDesignMd}
          onDesignMdText={setDesignMdText}
        />
        {designWarnings.length > 0 && (
          <p className="text-[11px] text-amber-300/90 -mt-3">
            DESIGN.md: {designWarnings.slice(0, 2).join(" · ")}
          </p>
        )}

        {/* §3.2.2 — ONE bounding box: base prompt + style presets. Poster
            preset swaps the prompt for the §7.2 motif contract. */}
        <div className="glass-card p-5 space-y-4">
          {isPosterPreset ? (
            <div className="space-y-2">
              <span className="block text-xs font-semibold uppercase tracking-[0.08em] text-lum-on-surface-variant">
                Poster Background
              </span>
              <div className="flex flex-wrap gap-2">
                {[...POSTER_MOTIFS, "custom"].map((m) => (
                  <button
                    key={m}
                    onClick={() => setPosterMotif(m)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize transition-all ${
                      posterMotif === m
                        ? "lum-gradient-btn shadow-md"
                        : "bg-lum-container text-lum-on-surface-variant border border-lum-border-glass hover:border-lum-border-glow hover:text-lum-text-primary"
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
              {posterMotif === "custom" && (
                <input
                  value={customMotif}
                  onChange={(e) => setCustomMotif(e.target.value)}
                  placeholder="e.g. coastal cliffs, harbour marina"
                  maxLength={60}
                  className="w-full rounded-lg bg-lum-surface/60 border border-lum-border-glass px-3 py-2 text-sm text-lum-text-primary placeholder:text-lum-text-muted focus:outline-none focus:border-lum-primary"
                />
              )}
              <p className="text-[11px] text-lum-text-muted leading-relaxed">
                The background is AI line-art generated from the motif on deep
                navy — every word on the poster comes from the text blocks
                below, never baked into pixels.
              </p>
            </div>
          ) : (
            <PromptInput
              label="Base Prompt"
              value={basePrompt}
              onChange={setBasePrompt}
              rows={6}
              action={suggestButton}
            />
          )}
          <StylePresetSelector
            presets={STYLE_PRESETS}
            selectedPreset={preset}
            onPresetChange={setPreset}
            aspectRatio={aspect}
            onAspectChange={setAspect}
          />
        </div>

        {/* §3.2.3 — Generate Prompt + token usage counter. §3: the result
            replaces the canvas base; generate again to iterate. */}
        <div className="glass-card p-5 space-y-3">
          <ModelTierSelector value={tierValue} onChange={setTierValue} />
          <button
            onClick={generate}
            disabled={generating || (!isPosterPreset && !basePrompt.trim())}
            className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl lum-gradient-btn text-sm font-semibold disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {generating
              ? "Generating…"
              : isPosterPreset
              ? "Generate Background"
              : canvasBase
              ? "Generate Prompt (iterate on canvas)"
              : "Generate Prompt"}
          </button>
          <p className="text-[11px] text-lum-text-muted text-center">
            Session total: {sessionTokens} {sessionTokens === 1 ? "token" : "tokens"} ·
            this generation: {tier.costTokens}
          </p>
          {error && <p className="text-xs text-lum-error text-center">{error}</p>}
          {!getSupabaseBrowser() && (
            <p className="text-[11px] text-lum-text-muted text-center">
              Demo mode — set NEXT_PUBLIC_SUPABASE_URL to persist renders.
            </p>
          )}
        </div>

        {/* §5 — Export Final Post: flatten → Post → scheduler queue. */}
        <div className="glass-card p-5 space-y-3">
          <button
            onClick={exportPost}
            disabled={exporting || !canvasBase}
            className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-lum-surface/60 border border-lum-border-glass text-sm font-semibold text-lum-text-primary hover:border-lum-primary disabled:opacity-50 disabled:cursor-not-allowed"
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
          <p className="text-[11px] text-lum-text-muted text-center">
            Export flattens the layers, renders server-side and stores the
            Post in the dashboard folder — ready for campaign scheduling.
          </p>
          {exportResult && (
            <ExportSuccessCard
              imageUrl={exportResult.imageUrl}
              postId={exportResult.postId}
              published={exportResult.published}
              queueWarning={queueWarning}
              landingCta={
                post.listingNo ? (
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
                        onClick={createLandingLink}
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
        </div>
      </div>
    </div>
  );
}
