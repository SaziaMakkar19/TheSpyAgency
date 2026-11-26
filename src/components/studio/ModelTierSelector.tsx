"use client";

import {
  AVAILABLE_TIER_GROUPS,
  MODEL_TIERS,
  resolveTier,
  type ModelTierGroup,
} from "@/lib/generation/tiers";

interface ModelTierSelectorProps {
  /** "provider:tier" value — see tierValue() in tiers.ts. */
  value: string;
  onChange: (value: string) => void;
}

function groupLabelWithRole(group: ModelTierGroup): string {
  if (group.provider === "google-imagen") {
    return `${group.label} (Active Image-to-Image Engine)`;
  }
  if (group.provider === "ideogram") {
    return `${group.label} (429 Quota Fallback Engine)`;
  }
  return `${group.label} (REmix Queue Only)`;
}

/**
 * ModelTierSelector — the AI Lab / REmix model dropdown (DESIGN §3.5).
 * Groups model → quality tier; the resolved tier's placeholder token cost
 * drives the session token counter and credits_spent on the queued remix
 * row.
 *
 * Honest provider architecture:
 * Live image-to-image in AI Lab executes via Google AI (gemini-3.1-flash-lite-image)
 * with Ideogram 429 quota fallback. The dropdown selection configures the
 * token accounting tier and queued execution targets.
 */
export function ModelTierSelector({ value, onChange }: ModelTierSelectorProps) {
  const { provider, tier } = resolveTier(value);
  const group =
    AVAILABLE_TIER_GROUPS.find((g) => g.provider === provider) ??
    MODEL_TIERS.find((g) => g.provider === provider) ??
    MODEL_TIERS[0];

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-[0.08em] text-lum-on-surface-variant">
          AI Model &amp; Tier
        </span>
        <span className="px-2 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider bg-lum-primary/15 text-lum-primary-bright">
          {tier.costTokens} {tier.costTokens === 1 ? "token" : "tokens"}
        </span>
      </div>

      <select
        value={`${group.provider}:${tier.id}`}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-xl bg-lum-surface-high/60 border border-lum-border-glass px-3 py-2.5 text-sm text-lum-text-primary font-medium focus:outline-none focus:ring-2 focus:ring-lum-primary/40"
      >
        {AVAILABLE_TIER_GROUPS.map((g) => (
          <optgroup key={g.provider} label={groupLabelWithRole(g)}>
            {g.tiers.map((t) => (
              <option key={t.id} value={`${g.provider}:${t.id}`}>
                {t.label} — {t.costTokens} {t.costTokens === 1 ? "token" : "tokens"}
              </option>
            ))}
          </optgroup>
        ))}
      </select>

      <div className="space-y-1">
        <p className="text-[11px] text-lum-text-muted leading-relaxed">
          Live image-to-image is executed by{" "}
          <span className="text-lum-text-primary font-medium">Google AI (Gemini 3.1 Flash-Lite Image)</span>
          , with automatic fallback to Ideogram on quota limits.
        </p>
        <p className="text-[11px] text-lum-text-muted/80 leading-relaxed">
          Selected tier ({group.label} · {tier.label}) sets token accounting:{" "}
          <span className="text-lum-text-primary font-medium">
            {tier.costTokens} {tier.costTokens === 1 ? "token" : "tokens"}
          </span>
          .
        </p>
      </div>
    </div>
  );
}
