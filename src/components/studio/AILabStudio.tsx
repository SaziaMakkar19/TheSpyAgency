"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { SEED_POSTS, STYLE_PRESETS, type Post } from "@/lib/data/posts";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import {
  DEFAULT_SLOT_TEMPLATE,
  initSlotValues,
  renderBadgeDate,
  slotPositionStyle,
  slotPreviewCss,
  type DesignMdResult,
  type TextSlotValue,
} from "@/lib/render/text-slots";
import { DEFAULT_TIER_VALUE, resolveTier } from "@/lib/generation/tiers";
import { PromptInput } from "./PromptInput";
import { StylePresetSelector } from "./StylePresetSelector";
import { ModelTierSelector } from "./ModelTierSelector";
import { ContextFolder, buildPromptContextBlock, type ContextFile } from "./ContextFolder";
import { TextSlotEditor } from "./TextSlotEditor";

interface AILabStudioProps {
  sourcePost?: Post | null;
}

interface LiveListing {
  mlsNo: string;
  status: string;
  agentName: string;
  brokerage: string | null;
}

/**
 * AILabStudio — Tab 1 "AI Lab" (DESIGN §3): whole-image AI render pipeline,
 * evolved from AIRemixStudio. Creative exploration — renders feed /intel,
 * not co-op campaigns.
 *
 * §3.1  Composite Preview canvas; the old green "MLS Co-Op Compliant" badge
 *       and lock chip are replaced by a live-listing badge (only when the
 *       canvas is backed by a verified Bridge listing) and a "Listed by"
 *       credit chip.
 * §3.2  Right rail: Context Folder → Base Prompt + Style Presets (one box)
 *       → Generate Prompt (tier selector + session token counter)
 *       → Export Final Post.
 * §3.3/§3.4  The parametric tuner is gone; text overlay zones are edited
 *       via the shared TextSlotEditor (template slots + curated tokens).
 * §3.5  Model tiers drive the token counter and credits_spent on insert.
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

  // ── Text overlay zones (§3.4) — seeded from the dossier's own data ──
  const [slotValues, setSlotValues] = useState<Record<string, TextSlotValue>>(() => {
    const initial = initSlotValues(DEFAULT_SLOT_TEMPLATE);
    if (post.title) initial.headline.content = post.title;
    if (post.price) initial.subline.content = post.price;
    if (post.brokerage) initial.kicker.content = post.brokerage;
    return initial;
  });
  const [selectedSlot, setSelectedSlot] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // ── Live listing verification (§3.1) — badge + credits render ONLY
  // when the canvas is backed by a real Bridge listing. ──
  const [live, setLive] = useState<LiveListing | null>(null);
  useEffect(() => {
    const mls = post.listingNo;
    if (!mls) {
      setLive(null);
      return;
    }
    let cancelled = false;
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

  const applyDesignMd = (result: DesignMdResult) => {
    setDesignWarnings(result.warnings);
    setSlotValues((current) => {
      const next = { ...current };
      for (const [id, patch] of Object.entries(result.slots)) {
        const cur = next[id];
        if (!cur) continue;
        next[id] = {
          content: patch.content ?? cur.content,
          style: { ...cur.style, ...(patch.style ?? {}) },
        };
      }
      return next;
    });
  };

  const submitRemix = async () => {
    setSubmitting(true);
    setError(null);
    const supabase = getSupabaseBrowser();
    const { provider, tier } = resolveTier(tierValue);
    try {
      if (supabase) {
        // RLS (remixes_owner_all) requires a signed-in owner on every row.
        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser();
        if (authError || !user) throw new Error("Sign in to queue a render.");

        const { error: insertError } = await supabase.from("remixes").insert({
          user_id: user.id,
          source_post_id: /^[0-9a-f-]{36}$/i.test(post.id) ? post.id : null,
          prompt: basePrompt + buildPromptContextBlock(contextFiles),
          style_preset: preset,
          provider,
          aspect_ratio: aspect,
          headline: slotValues.headline?.content || null,
          status: "queued",
          credits_spent: tier.costTokens,
        });
        if (insertError) throw insertError;
      } else {
        throw new Error("Supabase is not configured — the AI Lab runs in demo mode.");
      }
      setSessionTokens((n) => n + tier.costTokens);
      setSubmitted(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to queue render.");
    } finally {
      setSubmitting(false);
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

          {/* Canvas — purple-blue blended AI shading kept from v4.5 (§3.1) */}
          <div
            className="relative w-full overflow-hidden rounded-lg border border-lum-border-glass"
            style={{
              aspectRatio: aspect.replace(":", "/"),
              background: `linear-gradient(160deg, hsl(${post.gradientSeed} 45% 26%), hsl(${(post.gradientSeed + 30) % 360} 55% 14%) 45%, #0b0f17)`,
            }}
          >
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

            {/* Text overlay zones (§3.4) — template positions + curated styles */}
            {DEFAULT_SLOT_TEMPLATE.slots.map((slot) => {
              const value = slotValues[slot.id];
              if (!value?.content) return null;
              const selected = slot.id === selectedSlot;
              return (
                <div
                  key={slot.id}
                  onClick={() => setSelectedSlot(selected ? null : slot.id)}
                  className={`absolute cursor-pointer rounded px-1.5 py-0.5 ${
                    selected ? "border-2 border-dashed border-lum-primary" : "border-2 border-transparent"
                  }`}
                  style={{ ...slotPositionStyle(slot.zone, slot.anchor.x, slot.anchor.y) }}
                >
                  <p
                    className="font-jakarta break-words"
                    style={slotPreviewCss(value.style)}
                  >
                    {value.content}
                  </p>
                </div>
              );
            })}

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

          <p className="mt-3 text-[11px] text-lum-text-muted">
            Click a text zone on the canvas — or in the editor below — to
            style it. Slot positions are template-safe; the server clamps
            them at render time so locked credits can never be covered.
          </p>
        </div>

        {/* §3.3 — the parametric tuner is replaced by the text-slot editor */}
        <TextSlotEditor
          template={DEFAULT_SLOT_TEMPLATE}
          values={slotValues}
          onChange={setSlotValues}
          selectedSlot={selectedSlot}
          onSelect={setSelectedSlot}
        />
      </div>

      {/* ── Right rail (§3.2, top → bottom) ── */}
      <div className="lg:col-span-2 space-y-5">
        <ContextFolder
          slotTemplate={DEFAULT_SLOT_TEMPLATE}
          onFilesChange={setContextFiles}
          onDesignMd={applyDesignMd}
        />
        {designWarnings.length > 0 && (
          <p className="text-[11px] text-amber-300/90 -mt-3">
            DESIGN.md: {designWarnings.slice(0, 2).join(" · ")}
          </p>
        )}

        {/* §3.2.2 — ONE bounding box: base prompt + style presets */}
        <div className="glass-card p-5 space-y-4">
          <PromptInput
            label="Base Prompt"
            value={basePrompt}
            onChange={setBasePrompt}
            rows={6}
          />
          <StylePresetSelector
            presets={STYLE_PRESETS}
            selectedPreset={preset}
            onPresetChange={setPreset}
            aspectRatio={aspect}
            onAspectChange={setAspect}
          />
        </div>

        {/* §3.2.3 — Generate Prompt + token usage counter */}
        <div className="glass-card p-5 space-y-3">
          <ModelTierSelector value={tierValue} onChange={setTierValue} />
          <button
            onClick={submitRemix}
            disabled={submitting || submitted}
            className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl lum-gradient-btn text-sm font-semibold disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {submitted
              ? "✓ Queued for Generation"
              : submitting
              ? "Queueing…"
              : "Generate Prompt"}
          </button>
          <p className="text-[11px] text-lum-text-muted text-center">
            Session total: {sessionTokens} {sessionTokens === 1 ? "token" : "tokens"} ·
            this generation: {tier.costTokens}
          </p>
          {submitted && (
            <p className="text-xs text-lum-tertiary-bright text-center">
              Render queued. The generation handler deposits it into your
              listing folder.
            </p>
          )}
          {error && <p className="text-xs text-lum-error text-center">{error}</p>}
          {!getSupabaseBrowser() && !submitted && (
            <p className="text-[11px] text-lum-text-muted text-center">
              Demo mode — set NEXT_PUBLIC_SUPABASE_URL to persist renders.
            </p>
          )}
        </div>

        {/* §3.2.4 — Export Final Post. Phase C moves this to flattening the
            finished server-side render into the dashboard folder; until the
            pipeline lands, export queues the render like Generate does. */}
        <div className="glass-card p-5 space-y-3">
          <button
            onClick={submitRemix}
            disabled={submitting || submitted}
            className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-lum-surface/60 border border-lum-border-glass text-sm font-semibold text-lum-text-primary hover:border-lum-primary disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {submitted ? "✓ Stored for Scheduling" : "Export Final Post"}
          </button>
          <p className="text-[11px] text-lum-text-muted text-center">
            Export flattens the layers, renders server-side and stores the
            Post in the dashboard folder — ready for campaign scheduling.
          </p>
        </div>
      </div>
    </div>
  );
}
