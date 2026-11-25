# DESIGN — Special Ops Page (REmix Studio) Redesign
**Page:** `/studio` | **Date:** 2026-11-24 | **Source:** owner's notes doc "The Spy Agency Special Ops Page"
**Companion docs:** `HANDOFF-2026-11-23.md` (repo root), `REGISTRATION-HANDOFF-2026-11-24.md`

> For Kimi CLI: read `AGENTS.md` (Next.js 16 breaking changes — check
> `node_modules/next/dist/docs/` first), `HANDOFF-2026-11-23.md`, and this file
> fully before writing code. Items marked **[OPEN]** are design decisions the
> owner has not confirmed — build the default stated, leave a code comment.

---

## 0. Standing rules for this page

- **"REmix" spelling:** the product feature is ALWAYS spelled **REmix** (capital
  RE = Real Estate) in any user-facing string, including page titles, tabs,
  buttons, and toasts. Code identifiers stay camelCase (`remixes`, `RemixStudio`).
  Sweep existing visible copy: "AI Remix Lab" → "AI Lab", "Remix This Post" →
  "REmix This Post", "N remixes" → "N REmixes", `/studio?source=` flows, etc.
- No-slop policy: every number/word from data; unknowns omitted.
- Reuse `lum-*`/`glass-*` theme classes. No new npm dependencies.

## 1. Page header & metadata — `src/app/studio/page.tsx`

- Browser title: `Special Ops – REmix Studio | The Spy Agency`
- KEEP the purple eyebrow: `THE SPY AGENCY / SPECIAL OPS`
- H1 (white): `REmix Studio`
- Tagline (directly under H1): `Two-Click Marketing`
- Description: `From social media posts to custom campaigns, build everything
  you need with our real estate focused tools.`

## 2. Three-tab structure — `src/components/studio/StudioModeSwitch.tsx`

Tabs in this exact order: **AI Lab · Co-op Composer · REmix**

- **[OPEN] Default tab: AI Lab** (matches the listed order). If the owner
  prefers the campaign workflow first, switch default to Co-op Composer.
