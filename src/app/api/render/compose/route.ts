/**
 * POST /api/render/compose — full two-layer post: locked compliance layer +
 * participant layer, flattened server-side, persisted to Storage.
 *
 * Body: {
 *   mlsNo: string,                    // or "sample"
 *   templateId?: string,
 *   photo?: string,                   // base-layer override: https(s) URL or
 *                                     // data:image/* — a chosen carousel photo
 *                                     // or a Context Folder upload (DESIGN §4)
 *   userId?: string,                  // resolve brand from their profile, OR
 *   participant?: {                   // explicit brand (testing / pre-onboarding)
 *     displayName: string, brokerage?: string, phone?: string, email?: string,
 *     headshotUrl?: string, logoUrl?: string, accentColor?: string
 *   },
 *   hook?: string, headline: string, cta?: string,
 *   copyBlockOffset?: number,      // 0-1 vertical placement, clamped to safe band
 *   persist?: boolean,                // default true (listing renders)
 *   postFolder?: boolean,             // persist under posts/<user_id>/ + return
 *                                     // the public URL for gallery publishing
 *                                     // (addendum §5). Requires a session.
 *   preview?: boolean                 // skip persistence, return the flattened
 *                                     // WebP as { imageDataUrl } — used for
 *                                     // canvas previews whose base is a data
 *                                     // URL (too long for a GET query string)
 *   textBlocks?: FreeTextBlock[]      // Session 6 — AI Lab free-form text
 *                                     // blocks (custom-base mode only);
 *                                     // sanitized + clamped server-side
 *   poster?: {                        // Poster template mode (addendum §7.3) —
 *     headline: string,               // deterministic slots over an AI/flat
 *     bullets?: string[],             // background; LOCKED slots auto-fill from
 *     cta?: string,                   // the Bridge listing (address, price,
 *     backgroundColor?: string,       // specs, compliance). Requires mlsNo.
 *     backgroundImage?: string        // data URL from /api/render/ai-generate
 *   }                                 // (§7.2); absent → flat colour fallback
 * }
 *
 * CUSTOM-BASE MODE (addendum §2): mlsNo "custom" (or no mlsNo with photo)
 * skips the Bridge lookup entirely — base image + text slots (body.slots)
 * and/or the participant copy block + brand strip ONLY. No MLS® badge, no
 * listing credits — nothing claimed that isn't in the data. The header tag
 * reads "Custom upload".
 *
 * Reply: { path, publicUrl, width, height, templateId, demo, bytes }
 *
 * GET /api/render/compose?mls=R3184362&headline=...&raw=1 — test helper;
 * raw=1 streams the flattened WebP. `photo` works here too, and
 * mls=custom&photo=... previews the custom-base mode.
 */
import { type NextRequest } from "next/server";
import sharp from "sharp";
import {
  lookupListing,
  getSampleListing,
  isDemoMode,
  ListingNotFoundError,
  type ListingBrief,
} from "@/lib/bridge/client";
import { renderLockedLayer } from "@/lib/render/locked-layer";
import { renderParticipantOverlay, composePost } from "@/lib/render/participant-layer";
import { renderSlottedPost } from "@/lib/render/slot-layer";
import { renderPoster } from "@/lib/render/poster-layer";
import { POSTER_NAVY } from "@/lib/render/poster";
import {
  sanitizeTextBlocks,
  renderFreeTextOverlay,
} from "@/lib/render/free-text-layer";
import {
  resolveParticipantBrand,
  DEFAULT_ACCENT,
  type ParticipantBrand,
} from "@/lib/render/participant";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { getSupabaseServer } from "@/lib/supabase/server";
import { getTemplate } from "@/lib/render/templates";
import { DEFAULT_TEMPLATE_ID } from "@/lib/render/templates";
import {
  SLOT_SIZES,
  SLOT_COLORS,
  SLOT_WEIGHTS,
  type SlotAlign,
  type SlotCase,
  type SlotSize,
  type SlotWeight,
  type TextSlotValue,
} from "@/lib/render/text-slots";

