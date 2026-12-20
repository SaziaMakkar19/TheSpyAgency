/**
 * Free-form text blocks — the AI Lab / REmix canvas text model (Session 6,
 * HANDOFF-2026-12-05 §6). Replaces the named-slot model ON THIS PATH ONLY:
 * the Co-op composer, slot templates, and locked compliance layer are
 * untouched and remain the campaign path.
 *
 * ONE RENDER PATH (golden rule): the DOM preview in FreeTextEditor and the
 * server export (free-text-layer.tsx, satori → resvg → sharp) must produce
 * identical output. Everything here is limited to what satori can render:
 *   ✓ transform: rotate on the block wrapper
 *   ✓ textShadow (shadow, glow = stacked accent shadows, outline = an
 *     8-directional 1px stack — satori has no text-stroke)
 *   ✓ translucent pill band (background + borderRadius on the wrapper)
 *   ✓ letterSpacing / textAlign / pre-wrap multiline
 *   ✗ forbidden: background-clip:text, CSS filters, blend modes, skew
 *
 * Client-safe module — no server-only imports.
 */
import type { CSSProperties } from "react";
import { SLOT_COLORS } from "./text-slots";

export type FreeTextWeight = 400 | 700 | 800;
export type FreeTextAlign = "left" | "center" | "right";

export interface FreeTextEffects {
  shadow: boolean;
  glow: boolean;
  pill: boolean;
  outline: boolean;
}

export interface FreeTextBlock {
  id: string;
  /** maxLength 120, multiline allowed. */
  content: string;
  /** CENTER of the block, canvas fractions 0–1. */
  x: number;
  y: number;
  /** degrees, clamped −45..45. */
  rotation: number;
  /** Key of FREE_TEXT_FONTS — the satori font family name. */
  fontFamily: string;
  /** px at the 1080px-wide export, clamped 10–96. */
  fontSize: number;
  /** Free hex (#rrggbb) — curated swatches live in SLOT_COLORS. */
  color: string;
  /** Must match a shipped weight file for the family (never fake-bold). */
  weight: FreeTextWeight;
  align: FreeTextAlign;
  effects: FreeTextEffects;
}

export interface FreeTextFontDef {
  key: string;
  label: string;
  /** Satori font-family name — identical to the server font registry. */
  family: string;
  /** File name per available weight, under public/fonts/render/. */
  files: Partial<Record<FreeTextWeight, string>>;
  weights: FreeTextWeight[];
}

/** The 8-font registry (all OFL). `key` === `family` === satori name. */
export const FREE_TEXT_FONTS: FreeTextFontDef[] = [
  {
    key: "Plus Jakarta Sans",
    label: "Plus Jakarta Sans",
    family: "Plus Jakarta Sans",
    files: {
      400: "plus-jakarta-sans-latin-400-normal.woff",
      700: "plus-jakarta-sans-latin-700-normal.woff",
      800: "plus-jakarta-sans-latin-800-normal.woff",
    },
    weights: [400, 700, 800],
  },
  {
    key: "Inter",
    label: "Inter",
    family: "Inter",
    files: { 400: "inter-latin-400-normal.woff" },
    weights: [400],
  },
  {
    key: "Playfair Display",
    label: "Playfair Display (serif)",
    family: "Playfair Display",
    files: {
      400: "playfair-display-latin-400-normal.woff",
      700: "playfair-display-latin-700-normal.woff",
      800: "playfair-display-latin-800-normal.woff",
    },
    weights: [400, 700, 800],
  },
  {
    key: "Montserrat",
    label: "Montserrat",
    family: "Montserrat",
    files: {
      400: "montserrat-latin-400-normal.woff",
      700: "montserrat-latin-700-normal.woff",
      800: "montserrat-latin-800-normal.woff",
    },
    weights: [400, 700, 800],
  },
  {
    key: "Bebas Neue",
    label: "Bebas Neue (condensed)",
    family: "Bebas Neue",
    files: { 400: "bebas-neue-latin-400-normal.woff" },
    weights: [400],
  },
  {
    key: "Oswald",
    label: "Oswald",
    family: "Oswald",
    files: {
      400: "oswald-latin-400-normal.woff",
      700: "oswald-latin-700-normal.woff",
    },
    weights: [400, 700],
  },
  {
    key: "Lora",
    label: "Lora (serif)",
    family: "Lora",
    files: {
      400: "lora-latin-400-normal.woff",
      700: "lora-latin-700-normal.woff",
    },
    weights: [400, 700],
  },
  {
    key: "Great Vibes",
    label: "Great Vibes (script)",
    family: "Great Vibes",
    files: { 400: "great-vibes-latin-400-normal.woff" },
    weights: [400],
  },
];

export function fontDefFor(family: string): FreeTextFontDef {
  return FREE_TEXT_FONTS.find((f) => f.key === family) ?? FREE_TEXT_FONTS[0];
}

