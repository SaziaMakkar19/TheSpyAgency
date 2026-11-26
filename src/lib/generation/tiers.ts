import { GENERATION_PROVIDERS } from "./providers";

/**
 * AI model tiers — the Studio token-cost config.
 *
 * Every generation provider exposes 2–3 quality tiers. Selection drives the
 * session token counter in the Studio UI and `credits_spent` on the queued
 * remix row.
 *
 * TODO(owner): final pricing — the token costs below are PLACEHOLDERS
 * (draft < standard < premium) until the credit packs and Stripe billing
 * are decided. Tune per-provider once real API costs are benchmarked.
 */
export interface ModelTier {
  id: string;
  label: string;
  /** Placeholder token cost per generation. */
  costTokens: number;
}

export interface ModelTierGroup {
  provider: string;
  label: string;
  tiers: ModelTier[];
}

export const MODEL_TIERS: ModelTierGroup[] = [
  {
    provider: "ideogram",
    label: "Ideogram 3.0",
    tiers: [
      { id: "draft", label: "Draft", costTokens: 1 },
      { id: "standard", label: "Standard", costTokens: 2 },
      { id: "premium", label: "Premium", costTokens: 4 },
    ],
  },
  {
    provider: "openai",
    label: "OpenAI Images (gpt-image-1)",
    tiers: [
      { id: "draft", label: "Draft", costTokens: 1 },
      { id: "standard", label: "Standard", costTokens: 3 },
      { id: "premium", label: "Premium", costTokens: 5 },
    ],
  },
  {
    provider: "google-imagen",
    label: "Google AI (Gemini 3.1 Flash-Lite Image)",
    tiers: [
      { id: "draft", label: "Draft", costTokens: 1 },
      { id: "standard", label: "Standard", costTokens: 3 },
      // Future Premium tier: gemini-nano-banana-2.1
      { id: "premium", label: "Premium", costTokens: 5 },
    ],
  },
];

/** Groups whose provider is marked available in the provider registry. */
export const AVAILABLE_TIER_GROUPS: ModelTierGroup[] = MODEL_TIERS.filter((g) =>
  GENERATION_PROVIDERS.some((p) => p.id === g.provider && p.available)
);

/** Stable value stored in component state / passed back: "provider:tier". */
export function tierValue(provider: string, tier: string): string {
  return `${provider}:${tier}`;
}

export interface ResolvedTier {
  provider: string;
  tier: ModelTier;
}

export function resolveTier(value: string | null | undefined): ResolvedTier {
  const [provider, tierId] = (value ?? "").split(":");
  const group = MODEL_TIERS.find((g) => g.provider === provider) ?? MODEL_TIERS[0];
  const tier = group.tiers.find((t) => t.id === tierId) ?? group.tiers[0];
  return { provider: group.provider, tier };
}

export const DEFAULT_TIER_VALUE = tierValue(
  MODEL_TIERS[0].provider,
  MODEL_TIERS[0].tiers[1].id
);