export const runtime = "nodejs";

/** Base-layer override accepts only http(s) URLs or inline image data URIs. */
function sanitizePhoto(raw: unknown): string | null {
  const s = typeof raw === "string" ? raw.trim() : "";
  if (!s) return null;
  if (s.startsWith("https://") || s.startsWith("http://")) return s;
  if (s.startsWith("data:image/")) return s;
  return null;
}

/** Custom-base slot payload → validated TextSlotValue map (curated tokens
 *  only; anything off-token falls back to the slot's default style). */
function sanitizeSlots(raw: unknown): Record<string, TextSlotValue> | null {
  if (!raw || typeof raw !== "object") return null;
  const out: Record<string, TextSlotValue> = {};
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    if (Object.keys(out).length >= 8) break;
    if (!v || typeof v !== "object") continue;
    const { content, style } = v as { content?: unknown; style?: unknown };
    const text = typeof content === "string" ? content.slice(0, 200) : "";
    if (!text.trim()) continue;
    const s = (style ?? {}) as Record<string, unknown>;
    const pick = <T extends string>(val: unknown, allowed: readonly T[]): T | null =>
      typeof val === "string" && (allowed as readonly string[]).includes(val)
        ? (val as T)
        : null;
    out[id] = {
      content: text,
      style: {
        size: pick(s.size, Object.keys(SLOT_SIZES) as SlotSize[]) ?? "md",
        color: pick(s.color, Object.keys(SLOT_COLORS)) ?? "white",
        weight: pick(s.weight, Object.keys(SLOT_WEIGHTS) as SlotWeight[]) ?? "bold",
        transform: pick(s.transform, ["as-typed", "upper"] as SlotCase[]) ?? "as-typed",
        align: pick(s.align, ["left", "center", "right"] as SlotAlign[]) ?? "center",
      },
    };
  }
  return Object.keys(out).length ? out : null;
}

/** Photo (https or data URI) → bytes. */
async function photoToBuffer(photo: string): Promise<Buffer> {
  if (photo.startsWith("data:")) {
    const b64 = photo.slice(photo.indexOf(",") + 1);
    return Buffer.from(b64, "base64");
  }
  const res = await fetch(photo, { cache: "no-store" });
  if (!res.ok) throw new Error(`Base photo fetch failed (${res.status})`);
  return Buffer.from(await res.arrayBuffer());
}

interface PosterBody {
  headline: string;
  bullets: string[];
  cta: string | null;
  backgroundColor: string;
  backgroundImage: string | null;
}

/** Poster template payload (addendum §7.3) — the EDITABLE slots only.
 *  Locked slots (address/location/price/specs/compliance) are built
 *  server-side from the Bridge listing: nothing claimed that isn't in the
 *  data (no-slop). Returns null when there's no usable headline. */
function sanitizePoster(raw: unknown): PosterBody | null {
  if (!raw || typeof raw !== "object") return null;
  const p = raw as Record<string, unknown>;
  const headline = typeof p.headline === "string" ? p.headline.trim().slice(0, 90) : "";
  if (!headline) return null;
  const bullets = Array.isArray(p.bullets)
    ? p.bullets
        .filter((b): b is string => typeof b === "string")
        .map((b) => b.trim())
        .filter(Boolean)
        .slice(0, 3)
    : [];
  const colorRaw = typeof p.backgroundColor === "string" ? p.backgroundColor.trim() : "";
  return {
    headline,
    bullets,
    cta: typeof p.cta === "string" && p.cta.trim() ? p.cta.trim().slice(0, 40) : null,
    backgroundColor: /^#[0-9a-f]{6}$/i.test(colorRaw) ? colorRaw : POSTER_NAVY,
    backgroundImage: sanitizePhoto(p.backgroundImage),
  };
}

