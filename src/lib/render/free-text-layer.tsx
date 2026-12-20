/**
 * Free-text layer renderer — the server-side half of the AI Lab's free-form
 * text blocks (Session 6, HANDOFF-2026-12-05 §6).
 *
 * Renders blocks as a transparent overlay PNG at template size (satori →
 * resvg), absolutely positioned at each block's center fraction with
 * translate(-50%,-50%) + rotate. The compose route flattens this over the
 * base + slot layer with sharp, so the export matches the DOM preview
 * pixel-for-pixel (one render path).
 *
 * Effect contract (mirrors src/lib/render/free-text.ts):
 *   shadow → textShadow rgba(0,0,0,.65) 0 2px 12px
 *   glow   → stacked accent-coloured textShadows
 *   pill   → wrapper band background rgba(0,0,0,.45) + borderRadius
 *   outline→ 8-directional 1px textShadow stack (satori has no text-stroke)
 *
 * Server-only (fs fonts + native resvg) — nodejs runtime only.
 */
import satori from "satori";
import { Resvg } from "@resvg/resvg-js";
import type { ReactNode } from "react";
import { loadRenderFonts } from "./fonts";
import {
  clampCenter,
  clampFontSize,
  clampRotation,
  clampWeight,
  combinedTextShadow,
  fontDefFor,
  isValidHexColor,
  type FreeTextBlock,
} from "./free-text";

export const FREE_TEXT_REFERENCE_WIDTH = 1080;

/** Sanitize one raw block (from JSON) into a renderable block — same clamps
 *  as the client. Invalid entries return null. */
export function sanitizeTextBlock(raw: unknown): FreeTextBlock | null {
  if (!raw || typeof raw !== "object") return null;
  const b = raw as Record<string, unknown>;
  const content = typeof b.content === "string" ? b.content.slice(0, 120) : "";
  if (!content.trim()) return null;
  const family = typeof b.fontFamily === "string" && fontDefFor(b.fontFamily).key === b.fontFamily
    ? b.fontFamily
    : "Plus Jakarta Sans";
  const color = typeof b.color === "string" && isValidHexColor(b.color) ? b.color : "#ffffff";
  const weight = clampWeight(family, typeof b.weight === "number" ? b.weight : 800);
  const align = b.align === "left" || b.align === "right" ? b.align : "center";
  const fx = (b.effects ?? {}) as Record<string, unknown>;
  return {
    id: typeof b.id === "string" && b.id ? b.id.slice(0, 40) : Math.random().toString(36).slice(2),
    content,
    x: clampCenter(typeof b.x === "number" ? b.x : 0.5),
    y: clampCenter(typeof b.y === "number" ? b.y : 0.5),
    rotation: clampRotation(typeof b.rotation === "number" ? b.rotation : 0),
    fontFamily: family,
    fontSize: clampFontSize(typeof b.fontSize === "number" ? b.fontSize : 42),
    color,
    weight,
    align,
    effects: {
      shadow: fx.shadow === true,
      glow: fx.glow === true,
      pill: fx.pill === true,
      outline: fx.outline === true,
    },
  };
}

/** Raw JSON (from the request body) → sanitized blocks. Empty → []. */
export function sanitizeTextBlocks(raw: unknown): FreeTextBlock[] {
  if (!Array.isArray(raw)) return [];
  const out: FreeTextBlock[] = [];
  for (const entry of raw.slice(0, 12)) {
    const block = sanitizeTextBlock(entry);
    if (block) out.push(block);
  }
  return out;
}

/**
 * Render the free-text overlay as a transparent PNG at the given size.
 * Blocks are centered at their x/y fractions with rotation; pill bands,
 * shadows, glow and outline follow the export contract above.
 */
export async function renderFreeTextOverlay(
  blocks: FreeTextBlock[],
  width: number,
  height: number,
): Promise<Buffer> {
  if (!blocks.length) return Buffer.alloc(0);

  const scale = width / FREE_TEXT_REFERENCE_WIDTH;
  const fonts = await loadRenderFonts();

  const children: ReactNode[] = blocks.map((block) => {
    const shadow = combinedTextShadow(block);
    const inner = (
      <span
        style={{
          fontFamily: fontDefFor(block.fontFamily).family,
          fontWeight: block.weight,
          fontSize: block.fontSize * scale,
          color: block.color,
          textAlign: block.align,
          lineHeight: 1.25,
          whiteSpace: "pre-wrap",
          letterSpacing: "0.01em",
          ...(shadow ? { textShadow: shadow } : {}),
        }}
      >
        {block.content}
      </span>
    );

    return (
      <div
        key={block.id}
        style={{
          position: "absolute",
          left: block.x * width,
          top: block.y * height,
          transform: `translate(-50%, -50%) rotate(${block.rotation}deg)`,
          maxWidth: 0.92 * width,
          display: "flex",
          ...(block.effects.pill
            ? {
                backgroundColor: "rgba(0,0,0,0.45)",
                borderRadius: 12 * scale,
                padding: `${6 * scale}px ${14 * scale}px`,
              }
            : { padding: `${6 * scale}px ${2 * scale}px` }),
        }}
      >
        {inner}
      </div>
    );
  });

  const markup = (
    <div
      style={{
        width,
        height,
        display: "flex",
        position: "relative",
        backgroundColor: "transparent",
      }}
    >
      {children}
    </div>
  );

  const svg = await satori(markup, { width, height, fonts });
  return new Resvg(svg, {
    fitTo: { mode: "width", value: width },
    background: "rgba(0,0,0,0)",
  })
    .render()
    .asPng();
}
