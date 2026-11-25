"use client";

import { useState } from "react";
import Link from "next/link";
import { STYLE_PRESETS, type Post } from "@/lib/data/posts";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import {
  DEFAULT_SLOT_TEMPLATE,
  initSlotValues,
  slotPositionStyle,
  slotPreviewCss,
  type TextSlotValue,
} from "@/lib/render/text-slots";
import { DEFAULT_TIER_VALUE, resolveTier } from "@/lib/generation/tiers";
import { PromptInput } from "./PromptInput";
import { StylePresetSelector } from "./StylePresetSelector";
import { ModelTierSelector } from "./ModelTierSelector";
import { TextSlotEditor } from "./TextSlotEditor";

interface RemixStudioProps {
  sourcePost?: Post | null;
}

/**
 * RemixStudio — Tab 3 "REmix" (DESIGN §5): reworking a published dossier's
 * prompt into your own render.
 *
 * Entry point: a gallery card / dossier "REmix" action lands here via
 * /studio?source=<postId> (StudioModeSwitch auto-selects this tab).
 * Layout mirrors the AI Lab; REmix-specific pieces per §5:
 *   - source dossier header above the canvas (thumbnail, original agent
 *     credit, "REmixing from →" lineage link to /intel/<id>)
 *   - the original prompt pre-loaded and fully editable (that IS the remix)
 *   - Original | Yours compare toggle on the canvas
 *   - queued rows carry source_post_id — remix lineage the gallery
 *     "Remixed from" chips consume later (Phase C)
 *   - token counter + model tiers shared with the AI Lab
 */
