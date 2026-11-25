/**
 * Poster layer renderer — the "Squamish" typographic poster
 * (DESIGN addendum §7). Deterministic text slots over a flat colour or an
 * AI-generated line-art background; NOTHING is baked into AI pixels.
 *
 * Reference anatomy (1008-Edgewater.png):
 *   house ornament → 2-line headline → spaced-caps address → 📍 location
 *   pill → (empty middle band for the line-art) → accent price banner →
 *   bed/bath/area chips → italic feature bullets → white CTA pill →
 *   agent card (headshot + REALTOR® + brokerage + contact) → locked
 *   compliance microtext.
 *
 * Server-only (fs fonts + native resvg/sharp) — nodejs runtime only.
 */
import satori from "satori";
import { Resvg } from "@resvg/resvg-js";
import sharp from "sharp";
import { loadRenderFonts } from "./fonts";
import { getTemplate } from "./templates";
import type { ParticipantBrand } from "./participant";
import type { PosterEditable } from "./poster";

/** Everything the poster needs. Bridge-sourced fields arrive pre-formatted
 *  by the caller (no-slop: nulls are omitted, never invented). */
export interface PosterContent extends PosterEditable {
  address?: string | null;
  location?: string | null;
  price?: number | null;
  beds?: number | null;
  baths?: number | null;
  sqft?: number | null;
  /** LOCKED slot — "MLS® #R… · Listing courtesy of …". Caller-built. */
  compliance?: string | null;
}

export interface PosterRenderInput {
  content: PosterContent;
  brand: ParticipantBrand;
  /** Flat background colour (deep navy default or brand accent). */
  backgroundColor: string;
  /** AI-generated line-art background bytes, when generation succeeded. */
  backgroundImage?: Buffer | null;
}

/* ── Icons (stroke style, inherit color) ────────────────────────────── */

function HouseOrnament({ size, color }: { size: number; color: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 11l9-7 9 7" />
      <path d="M5 10v9h14v-9" />
      <path d="M10 19v-5h4v5" />
    </svg>
  );
}

function PinIcon({ size, color }: { size: number; color: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 21s-7-5.1-7-11a7 7 0 1114 0c0 5.9-7 11-7 11z" />
      <circle cx="12" cy="10" r="2.6" />
    </svg>
  );
}

function PlaneIcon({ size, color }: { size: number; color: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M22 2L11 13" />
      <path d="M22 2l-7 20-4-9-9-4 20-7z" />
    </svg>
  );
}

function BedIcon({ size, color }: { size: number; color: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <path d="M2 20v-8a2 2 0 012-2h16a2 2 0 012 2v8" />
      <path d="M2 20h20" />
      <path d="M6 10V8a2 2 0 012-2h8a2 2 0 012 2v2" />
    </svg>
  );
}

function BathIcon({ size, color }: { size: number; color: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 12h18v2a5 5 0 01-5 5H8a5 5 0 01-5-5v-2z" />
      <path d="M6 12V6a2 2 0 014 0" />
      <path d="M7 19l-1 2 M17 19l1 2" />
    </svg>
  );
}

function AreaIcon({ size, color }: { size: number; color: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <path d="M8 3H5a2 2 0 00-2 2v3 M16 3h3a2 2 0 012 2v3 M21 16v3a2 2 0 01-2 2h-3 M3 16v3a2 2 0 002 2h3" />
    </svg>
  );
}

function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("");
}

function formatPrice(n: number): string {
  return "$" + Math.round(n).toLocaleString("en-US");
}

