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
 * [OPEN] default provider: gemini-3.1-flash-lite-image (Google's recommended
 * successor to retiring gemini-2.5-flash-image; supports image input).
 *
 * Hardened 429/quota resilience:
 * On Gemini 429/quota failure, retries once with Ideogram image-edit / generate
 * if IDEOGRAM_API_KEY is configured in the environment. If unconfigured or the
 * retry fails, surfaces an error distinguishing "rate limit — retry in a minute"
 * from "quota exhausted — check billing".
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

const MODEL = "gemini-3.1-flash-lite-image";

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

interface ImageGenerateOptions {
  prompt: string;
  image?: { mime: string; data: string } | null;
  aspectRatio?: string | null;
}

interface GeminiError extends Error {
  code?: string;
  status?: number;
  is429OrQuota?: boolean;
  isRateLimit?: boolean;
  isQuotaExhausted?: boolean;
  rawBody?: string;
}

async function geminiImageGenerate(opts: ImageGenerateOptions): Promise<{ dataUrl: string }> {
  const key = process.env.GOOGLE_AI_API_KEY ?? process.env.GEMINI_API_KEY;
  if (!key) {
    throw Object.assign(new Error("GOOGLE_AI_API_KEY is not set — generation is disarmed."), {
      code: "DISARMED",
    });
  }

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
    const text = (await res.text().catch(() => "")).slice(0, 1000);
    const lower = text.toLowerCase();

    const is429OrQuota =
      res.status === 429 ||
      res.status === 403 ||
      text.includes("RESOURCE_EXHAUSTED") ||
      text.includes("QUOTA_EXCEEDED") ||
      lower.includes("quota") ||
      lower.includes("rate limit") ||
      lower.includes("ratelimit");

    const isRateLimit =
      lower.includes("per minute") ||
      lower.includes("per_minute") ||
      lower.includes("rate limit") ||
      lower.includes("ratelimit") ||
      lower.includes("rpm") ||
      lower.includes("tpm");

    const isQuotaExhausted =
      is429OrQuota &&
      !isRateLimit &&
      (lower.includes("quota") ||
        lower.includes("billing") ||
        lower.includes("plan") ||
        lower.includes("per day") ||
        lower.includes("per_day") ||
        lower.includes("daily") ||
        text.includes("RESOURCE_EXHAUSTED"));

    const err: GeminiError = new Error(`gemini http ${res.status}: ${text.slice(0, 300)}`);
    err.status = res.status;
    err.is429OrQuota = is429OrQuota;
    err.isRateLimit = isRateLimit;
    err.isQuotaExhausted = isQuotaExhausted || (is429OrQuota && !isRateLimit);
    err.rawBody = text;
    throw err;
  }

  const body = await res.json();
  const partsOut: Array<{
    inlineData?: { mimeType?: string; data?: string };
    inline_data?: { mime_type?: string; data?: string };
  }> = body?.candidates?.[0]?.content?.parts ?? [];
  const imagePart = partsOut.find((p) => p.inlineData?.data || p.inline_data?.data);
  const data = imagePart?.inlineData?.data ?? imagePart?.inline_data?.data;
  if (!data) {
    throw new Error("gemini returned no image bytes");
  }
  const mime = imagePart?.inlineData?.mimeType ?? imagePart?.inline_data?.mime_type ?? "image/png";
  return { dataUrl: `data:${mime};base64,${data}` };
}

function toIdeogramAspect(aspectRatio?: string | null): string | undefined {
  if (!aspectRatio) return undefined;
  const normalized = aspectRatio.replace(":", "_");
  return `ASPECT_${normalized}`;
}

