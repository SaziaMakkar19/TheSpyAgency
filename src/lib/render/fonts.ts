/**
 * Font loading for the deterministic render engine (satori).
 *
 * Satori has NO access to system fonts — every weight must be supplied as a
 * buffer. We ship OFL-licensed WOFF files in `public/fonts/render/` (copied
 * from @fontsource packages at build time, committed to the repo) so the same
 * bytes are available locally and in the Vercel function bundle.
 *
 * Branding: Plus Jakarta Sans matches the site's `font-jakarta` display font;
 * Inter is the supporting text face.
 *
 * Server-only — do not import from client components.
 */
import { readFile } from "fs/promises";
import path from "path";

export interface RenderFont {
  name: string;
  data: Buffer;
  weight: 400 | 600 | 700 | 800;
  style: "normal" | "italic";
}

const FONT_FILES: Array<[name: string, file: string, weight: RenderFont["weight"], style?: RenderFont["style"]]> = [
  ["Plus Jakarta Sans", "plus-jakarta-sans-latin-800-normal.woff", 800],
  ["Plus Jakarta Sans", "plus-jakarta-sans-latin-700-normal.woff", 700],
  ["Plus Jakarta Sans", "plus-jakarta-sans-latin-400-normal.woff", 400],
  ["Inter", "inter-latin-600-normal.woff", 600],
  ["Inter", "inter-latin-400-normal.woff", 400],
  // Italic cut — the Poster template's feature bullets (DESIGN addendum §7.1).
  ["Inter", "inter-latin-400-italic.woff", 400, "italic"],
  // Session 6 — the AI Lab free-text font registry (all OFL, latin subsets,
  // <150KB each). Weights per family mirror the shipped files: families
  // without a weight file are hidden for that font in the UI (never fake-bold).
  ["Playfair Display", "playfair-display-latin-400-normal.woff", 400],
  ["Playfair Display", "playfair-display-latin-700-normal.woff", 700],
  ["Playfair Display", "playfair-display-latin-800-normal.woff", 800],
  ["Montserrat", "montserrat-latin-400-normal.woff", 400],
  ["Montserrat", "montserrat-latin-700-normal.woff", 700],
  ["Montserrat", "montserrat-latin-800-normal.woff", 800],
  ["Bebas Neue", "bebas-neue-latin-400-normal.woff", 400],
  ["Oswald", "oswald-latin-400-normal.woff", 400],
  ["Oswald", "oswald-latin-700-normal.woff", 700],
  ["Lora", "lora-latin-400-normal.woff", 400],
  ["Lora", "lora-latin-700-normal.woff", 700],
  ["Great Vibes", "great-vibes-latin-400-normal.woff", 400],
];

let cache: Promise<RenderFont[]> | null = null;

/** Load (once per process) all font buffers needed by the render templates. */
export function loadRenderFonts(): Promise<RenderFont[]> {
  if (!cache) {
    const dir = path.join(process.cwd(), "public", "fonts", "render");
    cache = Promise.all(
      FONT_FILES.map(async ([name, file, weight, style]) => ({
        name,
        weight,
        style: style ?? ("normal" as const),
        data: await readFile(path.join(dir, file)),
      })),
    );
    // If the read fails (e.g. fonts not committed), don't cache the rejection.
    cache.catch(() => {
      cache = null;
    });
  }
  return cache;
}