export async function renderPoster(
  input: PosterRenderInput,
  templateId?: string,
): Promise<{ png: Buffer; webp: Buffer; width: number; height: number }> {
  const tpl = getTemplate(templateId);
  const { width: w, height: h, fontScale: s } = tpl;
  const fonts = await loadRenderFonts();
  const { content, brand } = input;
  const accent = brand.accentColor;

  const white = "#ffffff";
  const soft = "rgba(255,255,255,0.82)";
  const faint = "rgba(255,255,255,0.6)";

  const headshot = brand.headshotUrl ? await fetchDataUri(brand.headshotUrl) : null;

  const chips: Array<{ icon: "bed" | "bath" | "area"; label: string }> = [];
  if (content.beds && content.beds > 0) chips.push({ icon: "bed", label: `${content.beds} Bedrooms` });
  if (content.baths && content.baths > 0) chips.push({ icon: "bath", label: `${content.baths} Bathrooms` });
  if (content.sqft && content.sqft > 0) chips.push({ icon: "area", label: `${content.sqft.toLocaleString("en-US")} sq. ft.` });

  const bullets = (content.bullets ?? []).map((b) => b.trim()).filter(Boolean).slice(0, 3);
  const contact = [brand.phone, brand.email].filter(Boolean).join("   ·   ");

  // ── Background ──
  let basePng: Buffer;
  if (input.backgroundImage) {
    basePng = await sharp(input.backgroundImage)
      .resize(w, h, { fit: "cover" })
      .png()
      .toBuffer();
  } else {
    basePng = await sharp({
      create: { width: w, height: h, channels: 3, background: input.backgroundColor },
    })
      .png()
      .toBuffer();
  }

  const markup = (
    <div
      style={{
        width: w,
        height: h,
        display: "flex",
        position: "relative",
        fontFamily: "Inter",
      }}
    >
      {/* ── Top block: ornament + headline + address + location pill ── */}
      <div
        style={{
          position: "absolute",
          top: 0.185 * h,
          left: 0,
          right: 0,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 26 * s,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 22 * s }}>
          <div style={{ width: 120 * s, height: 2, backgroundColor: soft }} />
          <HouseOrnament size={44 * s} color={soft} />
          <div style={{ width: 120 * s, height: 2, backgroundColor: soft }} />
        </div>
        <span
          style={{
            fontFamily: "Plus Jakarta Sans",
            fontWeight: 800,
            fontSize: 76 * s,
            lineHeight: 1.12,
            color: white,
            textAlign: "center",
            maxWidth: 0.86 * w,
            textTransform: "uppercase",
          }}
        >
          {content.headline}
        </span>
        {content.address && (
          <span
            style={{
              fontFamily: "Inter",
              fontWeight: 400,
              fontSize: 30 * s,
              letterSpacing: 10 * s,
              color: soft,
              textTransform: "uppercase",
              textAlign: "center",
            }}
          >
            {content.address}
          </span>
        )}
        {content.location && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 12 * s,
              padding: `${13 * s}px ${30 * s}px`,
              backgroundColor: white,
              borderRadius: 999,
            }}
          >
            <PinIcon size={28 * s} color={accent} />
            <span
              style={{
                fontFamily: "Inter",
                fontWeight: 600,
                fontSize: 26 * s,
                letterSpacing: 4 * s,
                color: input.backgroundColor,
                textTransform: "uppercase",
              }}
            >
              {content.location}
            </span>
          </div>
        )}
      </div>

      {/* ── Price banner — the visual anchor ── */}
      {content.price != null && content.price > 0 && (
        <div
          style={{
            position: "absolute",
            top: 0.505 * h,
            left: 0,
            right: 0,
            display: "flex",
            justifyContent: "center",
          }}
        >
          <div
            style={{
              display: "flex",
              padding: `${26 * s}px ${64 * s}px`,
              backgroundColor: accent,
              borderRadius: 26 * s,
            }}
          >
            <span
              style={{
                fontFamily: "Plus Jakarta Sans",
                fontWeight: 800,
                fontSize: 68 * s,
                color: white,
              }}
            >
              {formatPrice(content.price)}
            </span>
          </div>
        </div>
      )}

      {/* ── Spec chips (nulls omitted — no-slop) ── */}
      {chips.length > 0 && (
        <div
          style={{
            position: "absolute",
            top: 0.608 * h,
            left: 0,
            right: 0,
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            gap: 30 * s,
          }}
        >
          {chips.map((c, i) => (
            <div key={c.icon} style={{ display: "flex", alignItems: "center", gap: 12 * s }}>
              {i > 0 && <div style={{ width: 2, height: 26 * s, backgroundColor: faint }} />}
              {c.icon === "bed" && <BedIcon size={34 * s} color={soft} />}
              {c.icon === "bath" && <BathIcon size={34 * s} color={soft} />}
              {c.icon === "area" && <AreaIcon size={34 * s} color={soft} />}
              <span style={{ fontFamily: "Inter", fontWeight: 400, fontSize: 27 * s, color: soft }}>
                {c.label}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* ── Feature bullets (italic, "•" separated) ── */}
      {bullets.length > 0 && (
        <div
          style={{
            position: "absolute",
            top: 0.656 * h,
            left: 0.08 * w,
            right: 0.08 * w,
            display: "flex",
            justifyContent: "center",
          }}
        >
          <span
            style={{
              fontFamily: "Inter",
              fontWeight: 400,
              fontStyle: "italic",
              fontSize: 26 * s,
              color: soft,
              textAlign: "center",
            }}
          >
            {bullets.join("   •   ")}
          </span>
        </div>
      )}

      {/* ── CTA pill ── */}
      {content.cta && (
        <div
          style={{
            position: "absolute",
            top: 0.692 * h,
            left: 0,
            right: 0,
            display: "flex",
            justifyContent: "center",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 14 * s,
              padding: `${16 * s}px ${36 * s}px`,
              backgroundColor: white,
              borderRadius: 999,
            }}
          >
            <PlaneIcon size={30 * s} color={accent} />
            <span
              style={{
                fontFamily: "Plus Jakarta Sans",
                fontWeight: 700,
                fontSize: 30 * s,
                color: input.backgroundColor,
              }}
            >
              {content.cta}
            </span>
          </div>
        </div>
      )}

      {/* ── Agent card (Profile / ParticipantBrand, monogram fallback) ── */}
      <div
        style={{
          position: "absolute",
          top: 0.752 * h,
          left: 0,
          right: 0,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 10 * s,
        }}
      >
        {headshot ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={headshot}
            width={130 * s}
            height={130 * s}
            style={{ borderRadius: 999, objectFit: "cover", border: `4px solid ${accent}` }}
            alt=""
          />
        ) : (
          <div
            style={{
              width: 130 * s,
              height: 130 * s,
              borderRadius: 999,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: accent,
            }}
          >
            <span
              style={{
                fontFamily: "Plus Jakarta Sans",
                fontWeight: 800,
                fontSize: 48 * s,
                color: input.backgroundColor,
              }}
            >
              {initialsOf(brand.displayName)}
            </span>
          </div>
        )}
        <span style={{ fontFamily: "Plus Jakarta Sans", fontWeight: 700, fontSize: 32 * s, color: white }}>
          {brand.displayName} <span style={{ color: soft }}>| REALTOR®</span>
        </span>
        {brand.brokerage && (
          <span style={{ fontFamily: "Inter", fontWeight: 600, fontSize: 26 * s, color: soft, textTransform: "uppercase", letterSpacing: 3 * s }}>
            {brand.brokerage}
          </span>
        )}
        {contact && (
          <span style={{ fontFamily: "Inter", fontWeight: 400, fontSize: 23 * s, color: faint }}>
            {contact}
          </span>
        )}
      </div>

      {/* ── Compliance footer — LOCKED slot ── */}
      {content.compliance && (
        <div
          style={{
            position: "absolute",
            bottom: 22 * s,
            left: 0.06 * w,
            right: 0.06 * w,
            display: "flex",
            justifyContent: "center",
          }}
        >
          <span
            style={{
              fontFamily: "Inter",
              fontWeight: 400,
              fontSize: 18 * s,
              color: faint,
              textAlign: "center",
            }}
          >
            {content.compliance}
          </span>
        </div>
      )}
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
  const webp = await sharp(png).webp({ quality: 90 }).toBuffer();
  return { png, webp, width: w, height: h };
}

/** Local data-URI fetch (mirrors locked-layer.fetchAsDataUri without the
 *  server-only import chain). */
async function fetchDataUri(url: string): Promise<string> {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`Headshot fetch failed (${res.status})`);
  const type = res.headers.get("content-type")?.split(";")[0] || "image/jpeg";
  const buf = Buffer.from(await res.arrayBuffer());
  return `data:${type};base64,${buf.toString("base64")}`;
}