export const FREE_TEXT_MAX_CONTENT = 120;
export const FREE_TEXT_MIN_SIZE = 10;
export const FREE_TEXT_MAX_SIZE = 96;
export const FREE_TEXT_MAX_ROTATION = 45;
export const FREE_TEXT_MAX_BLOCKS = 12;

const HEX_RE = /^#[0-9a-fA-F]{6}$/;

export function isValidHexColor(value: string): boolean {
  return HEX_RE.test(value.trim());
}

/** Curated swatches offered next to the free hex picker (SLOT_COLORS). */
export const FREE_TEXT_SWATCHES: Array<{ id: string; label: string; value: string }> =
  Object.entries(SLOT_COLORS).map(([id, c]) => ({ id, label: c.label, value: c.value }));

export function newTextBlock(id: string, content = ""): FreeTextBlock {
  return {
    id,
    content,
    x: 0.5,
    y: 0.5,
    rotation: 0,
    fontFamily: FREE_TEXT_FONTS[0].key,
    fontSize: 42,
    color: "#ffffff",
    weight: 800,
    align: "center",
    effects: { shadow: true, glow: false, pill: false, outline: false },
  };
}

/* ── Clamping — the SAME clamps apply client-side and in the compose
 * route's sanitizer, so preview and export can never disagree. ── */

export function clampRotation(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  return Math.min(FREE_TEXT_MAX_ROTATION, Math.max(-FREE_TEXT_MAX_ROTATION, deg));
}

export function clampFontSize(px: number): number {
  if (!Number.isFinite(px)) return 42;
  return Math.round(Math.min(FREE_TEXT_MAX_SIZE, Math.max(FREE_TEXT_MIN_SIZE, px)));
}

export function clampCenter(frac: number): number {
  if (!Number.isFinite(frac)) return 0.5;
  return Math.min(1, Math.max(0, frac));
}

/** Nearest weight the family actually ships — never fake-bold. */
export function clampWeight(family: string, weight: number): FreeTextWeight {
  const def = fontDefFor(family);
  if ((def.weights as number[]).includes(weight)) return weight as FreeTextWeight;
  return def.weights.reduce((a, b) =>
    Math.abs(b - weight) < Math.abs(a - weight) ? b : a,
  );
}

/* ── Effect CSS — the export contract. free-text-layer.tsx builds the
 * identical values as inline satori styles. ────────────────────────── */

/** 8-directional 1px stack emulating a text stroke (satori has none). */
export function outlineTextShadow(): string {
  const c = "rgba(0,0,0,0.9)";
  return [
    `${c} 1px 0 0`,
    `${c} -1px 0 0`,
    `${c} 0 1px 0`,
    `${c} 0 -1px 0`,
    `${c} 1px 1px 0`,
    `${c} -1px 1px 0`,
    `${c} 1px -1px 0`,
    `${c} -1px -1px 0`,
  ].join(", ");
}

/** Stacked accent-coloured shadows. */
export function glowTextShadow(color: string): string {
  return [`${color} 0 0 8px`, `${color} 0 0 18px`, `${color} 0 0 36px`].join(", ");
}

export function shadowTextShadow(): string {
  return "rgba(0,0,0,0.65) 0 2px 12px";
}

/** Combined text-shadow for every active effect (DOM preview). */
export function combinedTextShadow(block: FreeTextBlock): string | undefined {
  const parts: string[] = [];
  if (block.effects.shadow) parts.push(shadowTextShadow());
  if (block.effects.glow) parts.push(glowTextShadow(block.color));
  if (block.effects.outline) parts.push(outlineTextShadow());
  return parts.length ? parts.join(", ") : undefined;
}

/**
 * Wrapper style (position + rotation + optional pill band). `scale` is
 * previewWidth / 1080 — the same transform the export applies at 1:1.
 */
export function blockWrapperCss(block: FreeTextBlock, scale: number): CSSProperties {
  return {
    position: "absolute",
    left: `${block.x * 100}%`,
    top: `${block.y * 100}%`,
    transform: `translate(-50%, -50%) rotate(${block.rotation}deg)`,
    maxWidth: "92%",
    ...(block.effects.pill
      ? { backgroundColor: "rgba(0,0,0,0.45)", borderRadius: 12 * scale, padding: `${6 * scale}px ${14 * scale}px` }
      : { padding: `${6 * scale}px ${2 * scale}px` }),
  };
}

/** Text style inside the wrapper — mirrors the satori <span> exactly. */
export function blockTextCss(block: FreeTextBlock, scale: number): CSSProperties {
  return {
    fontFamily: `'${fontDefFor(block.fontFamily).family}', sans-serif`,
    fontWeight: block.weight,
    fontSize: block.fontSize * scale,
    color: block.color,
    textAlign: block.align,
    lineHeight: 1.25,
    whiteSpace: "pre-wrap",
    letterSpacing: "0.01em",
    textShadow: combinedTextShadow(block),
  };
}
