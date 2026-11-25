/**
 * POST /api/render/suggest-prompt — the "✨ Suggest prompt" helper
 * (DESIGN addendum §3): gpt-4o-mini drafts/enriches the AI Lab prompt from
 * the current base prompt + style preset + Context Folder uploads.
 *
 * Body: {
 *   prompt?: string,        // whatever the agent has typed so far
 *   stylePreset?: string,
 *   context?: string[],     // uploaded file names (reference context)
 *   hasBaseImage?: boolean  // an image is on the canvas
 * }
 * Reply: { suggestion }
 *
 * Degradation discipline: no OPENAI_API_KEY → a deterministic template
 * suggestion assembled from the preset (never an error surface).
 */
import { type NextRequest } from "next/server";

const SYSTEM = `You draft image-editing prompts for a real-estate marketing studio.
The agent uploads a property photo and your prompt describes the improvements
to apply. Rules: photorealistic output, preserve the property's geometry,
describe light/atmosphere/staging/season changes concretely, never invent
text overlays, keep it under 60 words, plain prose (no quotes, no preamble).`;

function deterministicSuggestion(opts: {
  prompt?: string;
  stylePreset?: string;
  context?: string[];
  hasBaseImage?: boolean;
}): string {
  const preset = opts.stylePreset?.trim();
  const base = opts.prompt?.trim();
  const hints: string[] = [];
  if (preset) hints.push(`in a ${preset.toLowerCase()} style`);
  hints.push("photorealistic, true to the property's architecture");
  hints.push("warm natural light, crisp shadows, high-end editorial finish");
  if (opts.context?.length) {
    hints.push(`referencing the uploaded context (${opts.context.slice(0, 3).join(", ")})`);
  }
  const lead = base
    ? `${base.replace(/\.$/, "")}`
    : "Elevate this property photo";
  return `${lead} — ${hints.join("; ")}.`;
}

export const runtime = "nodejs";
export const maxDuration = 30;

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const opts = {
    prompt: typeof body.prompt === "string" ? body.prompt : undefined,
    stylePreset: typeof body.stylePreset === "string" ? body.stylePreset : undefined,
    context: Array.isArray(body.context) ? body.context.filter((c: unknown) => typeof c === "string") : [],
    hasBaseImage: body.hasBaseImage === true,
  };

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return Response.json({ suggestion: deterministicSuggestion(opts), ai: false });
  }

  try {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        temperature: 0.7,
        messages: [
          { role: "system", content: SYSTEM },
          {
            role: "user",
            content: [
              opts.prompt ? `Draft so far: "${opts.prompt}"` : "No draft yet — start from scratch.",
              opts.stylePreset ? `Style preset: ${opts.stylePreset}` : null,
              opts.hasBaseImage ? "An image is on the canvas (image-to-image)." : null,
              opts.context.length ? `Context uploads: ${opts.context.join(", ")}` : null,
              "Write the prompt only.",
            ]
              .filter(Boolean)
              .join("\n"),
          },
        ],
      }),
    });
    if (!res.ok) {
      throw new Error(`openai http ${res.status}`);
    }
    const data = await res.json();
    const suggestion = data?.choices?.[0]?.message?.content?.trim();
    if (!suggestion) throw new Error("openai returned no content");
    return Response.json({ suggestion: suggestion.slice(0, 600), ai: true });
  } catch (err) {
    console.error("suggest-prompt failed:", err);
    return Response.json({ suggestion: deterministicSuggestion(opts), ai: false });
  }
}