- Deep-linkable: `?tab=ai-lab|composer|remix`. `?source=<postId>` implies
  `tab=remix` (this is how gallery cards' REmix action lands here).
- Component split:
  - `AILabStudio.tsx` — evolved from today's `AIRemixStudio.tsx`
  - `ComposerStudio.tsx` — kept, with additions (§4)
  - `RemixStudio.tsx` — new (§5)
  - Shared: new `ContextFolder.tsx` upload component (§6), shared
    `TextSlotEditor.tsx` (§3.4), shared `tokenTiers.ts` config (§3.5)

---

## 3. Tab 1 — AI Lab (evolves `AIRemixStudio.tsx`)

### 3.1 Canvas header
- KEEP the `COMPOSITE PREVIEW` label (white font).
- REPLACE the green "MLS Co-Op Compliant" badge with:
  `✓ MLS #<listingNo> · Verified Active · <date>` — positioned at the
  **top-right corner of the image** (just below its current location).
  Render ONLY when the canvas is backed by a live MLS® listing from the
  Bridge API (mirrors the locked-layer badge logic in
  `src/lib/render/locked-layer.tsx`). No live listing → render nothing.
- REMOVE the lock chip (`🔒 MLS #24-91823 — locked`). When the post has an
  MLS listing, show instead: `Listed by: <Brokerage> – <Agent Name>`.
- KEEP the purple-blue blended AI shading canvas background.

### 3.2 Right rail (top → bottom)
1. **Context Folder** (was "Source Listing Vault") — purple **Upload Files**
   button; accepts image, video, PDF, DESIGN.md. See §6.
2. **Base Prompt + Style Presets** — ONE bounding box containing both the
   base prompt textarea and the existing `StylePresetSelector`.
3. **Generate Prompt** — purple gradient button with a **token usage
   display/counter** beside/under it (running total this session, from the
   tiers config in §3.5).
4. **Export Final Post** — with the description: "Export flattens the layers,
   renders server-side and stores the Post in the dashboard folder — ready
   for campaign scheduling."

### 3.3 Below the canvas (where the Remix Parametric Tuner sits today)
The parametric tuner is replaced by the **text-slot editor** (§3.4).

### 3.4 Text overlay zones — **[OPEN] default: template slots + curated styles**
Owner asked for 8 free-form data-entry boxes (2 top corners, 4 full-width
middle, 2 bottom corners) with full font controls, and explicitly invited a
better solution. **Default design (build this unless overridden):**

- Templates declare **named text slots** (e.g. `kicker`, `headline`,
  `subline`, `cta`, `cornerTL`, `cornerTR`, `cornerBL`, `cornerBR`) with
  position + safe-band constraints — the 8-zone layout becomes one template's
  slot arrangement.
- Per slot, the agent edits **content** and picks from **curated style
  tokens**: 2–3 sizes, theme-safe colour swatches (incl. brand accent),
  weight (regular/bold/extrabold), case (as typed / upper), alignment.
  NO free font-family pickers (brand consistency + no-slop).
- Editor UI: slot list below the canvas; clicking a slot highlights it on the
  canvas (outline, same interaction language as the existing drag ghost).
- Server clamps/overlaps enforced at render time, same as `copyBlockOffset`.

### 3.5 AI model tiers — pricing TBD
`src/lib/generation/tiers.ts` (new config): each model exposes 2–3 tiers
(e.g. `draft / standard / premium`) with placeholder token costs and a
`// TODO(owner): final pricing` comment. The dropdown groups model → tier;
selection drives the token counter (§3.2.3) and `credits_spent` on insert.

---

## 4. Tab 2 — Co-op Composer (`ComposerStudio.tsx`, largely as-is + additions)

1. **Context Folder** — insert the shared upload box (§6) BETWEEN the Listing
   picker and the copy/template box. Uploading an image lets the agent use it
   as the **base layer instead of the listing photo** (preview + export).
2. **Photo carousel** — when an MLS® listing loads, the preview shows its
   first photo with hover **prev/next arrows** (left/right edges, vertically
   centered) to step through all listing photos from Bridge. Selected photo
   becomes the base layer. Enables carousel sets and multi-post production.
   (Check `lookupListing`'s media fields; if only one photo is returned
   today, note it and wire the UI to the array regardless.)
3. **"AI Copy Variations" box → rename "Locked Layer"**, restructured into
   two tabs:
   - **TEMPLATES** — three locked-layer template options (defaults today;
     code-comment: "listing-agent-approved template sets arrive with the
     approval workflow — future session").
   - **PROMPT** — free prompt textarea + **Generate AI Prompt** button. The
     existing 3-angle AI copy variations (lifestyle/value/feature) move here
     as the generator's output; picking one still fills hook/headline/CTA.
4. Export description becomes: "Export flattens the layers, renders
   server-side and stores the Post in the dashboard folder — ready for
   campaign scheduling. **Agents will be notified when the Post has gone
   live.**" (Notification itself = code comment only; Resend lead-mail
   pattern from Session 4.6 is the template when built.)
5. **Co-Branded Landing Page section: unchanged.**
6. **[OPEN] Owner's notes end mid-sentence: "There should be a second …"**
   Unknown — possibly a second export option or second preview. Leave a TODO
   comment at the Export section; do not guess-build.

## 5. Tab 3 — REmix (new `RemixStudio.tsx`)

Entry point: gallery card / dossier "REmix" action → `/studio?source=<id>`
(tab auto-selected). Layout mirrors AI Lab with these REmix-specific pieces:

- **Source dossier header** above the canvas: source thumbnail, original
  agent credit, and a "REmixing from →" lineage link to `/intel/<id>`.
- **Original prompt pre-loaded** into the editor, fully editable (that IS the
  remix). Base image = source render (gradient placeholder until Phase C).
- **Compare toggle** — Original | Yours side-by-side/switch on the canvas.
- On queue: insert into `remixes` with `source_post_id` set (already
  supported by the table — this captures remix lineage for free; gallery
  "Remixed from" chips consume it later, Phase C).
- Token counter + model tiers shared with AI Lab.

## 6. Context Folder (shared upload component) — new `ContextFolder.tsx`

- Purple **Upload Files** button + drag-drop zone; accepts image, video,
  PDF, `.md`/DESIGN.md; 25 MB cap per file; list of uploaded files with
  remove action.
- Storage: new Supabase Storage bucket `context-uploads`, PRIVATE,
  user-scoped paths `<user_id>/<file>`. **SQL FIRST (owner runs in SQL
  Editor, project ref `cfovmrexruvowpfbbega`):**
  ```sql
  insert into storage.buckets (id, name, public) values ('context-uploads','context-uploads', false);
  -- owner-only read/write policies on storage.objects for bucket 'context-uploads'
  -- path prefix = auth.uid()
  ```
- **DESIGN.md semantics — [OPEN] default: design spec that styles the
  render.** An uploaded DESIGN.md (markdown with colour/font/slot/layout
  directives) is parsed to pre-fill text-slot content + style tokens.
  Graceful parse failure → treat as plain reference context, warn in UI.
- Uploads inform AI prompt generation as reference context (image/PDF text
  extraction is the deterministic fallback path; no key → skip silently,
  mirrors existing AI degradation discipline).

## 7. Build gate & commit

- Build: `cmd //c "set PATH=C:\Program Files\nodejs;%PATH% && npx next build"`
  must pass before commit. Don't run dev + build simultaneously.
- Commit: `feat(studio): Special Ops three-tab redesign — AI Lab / Co-op Composer / REmix`

## 8. Explicitly OUT of scope (leave code comments only)

- Listing-agent template approval workflow; post-live agent notifications;
  final token pricing; free-form font pickers; remix lineage UI in the
  gallery (data captured here, UI is Phase C); real render images replacing
  gradient placeholders (Phase C pipeline).