export function RemixStudio({ sourcePost }: RemixStudioProps) {
  const [basePrompt, setBasePrompt] = useState(sourcePost?.prompt ?? "");
  const [preset, setPreset] = useState(sourcePost?.stylePreset ?? STYLE_PRESETS[0]);
  const [aspect, setAspect] = useState<string>(sourcePost?.aspectRatio ?? "4:5");
  const [tierValue, setTierValue] = useState(DEFAULT_TIER_VALUE);
  const [sessionTokens, setSessionTokens] = useState(0);
  const [compare, setCompare] = useState<"original" | "yours">("yours");

  const [slotValues, setSlotValues] = useState<Record<string, TextSlotValue>>(() => {
    const initial = initSlotValues(DEFAULT_SLOT_TEMPLATE);
    if (sourcePost?.title) initial.headline.content = sourcePost.title;
    if (sourcePost?.price) initial.subline.content = sourcePost.price;
    if (sourcePost?.brokerage) initial.kicker.content = sourcePost.brokerage;
    return initial;
  });
  const [selectedSlot, setSelectedSlot] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!sourcePost) {
    return (
      <div className="glass-card p-10 text-center space-y-3">
        <h3 className="font-jakarta text-lg font-bold text-lum-text-primary">
          No dossier selected
        </h3>
        <p className="text-sm text-lum-text-muted max-w-md mx-auto">
          REmix starts from a published post. Browse the Intel gallery and hit
          REmix This Post on any dossier — its prompt pre-loads here, ready
          for your take.
        </p>
        <Link
          href="/intel"
          className="inline-block px-5 py-2.5 rounded-xl lum-gradient-btn text-sm font-semibold"
        >
          Browse Intel
        </Link>
      </div>
    );
  }

  const post = sourcePost;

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
        if (authError || !user) throw new Error("Sign in to queue a REmix.");

        const { error: insertError } = await supabase.from("remixes").insert({
          user_id: user.id,
          // Seed dossier ids aren't uuids — lineage only links real posts.
          source_post_id: /^[0-9a-f-]{36}$/i.test(post.id) ? post.id : null,
          prompt: basePrompt,
          style_preset: preset,
          provider,
          aspect_ratio: aspect,
          headline: slotValues.headline?.content || null,
          status: "queued",
          credits_spent: tier.costTokens,
        });
        if (insertError) throw insertError;
      } else {
        throw new Error("Supabase is not configured — REmix runs in demo mode.");
      }
      setSessionTokens((n) => n + tier.costTokens);
      setSubmitted(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to queue REmix.");
    } finally {
      setSubmitting(false);
    }
  };

  const { tier } = resolveTier(tierValue);
  const gradient = `linear-gradient(160deg, hsl(${post.gradientSeed} 45% 26%), hsl(${(post.gradientSeed + 30) % 360} 55% 14%) 45%, #0b0f17)`;

  return (
    <div className="space-y-6">
      {/* §5 — source dossier header */}
      <div className="glass-card p-4 flex items-center gap-4">
        <div
          className="w-16 h-16 rounded-lg border border-lum-border-glass shrink-0 overflow-hidden relative"
          style={post.imageUrl ? undefined : { background: gradient }}
        >
          {post.imageUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={post.imageUrl} alt="" className="absolute inset-0 w-full h-full object-cover" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-lum-primary-bright">
            Source dossier
          </p>
          <h3 className="font-jakarta text-sm font-bold text-lum-text-primary truncate">
            {post.title}
          </h3>
          <p className="text-[11px] text-lum-text-muted">
            Original agent: {post.agentName}
            {post.brokerage ? ` · ${post.brokerage}` : ""}
          </p>
        </div>
        <Link
          href={`/intel/${post.id}`}
          className="shrink-0 text-xs font-semibold text-lum-primary-bright hover:underline"
        >
          REmixing from →
        </Link>
      </div>

      <div className="grid lg:grid-cols-5 gap-6">
        {/* ── Canvas + slot editor ── */}
        <div className="lg:col-span-3 space-y-4">
          <div className="glass-card p-4">
            <div className="flex items-center justify-between mb-3">
              <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-white">
                Composite Preview
              </span>
              {/* §5 — Original | Yours compare toggle */}
              <div className="inline-flex rounded-lg border border-lum-border-glass bg-lum-surface/40 p-0.5 gap-0.5">
                {(
                  [
                    { id: "original", label: "Original" },
                    { id: "yours", label: "Yours" },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    onClick={() => setCompare(t.id)}
                    className={`px-3 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                      compare === t.id
                        ? "bg-lum-primary text-lum-void"
                        : "text-lum-text-muted hover:text-lum-text-primary"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Base image = source render (gradient placeholder until Phase C) */}
            <div
              className="relative w-full overflow-hidden rounded-lg border border-lum-border-glass"
              style={{
                aspectRatio: aspect.replace(":", "/"),
                background: post.imageUrl ? "#0b0f17" : gradient,
              }}
            >
              {post.imageUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={post.imageUrl}
                  alt="Source render"
                  className="absolute inset-0 w-full h-full object-cover"
                />
              )}

              {compare === "original" ? (
                /* The source render as published — caption mirrors the dossier */
                <div className="absolute inset-x-0 bottom-0 p-5 bg-gradient-to-t from-black/80 via-black/30 to-transparent">
                  <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-lum-tertiary-bright mb-1">
                    {post.brokerage}
                  </p>
                  <h2 className="font-jakarta font-extrabold tracking-tight text-white leading-tight text-xl sm:text-2xl">
                    {post.title}
                  </h2>
                  {post.price && (
                    <p className="mt-1 text-sm font-semibold text-white/80">{post.price}</p>
                  )}
                </div>
              ) : (
                /* Yours — the remixed text zones */
                <>
                  {DEFAULT_SLOT_TEMPLATE.slots.map((slot) => {
                    const value = slotValues[slot.id];
                    if (!value?.content) return null;
                    const selected = slot.id === selectedSlot;
                    return (
                      <div
                        key={slot.id}
                        onClick={() => setSelectedSlot(selected ? null : slot.id)}
                        className={`absolute cursor-pointer rounded px-1.5 py-0.5 ${
                          selected
                            ? "border-2 border-dashed border-lum-primary"
                            : "border-2 border-transparent"
                        }`}
                        style={{ ...slotPositionStyle(slot.zone, slot.anchor.x, slot.anchor.y) }}
                      >
                        <p className="font-jakarta break-words" style={slotPreviewCss(value.style)}>
                          {value.content}
                        </p>
                      </div>
                    );
                  })}
                </>
              )}
            </div>

            <p className="mt-3 text-[11px] text-lum-text-muted">
              {compare === "original"
                ? "The published source render — your canvas starts here."
                : "Your remix — edit the prompt in the rail and the text zones below."}
            </p>
          </div>

          <TextSlotEditor
            template={DEFAULT_SLOT_TEMPLATE}
            values={slotValues}
            onChange={setSlotValues}
            selectedSlot={selectedSlot}
            onSelect={setSelectedSlot}
          />
        </div>

        {/* ── Right rail ── */}
        <div className="lg:col-span-2 space-y-5">
          {/* §5 — the original prompt, pre-loaded and fully editable */}
          <div className="glass-card p-5 space-y-4">
            <PromptInput
              label="Prompt (REmix it — this is the whole point)"
              value={basePrompt}
              onChange={setBasePrompt}
              rows={7}
            />
            <StylePresetSelector
              presets={STYLE_PRESETS}
              selectedPreset={preset}
              onPresetChange={setPreset}
              aspectRatio={aspect}
              onAspectChange={setAspect}
            />
          </div>

          <div className="glass-card p-5 space-y-3">
            <ModelTierSelector value={tierValue} onChange={setTierValue} />
            <button
              onClick={submitRemix}
              disabled={submitting || submitted}
              className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl lum-gradient-btn text-sm font-semibold disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {submitted
                ? "✓ REmix Queued"
                : submitting
                ? "Queueing…"
                : "Generate REmix"}
            </button>
            <p className="text-[11px] text-lum-text-muted text-center">
              Session total: {sessionTokens} {sessionTokens === 1 ? "token" : "tokens"} ·
              this REmix: {tier.costTokens}
            </p>
            {submitted && (
              <p className="text-xs text-lum-tertiary-bright text-center">
                REmix queued with lineage back to the source dossier.
              </p>
            )}
            {error && <p className="text-xs text-lum-error text-center">{error}</p>}
            {!getSupabaseBrowser() && !submitted && (
              <p className="text-[11px] text-lum-text-muted text-center">
                Demo mode — set NEXT_PUBLIC_SUPABASE_URL to persist REmixes.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
