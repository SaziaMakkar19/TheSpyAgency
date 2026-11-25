/**
 * POST /api/render/ai-generate — image-to-image (and text-to-image)
 * generation for the studio (DESIGN addendum §3 + §7.2).
 *
 * Body: {
 *   imageDataUrl?: string,   // present → image-to-image editing (§3);
 *                            // absent → text-to-image (poster backgrounds §7.2)
 *   prompt: string,          // what to apply / what to draw
 *   stylePreset?: string,
 *   designMdText?: string,   // DESIGN.md guidelines, appended as direction
 *   tier?: string,           // "provider:tier" — placeholder cost accounting
 *   aspectRatio?: string,    // "4:5" | "1:1" | "9:16" | "16:9"
 *   background?: boolean     // §7.2 prompt is pre-built by the caller; this
 *                            // flag just marks the call for logging
 * }
 *
 * [OPEN] default provider: gemini-2.5-flash-image (already the posts-table
 * default; supports image input). Ideogram remains selectable via tiers
 * where it supports i2i.
 *
 * System-level instruction (owner-approved): photorealistic real-estate
 * marketing output; preserve the property's geometry; no invented text
 * overlays baked into pixels when avoidable.
 *
 * Degradation discipline: no key / provider failure → non-2xx { error } and
 * the client leaves the canvas unchanged.
 */
import { type NextRequest } from "next/server";
import { resolveTier } from "@/lib/generation/tiers";

export const runtime = "nodejs";
export const maxDuration = 60;

const MODEL = "gemini-2.5-flash-image";

const SYSTEM_INSTRUCTION =
  "Photorealistic real-estate marketing output. Preserve the property's " +
  "geometry and layout. Do not bake any text, letters, words, or watermarks " +
  "into the image.";

function parseDataUrl(dataUrl: string): { mime: string; data: string } | null {
  const m = dataUrl.match(/^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i);
  return m ? { mime: m[1].toLowerCase(), data: m[2] } : null;
}

interface GeminiPart {
  text?: string;
  inline_data?: { mime_type: string; data: string };
}

async function geminiImageGenerate(opts: {
  prompt: string;
  image?: { mime: string; data: string } | null;
  aspectRatio?: string | null;
}): Promise<{ dataUrl: string }> {
  const key = process.env.GOOGLE_AI_API_KEY ?? process.env.GEMINI_API_KEY;
  if (!key) throw Object.assign(new Error("GOOGLE_AI_API_KEY is not set — generation is disarmed."), { code: "DISARMED" });

  const parts: GeminiPart[] = [{ text: opts.prompt }];
  if (opts.image) {
    parts.push({ inline_data: { mime_type: opts.image.mime, data: opts.image.data } });
  }

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`,
    {
      method: "POST",
      headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
        contents: [{ role: "user", parts }],
        generationConfig: {
          responseModalities: ["IMAGE"],
          ...(opts.aspectRatio ? { imageConfig: { aspectRatio: opts.aspectRatio } } : {}),
        },
      }),
    },
  );

  if (!res.ok) {
    const text = (await res.text().catch(() => "")).slice(0, 300);
    throw new Error(`gemini http ${res.status}: ${text}`);
  }

  const body = await res.json();
  const partsOut: Array<{ inlineData?: { mimeType?: string; data?: string } }> =
    body?.candidates?.[0]?.content?.parts ?? [];
  const imagePart = partsOut.find((p) => p.inlineData?.data);
  if (!imagePart?.inlineData?.data) {
    throw new Error("gemini returned no image bytes");
  }
  const mime = imagePart.inlineData.mimeType ?? "image/png";
  return { dataUrl: `data:${mime};base64,${imagePart.inlineData.data}` };
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const prompt = String(body.prompt ?? "").trim();
    if (!prompt) return Response.json({ error: "prompt is required" }, { status: 400 });

    const imageDataUrl = typeof body.imageDataUrl === "string" ? body.imageDataUrl : null;
    const image = imageDataUrl ? parseDataUrl(imageDataUrl) : null;
    if (imageDataUrl && !image) {
      return Response.json({ error: "imageDataUrl must be a base64 data URL" }, { status: 400 });
    }

    // Compose the full prompt: user prompt + style preset + DESIGN.md guidance.
    const composed = [
      prompt,
      body.stylePreset ? `Style direction: ${String(body.stylePreset).slice(0, 120)}.` : null,
      body.designMdText
        ? `Design guidelines (follow where possible):\n${String(body.designMdText).slice(0, 2000)}`
        : null,
    ]
      .filter(Boolean)
      .join("\n\n");

    const { tier } = resolveTier(typeof body.tier === "string" ? body.tier : null);
    const aspect = typeof body.aspectRatio === "string" ? body.aspectRatio : null;

    try {
      const result = await geminiImageGenerate({ prompt: composed, image, aspectRatio: aspect });
      return Response.json({
        ok: true,
        imageDataUrl: result.dataUrl,
        model: MODEL,
        provider: "google-imagen",
        // Placeholder cost accounting (final pricing TBD by owner).
        tokensCharged: tier.costTokens,
      });
    } catch (err) {
      const e = err as Error & { code?: string };
      if (e.code === "DISARMED") {
        return Response.json({ error: e.message }, { status: 503 });
      }
      console.error("ai-generate failed:", e.message);
      return Response.json(
        { error: `Generation failed — ${e.message}. The canvas is unchanged.` },
        { status: 502 },
      );
    }
  } catch (err) {
    console.error("ai-generate failed:", err);
    return Response.json(
      { error: err instanceof Error ? err.message : "Generation failed" },
      { status: 500 },
    );
  }
}
