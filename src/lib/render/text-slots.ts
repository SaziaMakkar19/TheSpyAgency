/**
 * Text overlay slots — the AI Lab / REmix canvas text model (DESIGN §3.4).
 *
 * Templates declare NAMED text slots (kicker/headline/subline/cta + four
 * corners) with position + safe-band constraints. Agents edit slot CONTENT
 * and pick from CURATED style tokens only — sizes, theme-safe colours,
 * weight, case, alignment. No free font-family pickers (brand consistency +
 * no-slop policy).
 *
 * The 8-zone layout the owner sketched is one template's slot arrangement;
 * more templates arrive with the listing-agent approval workflow (future
 * session). Slot clamping/overlap is enforced at render time, same as
 * copyBlockOffset — the render pipeline that bakes slots into the image is
 * Phase C; until then these positions drive the live canvas preview.
 *
 * Client-safe module — no server-only imports (locked-layer pulls sharp).
 */
import type { CSSProperties } from "react";
import { DEFAULT_ACCENT } from "./participant";

export type SlotSize = "sm" | "md" | "lg";
export type SlotWeight = "regular" | "bold" | "extrabold";
export type SlotCase = "as-typed" | "upper";
export type SlotAlign = "left" | "center" | "right";

export interface TextSlotStyle {
  size: SlotSize;
  /** Colour token id — see SLOT_COLORS. */
  color: string;
  weight: SlotWeight;
  transform: SlotCase;
  align: SlotAlign;
}

export interface TextSlotValue {
  content: string;
  style: TextSlotStyle;
}

export interface TextSlotDef {
  id: string;
  label: string;
  /** Canvas anchor zone. */
  zone: "corner-tl" | "corner-tr" | "corner-bl" | "corner-br" | "middle";
  /** Anchor point as canvas fractions (0–1). */
  anchor: { x: number; y: number };
  /** Vertical band the slot may occupy at render time (fractions) — the
   *  server clamps into this band exactly like copyBlockOffset, so text
   *  can never cover the locked header or credit strip. */
  safeBand: { top: number; bottom: number };
  maxLength: number;
  multiline: boolean;
  placeholder: string;
  defaults: TextSlotValue;
}

export interface TextSlotTemplate {
  id: string;
  label: string;
  slots: TextSlotDef[];
}

/* ── Curated style tokens (no free-form values) ─────────────────────── */

export const SLOT_SIZES: Record<SlotSize, { label: string; px: number }> = {
  sm: { label: "Small", px: 11 },
  md: { label: "Medium", px: 15 },
  lg: { label: "Large", px: 22 },
};

/** Theme-safe swatches — incl. the brand accent. */
export const SLOT_COLORS: Record<string, { label: string; value: string }> = {
  white: { label: "White", value: "#ffffff" },
  soft: { label: "Soft white", value: "rgba(255,255,255,0.75)" },
  gold: { label: "Brand accent", value: DEFAULT_ACCENT },
  violet: { label: "Signal violet", value: "#a078ff" },
  mint: { label: "Verified mint", value: "#4edea3" },
};

export const SLOT_WEIGHTS: Record<SlotWeight, { label: string; css: number }> = {
  regular: { label: "Regular", css: 400 },
  bold: { label: "Bold", css: 700 },
  extrabold: { label: "Extrabold", css: 800 },
};

/* ── Default template — the 8-zone arrangement (DESIGN §3.4) ────────── */