async function ideogramImageGenerate(opts: ImageGenerateOptions): Promise<{ dataUrl: string }> {
  // Check env var registered in src/lib/generation/providers.ts (IDEOGRAM_API_KEY)
  const key = process.env.IDEOGRAM_API_KEY;
  if (!key) {
    throw new Error("IDEOGRAM_API_KEY is not configured for fallback.");
  }

  const aspect = toIdeogramAspect(opts.aspectRatio);

  if (opts.image) {
    // Image-to-image remix / edit
    const buffer = Buffer.from(opts.image.data, "base64");
    const blob = new Blob([buffer], { type: opts.image.mime });

    const form = new FormData();
    form.append("image_file", blob, "source.png");
    form.append(
      "image_request",
      JSON.stringify({
        prompt: opts.prompt,
        model: "V_2",
        ...(aspect ? { aspect_ratio: aspect } : {}),
      }),
    );

    const res = await fetch("https://api.ideogram.ai/remix", {
      method: "POST",
      headers: {
        "Api-Key": key,
      },
      body: form,
    });

    if (!res.ok) {
      const errText = (await res.text().catch(() => "")).slice(0, 300);
      throw new Error(`ideogram remix http ${res.status}: ${errText}`);
    }

    const data = await res.json();
    const remoteUrl = data?.data?.[0]?.url;
    if (!remoteUrl) throw new Error("Ideogram remix returned no image URL");

    const imgRes = await fetch(remoteUrl);
    if (!imgRes.ok) throw new Error("Could not fetch rendered image from Ideogram");
    const imgBuf = await imgRes.arrayBuffer();
    const mime = imgRes.headers.get("content-type") || "image/png";
    const base64 = Buffer.from(imgBuf).toString("base64");
    return { dataUrl: `data:${mime};base64,${base64}` };
  } else {
    // Text-to-image generation (e.g. poster background)
    const res = await fetch("https://api.ideogram.ai/generate", {
      method: "POST",
      headers: {
        "Api-Key": key,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        image_request: {
          prompt: opts.prompt,
          model: "V_2",
          ...(aspect ? { aspect_ratio: aspect } : {}),
        },
      }),
    });

    if (!res.ok) {
      const errText = (await res.text().catch(() => "")).slice(0, 300);
      throw new Error(`ideogram generate http ${res.status}: ${errText}`);
    }

    const data = await res.json();
    const remoteUrl = data?.data?.[0]?.url;
    if (!remoteUrl) throw new Error("Ideogram generate returned no image URL");

    const imgRes = await fetch(remoteUrl);
    if (!imgRes.ok) throw new Error("Could not fetch rendered image from Ideogram");
    const imgBuf = await imgRes.arrayBuffer();
    const mime = imgRes.headers.get("content-type") || "image/png";
    const base64 = Buffer.from(imgBuf).toString("base64");
    return { dataUrl: `data:${mime};base64,${base64}` };
  }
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
      const e = err as GeminiError;
      if (e.code === "DISARMED") {
        return Response.json({ error: e.message }, { status: 503 });
      }

      // Hardened 429/quota resilience
      if (e.is429OrQuota) {
        console.warn("Gemini 429/quota error encountered:", e.message);

        // Retry once with the Ideogram image-edit / generate path if IDEOGRAM_API_KEY is configured
        if (process.env.IDEOGRAM_API_KEY) {
          try {
            console.log("Retrying image generation once with Ideogram fallback...");
            const fallbackResult = await ideogramImageGenerate({
              prompt: composed,
              image,
              aspectRatio: aspect,
            });
            return Response.json({
              ok: true,
              imageDataUrl: fallbackResult.dataUrl,
              model: "ideogram-3.0",
              provider: "ideogram",
              tokensCharged: tier.costTokens,
              fallbackNotice: "Rendered via Ideogram fallback (Google AI quota limit).",
            });
          } catch (fallbackErr) {
            console.error("Ideogram fallback retry failed:", fallbackErr);
          }
        }

        // Make the error message distinguish "rate limit — retry in a minute" from "quota exhausted — check billing"
        const reason = e.isRateLimit
          ? "rate limit — retry in a minute"
          : "quota exhausted — check billing";

        return Response.json(
          { error: `Generation failed — ${reason}. The canvas is unchanged.` },
          { status: 429 },
        );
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
