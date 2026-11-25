/**
 * Slot layer renderer — the server-side half of the AI Lab's text overlay
 * zones (DESIGN §3.4 + addendum §2/§4).
 *
 * The studio canvas previews slots client-side from the same template data
 * (src/lib/render/text-slots.ts); this module flattens them for real:
 * base image (uploaded or AI-generated) + slot text baked at the template's
 * anchor positions with the SAME curated style tokens, clamped into each
 * slot's safe band so text can never cover locked zones. Output mirrors
 * composePost: composited PNG intermediate + final WebP.
 *
 * Server-only (fs fonts + native resvg/sharp) — nodejs runtime only.
 */
import satori from "satori";
import { Resvg } from "@resvg/resvg-js";
import sharp from "sharp";
import type { ReactNode } from "react";
import { loadRenderFonts } from "./fonts";
import { getTemplate } from "./templates";
import {
  DEFAULT_SLOT_TEMPLATE,
  SLOT_COLORS,
  SLOT_SIZES,
  SLOT_WEIGHTS,
  type TextSlotValue,
} from "./text-slots";

export interface SlottedRenderInput {
  /** Base image bytes (JPEG/PNG/WebP — any sharp-readable buffer). */
  base: Buffer;
  /** Slot id → content + curated style. Empty-content slots are skipped. */
  slots: Record<string, TextSlotValue>;
  /** Top-left tag replacing the locked header's address line
   *  (custom-base mode reads "Custom upload" — addendum §2). */
  tag?: string | null;
}

/** Preview canvas text is tuned for ~560px width; scale tokens up to the
 *  template's real pixel width. */
function scaleFor(width: number): number {
  return (width / 560) * 1.0;
}

/** Clamp a slot's anchor Y into its safe band (fractions → px). */
function clampedTopPx(
  anchorY: number,
  band: { top: number; bottom: number },
  height: number,
): number {
  const y = anchorY * height;
  return Math.min(Math.max(y, band.top * height), band.bottom * height);
}

/**
 * Render the slot overlay as a transparent PNG at template size, then
 * flatten over the cover-cropped base. Returns the composited PNG
 * (lossless intermediate) + WebP.
 */
export async function renderSlottedPost(
  input: SlottedRenderInput,
  templateId?: string,
): Promise<{ png: Buffer; webp: Buffer; width: number; height: number }> {
  const tpl = getTemplate(templateId);
  const { width: w, height: h, fontScale: fs } = tpl;
  const scale = scaleFor(w) * fs;
  const fonts = await loadRenderFonts();

  const basePng = await sharp(input.base)
    .rotate() // respect EXIF orientation from phone uploads
    .resize(w, h, { fit: "cover" })
    .png()
    .toBuffer();

  const children: ReactNode[] = [];

  if (input.tag) {
    children.push(
      <div
        key="__tag"
        style={{
          position: "absolute",
          top: 0.045 * h,
          left: 0.04 * w,
          display: "flex",
          padding: `${6 * scale}px ${12 * scale}px`,
          backgroundColor: "rgba(5,6,12,0.55)",
          borderRadius: 8,
        }}
      >
        <span
          style={{
            fontFamily: "Inter",
            fontWeight: 600,
            fontSize: 11 * scale,
            letterSpacing: 3,
            color: "rgba(255,255,255,0.85)",
          }}
        >
          {input.tag.toUpperCase()}
        </span>
      </div>,
    );
  }

  for (const slot of DEFAULT_SLOT_TEMPLATE.slots) {
    const value = input.slots[slot.id];
    if (!value?.content) continue;
    const { style } = value;
    const color = SLOT_COLORS[style.color]?.value ?? SLOT_COLORS.white.value;
    const sizePx = SLOT_SIZES[style.size].px * scale;
    const weight = SLOT_WEIGHTS[style.weight].css;
    const top = clampedTopPx(slot.anchor.y, slot.safeBand, h);
    const line = slot.multiline ? 1.2 : 1.25;

    const text = (
      <span
        style={{
          fontFamily: "Plus Jakarta Sans",
          fontWeight: weight,
          fontSize: sizePx,
          color,
          textAlign: style.align,
          letterSpacing: style.transform === "upper" ? sizePx * 0.14 : sizePx * 0.02,
          lineHeight: line,
        }}
      >
        {style.transform === "upper" ? value.content.toUpperCase() : value.content}
      </span>
    );

    if (slot.zone === "middle") {
      children.push(
        <div
          key={slot.id}
          style={{
            position: "absolute",
            left: 0.04 * w,
            right: 0.04 * w,
            top,
            display: "flex",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", width: "100%" }}>
            {text}
          </div>
        </div>,
      );
    } else {
      const isRight = slot.anchor.x > 0.5;
      const isBottom = slot.anchor.y > 0.5;
      children.push(
        <div
          key={slot.id}
          style={{
            position: "absolute",
            ...(isRight ? { right: (1 - slot.anchor.x) * w } : { left: slot.anchor.x * w }),
            ...(isBottom ? { bottom: (1 - slot.anchor.y) * h } : { top }),
            display: "flex",
            maxWidth: 0.6 * w,
          }}
        >
          {text}
        </div>,
      );
    }
  }

  const markup = (
    <div
      style={{
        width: w,
        height: h,
        display: "flex",
        position: "relative",
        backgroundColor: "transparent",
      }}
    >
      {children}
    </div>
  );

  const svg = await satori(markup, { width: w, height: h, fonts });
  const overlayPng = new Resvg(svg, {
    fitTo: { mode: "width", value: w },
    background: "rgba(0,0,0,0)",
  })
    .render()
    .asPng();

  const png = await sharp(basePng)
    .composite([{ input: overlayPng, top: 0, left: 0 }])
    .png()
    .toBuffer();
  const webp = await sharp(png).webp({ quality: 88 }).toBuffer();
  return { png, webp, width: w, height: h };
}