export const DEFAULT_SLOT_TEMPLATE: TextSlotTemplate = {
  id: "campaign-8zone",
  label: "Campaign 8-Zone",
  slots: [
    {
      id: "kicker",
      label: "Kicker",
      zone: "middle",
      anchor: { x: 0.5, y: 0.3 },
      safeBand: { top: 0.18, bottom: 0.62 },
      maxLength: 40,
      multiline: false,
      placeholder: "e.g. JUST LISTED",
      defaults: {
        content: "",
        style: { size: "sm", color: "gold", weight: "bold", transform: "upper", align: "center" },
      },
    },
    {
      id: "headline",
      label: "Headline",
      zone: "middle",
      anchor: { x: 0.5, y: 0.38 },
      safeBand: { top: 0.18, bottom: 0.62 },
      maxLength: 90,
      multiline: true,
      placeholder: "Your main line",
      defaults: {
        content: "",
        style: { size: "lg", color: "white", weight: "extrabold", transform: "as-typed", align: "center" },
      },
    },
    {
      id: "subline",
      label: "Subline",
      zone: "middle",
      anchor: { x: 0.5, y: 0.48 },
      safeBand: { top: 0.18, bottom: 0.62 },
      maxLength: 60,
      multiline: false,
      placeholder: "e.g. 4 bed · 3 bath · 2,400 sqft",
      defaults: {
        content: "",
        style: { size: "md", color: "soft", weight: "regular", transform: "as-typed", align: "center" },
      },
    },
    {
      id: "cta",
      label: "Call to action",
      zone: "middle",
      anchor: { x: 0.5, y: 0.57 },
      safeBand: { top: 0.18, bottom: 0.62 },
      maxLength: 40,
      multiline: false,
      placeholder: "e.g. BOOK A PRIVATE TOUR",
      defaults: {
        content: "",
        style: { size: "sm", color: "violet", weight: "bold", transform: "upper", align: "center" },
      },
    },
    {
      id: "cornerTL",
      label: "Corner — top left",
      zone: "corner-tl",
      anchor: { x: 0.04, y: 0.06 },
      safeBand: { top: 0.02, bottom: 0.16 },
      maxLength: 30,
      multiline: false,
      placeholder: "Small tag",
      defaults: {
        content: "",
        style: { size: "sm", color: "soft", weight: "regular", transform: "as-typed", align: "left" },
      },
    },
    {
      id: "cornerTR",
      label: "Corner — top right",
      zone: "corner-tr",
      anchor: { x: 0.96, y: 0.06 },
      safeBand: { top: 0.02, bottom: 0.16 },
      maxLength: 30,
      multiline: false,
      placeholder: "Small tag",
      defaults: {
        content: "",
        style: { size: "sm", color: "soft", weight: "regular", transform: "as-typed", align: "right" },
      },
    },
    {
      id: "cornerBL",
      label: "Corner — bottom left",
      zone: "corner-bl",
      anchor: { x: 0.04, y: 0.93 },
      safeBand: { top: 0.68, bottom: 0.97 },
      maxLength: 30,
      multiline: false,
      placeholder: "Small tag",
      defaults: {
        content: "",
        style: { size: "sm", color: "soft", weight: "regular", transform: "as-typed", align: "left" },
      },
    },
    {
      id: "cornerBR",
      label: "Corner — bottom right",
      zone: "corner-br",
      anchor: { x: 0.96, y: 0.93 },
      safeBand: { top: 0.68, bottom: 0.97 },
      maxLength: 30,
      multiline: false,
      placeholder: "Small tag",
      defaults: {
        content: "",
        style: { size: "sm", color: "soft", weight: "regular", transform: "as-typed", align: "right" },
      },
    },
  ],
};

export function initSlotValues(template: TextSlotTemplate): Record<string, TextSlotValue> {
  const values: Record<string, TextSlotValue> = {};
  for (const slot of template.slots) {
    values[slot.id] = {
      content: slot.defaults.content,
      style: { ...slot.defaults.style },
    };
  }
  return values;
}

/** Inline styles for the canvas preview (render-time pixels come from the
 *  Phase C pipeline, which re-derives these from the same tokens). */
export function slotPreviewCss(style: TextSlotStyle): CSSProperties {
  return {
    fontSize: SLOT_SIZES[style.size].px,
    fontWeight: SLOT_WEIGHTS[style.weight].css,
    color: SLOT_COLORS[style.color]?.value ?? SLOT_COLORS.white.value,
    textTransform: style.transform === "upper" ? "uppercase" : "none",
    textAlign: style.align,
    letterSpacing: style.transform === "upper" ? "0.14em" : "0.01em",
    textShadow: "0 1px 10px rgba(0,0,0,0.65)",
    lineHeight: 1.25,
  };
}