async function resolveBrand(body: {
  userId?: string;
  participant?: Partial<ParticipantBrand> & { displayName?: string };
}): Promise<ParticipantBrand | { error: string }> {
  if (body.userId) {
    const brand = await resolveParticipantBrand(body.userId);
    if (!brand) return { error: "No profile found for userId" };
    return brand;
  }
  if (body.participant?.displayName) {
    return {
      displayName: body.participant.displayName,
      brokerage: body.participant.brokerage ?? null,
      phone: body.participant.phone ?? null,
      email: body.participant.email ?? null,
      headshotUrl: body.participant.headshotUrl ?? null,
      logoUrl: body.participant.logoUrl ?? null,
      accentColor: body.participant.accentColor ?? DEFAULT_ACCENT,
    };
  }
  return { error: "Provide userId or an explicit participant object" };
}

async function renderComposed(opts: {
  mlsNo: string;
  templateId?: string;
  photo?: string | null;
  brand: ParticipantBrand;
  hook?: string | null;
  headline: string;
  cta?: string | null;
  copyBlockOffset?: number | null;
}) {
  const brief: ListingBrief =
    opts.mlsNo.toLowerCase() === "sample"
      ? getSampleListing()
      : await lookupListing(opts.mlsNo);
  const demo = opts.mlsNo.toLowerCase() === "sample" || isDemoMode();

  // Base layer: the listing's first photo unless the caller overrides it
  // (carousel pick or Context Folder upload — DESIGN §4).
  const photoUrl = opts.photo ?? brief.photoUrl;
  if (!photoUrl) throw new Error(`Listing ${brief.mlsNo} has no photo to render.`);
  if (!brief.agentName && !brief.brokerage)
    throw new Error(`Listing ${brief.mlsNo} has no agent or brokerage — credits are mandatory.`);

  const locked = await renderLockedLayer(
    {
      photoUrl,
      mlsNo: brief.mlsNo,
      agentName: brief.agentName || null,
      brokerage: brief.brokerage,
      address: brief.address,
      city: brief.city,
      price: brief.price,
      beds: brief.beds,
      baths: brief.baths,
      interiorSqft: brief.interiorSqft,
      status: brief.status,
    },
    opts.templateId,
  );

  const overlay = await renderParticipantOverlay(
    {
      brand: opts.brand,
      hook: opts.hook,
      headline: opts.headline,
      cta: opts.cta,
      copyBlockOffset: opts.copyBlockOffset,
    },
    opts.templateId,
  );

  const webp = await composePost(locked.png, overlay);
  return { brief, demo, rendered: { ...locked, webp } };
}

/**
 * Custom-base mode (addendum §2): NO Bridge listing — base image + slots
 * and/or the participant copy block. The "Custom upload" tag stands where
 * the locked header's address would (suppressed when the caller passes
 * noTag — gallery renders from the AI Lab don't want the stand-in baked in).
 */
async function renderCustomBase(opts: {
  photo: string;
  templateId?: string;
  slots?: Record<string, TextSlotValue> | null;
  textBlocks?: ReturnType<typeof sanitizeTextBlocks>;
  brand?: ParticipantBrand | null;
  hook?: string | null;
  headline?: string | null;
  cta?: string | null;
  copyBlockOffset?: number | null;
  tag?: string | null;
}) {
  const tpl = getTemplate(opts.templateId);
  // Base + slots + header tag in one deterministic pass…
  const slotted = await renderSlottedPost(
    { base: await photoToBuffer(opts.photo), slots: opts.slots ?? {}, tag: opts.tag ?? null },
    opts.templateId,
  );
  let png = slotted.png;

  // …Session 6: free-form text blocks (AI Lab path) over the same base…
  if (opts.textBlocks?.length) {
    const freeText = await renderFreeTextOverlay(opts.textBlocks, tpl.width, tpl.height);
    png = await sharp(png)
      .composite([{ input: freeText, top: 0, left: 0 }])
      .png()
      .toBuffer();
  }

  // …then the participant copy block + brand strip over it, when given.
  if (opts.brand && opts.headline) {
    const overlayParticipant = await renderParticipantOverlay(
      {
        brand: opts.brand,
        hook: opts.hook,
        headline: opts.headline,
        cta: opts.cta,
        copyBlockOffset: opts.copyBlockOffset,
      },
      opts.templateId,
    );
    png = await sharp(png)
      .composite([{ input: overlayParticipant, top: 0, left: 0 }])
      .png()
      .toBuffer();
  }

  const webp = await sharp(png).webp({ quality: 88 }).toBuffer();
  return { png, webp, width: tpl.width, height: tpl.height, templateId: tpl.id };
}

