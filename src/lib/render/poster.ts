/**
 * Poster template data — the "Squamish" typographic poster family
 * (DESIGN addendum §7, owner-approved). Client-safe: no server imports.
 *
 * Architecture decision (owner-approved): the AI generates the DECORATIVE
 * BACKGROUND ONLY — every word on the poster is a deterministic text slot.
 * Never bake text into AI pixels (models garble typography; no-slop policy).
 *
 * Motif auto-suggests from the listing's city/region with a static map +
 * generic fallback; the agent overrides from POSTER_MOTIFS or types custom.
 * Generated backgrounds cache per (motif, colour) — in-session client-side
 * for now (a cache table so regions stop re-burning tokens ships later).
 */

export type PosterMotif = "mountains" | "skyline" | "forest" | "waterfront" | "urban abstract";

export const POSTER_MOTIFS: PosterMotif[] = [
  "mountains",
  "skyline",
  "forest",
  "waterfront",
  "urban abstract",
];

/** Static city/region → motif map. Unknown cities fall back to
 *  "urban abstract" (the generic). Extend as regions onboard. */
const CITY_MOTIFS: Record<string, PosterMotif> = {
  squamish: "mountains",
  whistler: "mountains",
  pemberton: "mountains",
  "north vancouver": "mountains",
  "west vancouver": "mountains",
  vancouver: "skyline",
  burnaby: "skyline",
  "new westminster": "skyline",
  surrey: "skyline",
  kelowna: "waterfront",
  penticton: "waterfront",
  vernon: "waterfront",
  victoria: "waterfront",
  richmond: "waterfront",
  langley: "forest",
  "maple ridge": "forest",
  "port moody": "forest",
  coquitlam: "forest",
  abbotsford: "forest",
};

export function suggestMotif(city: string | null | undefined): PosterMotif {
  const key = (city ?? "").trim().toLowerCase();
  if (!key) return "urban abstract";
  return CITY_MOTIFS[key] ?? "urban abstract";
}

export const POSTER_NAVY = "#143a66";

export interface PosterColourOption {
  id: string;
  label: string;
  /** CSS colour, or null = resolve from the agent's brand accent. */
  value: string | null;
}

export const POSTER_COLOURS: PosterColourOption[] = [
  { id: "navy", label: "Deep navy", value: POSTER_NAVY },
  { id: "accent", label: "Brand accent", value: null },
];

/** §7.2 background generation contract — text-to-image, no text in pixels. */
export function backgroundPrompt(motif: string, colourHex: string): string {
  const colourName =
    colourHex.toLowerCase() === POSTER_NAVY ? "navy blue" : "brand-coloured";
  return (
    `minimalist white line-art illustration of ${motif} on deep ${colourName} ` +
    `background, flat vector style, generous empty space in the middle, ` +
    `no text, no letters, no words, no watermark.`
  );
}

/** Editable poster fields (the deterministic slots the agent controls).
 *  Bridge-sourced slots (address/location/price/specs/compliance) are
 *  passed separately by the caller — see PosterContent in poster-layer. */
export interface PosterEditable {
  headline: string;
  bullets: string[]; // up to 3
  cta: string;
}