/** Canvas placement for a slot's anchor zone (fractions → CSS top/left). */
export function slotPositionStyle(zone: TextSlotDef["zone"], x: number, y: number): CSSProperties {
  if (zone === "middle") {
    return {
      left: "50%",
      transform: "translateX(-50%)",
      top: `${y * 100}%`,
      width: "92%",
    };
  }
  return {
    left: `${x * 100}%`,
    top: `${y * 100}%`,
    transform: `translate(${x > 0.5 ? "-100%" : "0"}, ${y > 0.5 ? "-100%" : "0"})`,
    maxWidth: "60%",
  };
}

/* ── DESIGN.md parsing (Context Folder, DESIGN §6) ────────────────────
 * Convention — markdown blocks keyed by slot id:
 *
 *   slot: headline
 *   content: Your line here
 *   size: lg | md | sm
 *   color: white | soft | gold | violet | mint
 *   weight: regular | bold | extrabold
 *   transform: upper | as-typed
 *   align: left | center | right
 *
 * Unknown slot ids or invalid values are collected as warnings; anything
 * unrecognised is ignored. Returns null when no usable block parsed — the
 * caller then treats the file as plain reference context and warns in the
 * UI (per the [OPEN] default in DESIGN §6). */

export interface DesignMdResult {
  slots: Record<string, Partial<TextSlotValue>>;
  warnings: string[];
}

const DESIGN_KEYS = ["content", "size", "color", "weight", "transform", "align"] as const;

export function parseDesignMd(
  markdown: string,
  template: TextSlotTemplate,
): DesignMdResult | null {
  const knownIds = new Set(template.slots.map((s) => s.id));
  const result: DesignMdResult = { slots: {}, warnings: [] };
  let currentSlot: string | null = null;

  const apply = (key: string, raw: string) => {
    if (!currentSlot) return;
    const value = raw.trim();
    const entry = (result.slots[currentSlot] ??= {});
    if (key === "content") {
      entry.content = value;
      return;
    }
    if (key === "size" && value in SLOT_SIZES) entry.style = { ...entry.style, size: value as SlotSize } as TextSlotStyle;
    else if (key === "color" && value in SLOT_COLORS) entry.style = { ...entry.style, color: value } as TextSlotStyle;
    else if (key === "weight" && value in SLOT_WEIGHTS) entry.style = { ...entry.style, weight: value as SlotWeight } as TextSlotStyle;
    else if (key === "transform" && (value === "upper" || value === "as-typed")) entry.style = { ...entry.style, transform: value } as TextSlotStyle;
    else if (key === "align" && (value === "left" || value === "center" || value === "right")) entry.style = { ...entry.style, align: value as SlotAlign } as TextSlotStyle;
    else result.warnings.push(`${currentSlot}: ignored "${key}: ${value}"`);
  };

  for (const rawLine of markdown.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const m = line.match(/^([A-Za-z_-]+)\s*:\s*(.*)$/);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const value = m[2];
    if (key === "slot") {
      const id = value.trim();
      if (knownIds.has(id)) {
        currentSlot = id;
        result.slots[id] ??= {};
      } else {
        result.warnings.push(`unknown slot "${id}" — ignored`);
        currentSlot = null;
      }
      continue;
    }
    if ((DESIGN_KEYS as readonly string[]).includes(key)) apply(key, value);
  }

  // A block counts only if it carried something real.
  const usable = Object.values(result.slots).some(
    (v) => v.content !== undefined || v.style !== undefined,
  );
  if (!usable) return null;
  return result;
}

/** Deterministic render date for the live-listing badge — mirrors
 *  renderDate() in locked-layer.tsx (which is server-only). */
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function renderBadgeDate(): string {
  const d = new Date();
  return `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}