async function persistListingRender(mlsNo: string, webp: Buffer) {
  const supabase = getSupabaseAdmin();
  if (!supabase) return { path: null, publicUrl: null };

  const path = `${mlsNo}/composited/${Date.now()}.webp`;
  const { error } = await supabase.storage
    .from("listing-renders")
    .upload(path, webp, { contentType: "image/webp" });
  if (error) {
    console.warn("Composited-post storage skipped:", error.message);
    return { path: null, publicUrl: null };
  }
  const { data } = supabase.storage.from("listing-renders").getPublicUrl(path);
  return { path, publicUrl: data.publicUrl };
}

/** Addendum §5 — the agent's Post Folder: renders live under
 *  `posts/<user_id>/` in the existing renders bucket. Requires a session. */
async function persistToPostFolder(webp: Buffer) {
  const supabaseAdmin = getSupabaseAdmin();
  const session = await getSupabaseServer();
  if (!supabaseAdmin || !session) {
    return { path: null, publicUrl: null, error: "Sign in to store into your Post Folder." };
  }
  const {
    data: { user },
  } = await session.auth.getUser();
  if (!user) return { path: null, publicUrl: null, error: "Sign in to store into your Post Folder." };

  const path = `posts/${user.id}/${Date.now()}.webp`;
  const { error } = await supabaseAdmin.storage
    .from("listing-renders")
    .upload(path, webp, { contentType: "image/webp" });
  if (error) {
    console.warn("Post Folder storage skipped:", error.message);
    return { path: null, publicUrl: null, error: `Storage upload failed: ${error.message}` };
  }
  const { data } = supabaseAdmin.storage.from("listing-renders").getPublicUrl(path);
  return { path, publicUrl: data.publicUrl, error: null };
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const mlsNo = String(body.mlsNo ?? "").trim();
    const headline = String(body.headline ?? "").trim();
    const photo = sanitizePhoto(body.photo);
    const isCustom = mlsNo.toLowerCase() === "custom" || (!mlsNo && !!photo);
    const slots = sanitizeSlots(body.slots);

    // ── Poster template mode (addendum §7.3): deterministic slots over an
    // AI line-art (or flat-colour) background; locked slots from Bridge. ──
    const poster = sanitizePoster(body.poster);
    if (poster) {
      if (!mlsNo) {
        return Response.json({ error: "mlsNo is required for Poster renders" }, { status: 400 });
      }
      const brand = await resolveBrand(body);
      if ("error" in brand) return Response.json(brand, { status: 400 });

      const brief: ListingBrief =
        mlsNo.toLowerCase() === "sample"
          ? getSampleListing()
          : await lookupListing(mlsNo);
      const demo = mlsNo.toLowerCase() === "sample" || isDemoMode();
      const backgroundImage = poster.backgroundImage
        ? await photoToBuffer(poster.backgroundImage)
        : null;
      const courtesy = brief.brokerage ?? brief.agentName;
      const compliance = [
        `MLS® #${brief.mlsNo}`,
        courtesy ? `Listing courtesy of ${courtesy}` : null,
      ]
        .filter(Boolean)
        .join(" · ");

      const rendered = await renderPoster(
        {
          content: {
            headline: poster.headline,
            bullets: poster.bullets,
            cta: poster.cta ?? "",
            address: brief.address,
            location: brief.city,
            price: brief.price,
            beds: brief.beds,
            baths: brief.baths,
            sqft: brief.interiorSqft,
            compliance,
          },
          brand,
          backgroundColor: poster.backgroundColor,
          backgroundImage,
        },
        body.templateId,
      );

      if (body.preview === true) {
        return Response.json({
          imageDataUrl: `data:image/webp;base64,${rendered.webp.toString("base64")}`,
          width: rendered.width,
          height: rendered.height,
          templateId: getTemplate(body.templateId).id,
          demo,
          bytes: rendered.webp.length,
        });
      }

      let stored: { path: string | null; publicUrl: string | null } = { path: null, publicUrl: null };
      if (body.postFolder === true) {
        const folder = await persistToPostFolder(rendered.webp);
        if (folder.error) return Response.json({ error: folder.error }, { status: 401 });
        stored = { path: folder.path, publicUrl: folder.publicUrl };
      } else if (body.persist !== false) {
        stored = await persistListingRender(brief.mlsNo, rendered.webp);
      }
      return Response.json({
        ...stored,
        width: rendered.width,
        height: rendered.height,
        templateId: getTemplate(body.templateId).id,
        demo,
        bytes: rendered.webp.length,
      });
    }

    // ── Custom-base mode: no MLS#, nothing claimed that isn't in the data ──
    if (isCustom) {
      if (!photo) return Response.json({ error: "photo is required for custom renders" }, { status: 400 });
      let brand: ParticipantBrand | null = null;
      if (body.participant?.displayName) {
        const resolved = await resolveBrand(body);
        if ("error" in resolved) return Response.json({ error: resolved.error }, { status: 400 });
        brand = resolved;
      }
      // Base-only flattens are allowed (AI Lab export of a text-less
      // canvas); slots, free-text blocks and the participant block are all
      // optional. Rows with empty text_blocks fall back to slot rendering.
      const rendered = await renderCustomBase({
        photo,
        templateId: body.templateId,
        slots,
        textBlocks: sanitizeTextBlocks(body.textBlocks),
        brand,
        hook: body.hook,
        headline: headline || null,
        cta: body.cta,
        copyBlockOffset: typeof body.copyBlockOffset === "number" ? body.copyBlockOffset : null,
        tag: body.noTag === true ? null : "Custom upload",
      });

      let stored: { path: string | null; publicUrl: string | null } = { path: null, publicUrl: null };
      if (body.preview === true) {
        return Response.json({
          imageDataUrl: `data:image/webp;base64,${rendered.webp.toString("base64")}`,
          width: rendered.width,
          height: rendered.height,
          templateId: rendered.templateId,
          demo: isDemoMode(),
          bytes: rendered.webp.length,
        });
      }
      if (body.postFolder === true) {
        const folder = await persistToPostFolder(rendered.webp);
        if (folder.error) return Response.json({ error: folder.error }, { status: 401 });
        stored = { path: folder.path, publicUrl: folder.publicUrl };
      }

      return Response.json({
        ...stored,
        width: rendered.width,
        height: rendered.height,
        templateId: rendered.templateId,
        demo: isDemoMode(),
        bytes: rendered.webp.length,
      });
    }

    // ── Listing-backed mode ──
    if (!mlsNo) return Response.json({ error: "mlsNo is required" }, { status: 400 });
    if (!headline) return Response.json({ error: "headline is required" }, { status: 400 });

    const brand = await resolveBrand(body);
    if ("error" in brand) return Response.json(brand, { status: 400 });

    const { brief, demo, rendered } = await renderComposed({
      mlsNo,
      templateId: body.templateId,
      photo,
      brand,
      hook: body.hook,
      headline,
      cta: body.cta,
      copyBlockOffset:
        typeof body.copyBlockOffset === "number" ? body.copyBlockOffset : null,
    });

    if (body.preview === true) {
      return Response.json({
        imageDataUrl: `data:image/webp;base64,${rendered.webp.toString("base64")}`,
        width: rendered.width,
        height: rendered.height,
        templateId: rendered.templateId,
        demo,
        bytes: rendered.webp.length,
      });
    }

    let stored: { path: string | null; publicUrl: string | null } = { path: null, publicUrl: null };
    if (body.postFolder === true) {
      const folder = await persistToPostFolder(rendered.webp);
      if (folder.error) return Response.json({ error: folder.error }, { status: 401 });
      stored = { path: folder.path, publicUrl: folder.publicUrl };
    } else if (body.persist !== false) {
      stored = await persistListingRender(brief.mlsNo, rendered.webp);
    }

    return Response.json({
      ...stored,
      width: rendered.width,
      height: rendered.height,
      templateId: rendered.templateId,
      demo,
      bytes: rendered.webp.length,
    });
  } catch (err) {
    if (err instanceof ListingNotFoundError) {
      return Response.json({ error: "Listing not found" }, { status: 404 });
    }
    console.error("Compose render failed:", err);
    return Response.json(
      { error: err instanceof Error ? err.message : "Render failed" },
      { status: 500 },
    );
  }
}

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const mlsNo = (sp.get("mls") || "sample").trim();
  const headline = (sp.get("headline") || "Your Friday-evening showing awaits").trim();
  const hook = sp.get("hook") ?? "Just listed";
  const cta = sp.get("cta") ?? "Book a private tour";
  const copyBlockOffset = sp.get("y") ? Number(sp.get("y")) : null;
  const templateId = sp.get("template") || DEFAULT_TEMPLATE_ID;
  const photo = sanitizePhoto(sp.get("photo"));

  try {
    // Custom-base preview: mls=custom&photo=...
    if (mlsNo.toLowerCase() === "custom") {
      if (!photo) return Response.json({ error: "photo is required for custom renders" }, { status: 400 });
      const brand: ParticipantBrand = {
        displayName: sp.get("name") || "Jordan Reeves",
        brokerage: sp.get("brokerage") || "Oakwyn Realty",
        phone: sp.get("phone") || "604-555-0192",
        email: sp.get("email") || "jordan@oakwyn.ca",
        headshotUrl: sp.get("headshot"),
        logoUrl: sp.get("logo"),
        accentColor: sp.get("accent") || DEFAULT_ACCENT,
      };
      const rendered = await renderCustomBase({
        photo,
        templateId,
        brand,
        hook,
        headline,
        cta,
        copyBlockOffset,
      });
      if (sp.get("raw") === "1") {
        return new Response(new Uint8Array(rendered.webp), {
          headers: { "Content-Type": "image/webp", "Cache-Control": "no-store" },
        });
      }
      return Response.json({
        width: rendered.width,
        height: rendered.height,
        templateId: rendered.templateId,
        bytes: rendered.webp.length,
      });
    }

    // Test helper always renders with an explicit sample participant —
    // production flow passes userId and resolves from the profile.
    const brand: ParticipantBrand = {
      displayName: sp.get("name") || "Jordan Reeves",
      brokerage: sp.get("brokerage") || "Oakwyn Realty",
      phone: sp.get("phone") || "604-555-0192",
      email: sp.get("email") || "jordan@oakwyn.ca",
      headshotUrl: sp.get("headshot"),
      logoUrl: sp.get("logo"),
      accentColor: sp.get("accent") || DEFAULT_ACCENT,
    };

    const { rendered } = await renderComposed({
      mlsNo,
      templateId,
      photo,
      brand,
      hook,
      headline,
      cta,
      copyBlockOffset,
    });

    if (sp.get("raw") === "1") {
      return new Response(new Uint8Array(rendered.webp), {
        headers: { "Content-Type": "image/webp", "Cache-Control": "no-store" },
      });
    }
    return Response.json({
      width: rendered.width,
      height: rendered.height,
      templateId: rendered.templateId,
      bytes: rendered.webp.length,
    });
  } catch (err) {
    if (err instanceof ListingNotFoundError) {
      return Response.json({ error: "Listing not found" }, { status: 404 });
    }
    console.error("Compose render failed:", err);
    return Response.json(
      { error: err instanceof Error ? err.message : "Render failed" },
      { status: 500 },
    );
  }
}
