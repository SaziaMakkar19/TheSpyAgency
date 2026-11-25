# DESIGN ADDENDUM — Special Ops: upload-to-canvas, Generate Prompt, gallery publishing, Poster templates
**Page:** `/studio` | **Date:** 2026-11-25 (rev 2 — adds §7 Poster template family,
owner-approved) | **Builds on:** commit `bc4d8a4` (three-tab redesign) +
`DESIGN-special-ops.md` (this folder — read both first)
**Owner decisions captured:** free-prompt philosophy (registered users may copy
and use prompts anywhere, like ideogram.ai / meigen.ai — do NOT re-gate prompts);
Export = publish to gallery + save to dashboard + queue scheduler; Poster design
= AI background + deterministic text slots, motif auto-from-region + override.

> Conventions unchanged: repo `AGENTS.md` (Next.js 16 — check
> `node_modules/next/dist/docs/` first), no-slop policy, REmix spelling,
> build gate `cmd //c "set PATH=C:\Program Files\nodejs;%PATH% && npx next build"`
> before commit. Items marked **[OPEN]** are defaults the owner may override.

---

## 1. SQL FIRST (owner runs in Supabase SQL Editor, ref cfovmrexruvowpfbbega)

```sql
-- Gallery publishing + moderation on posts
alter table public.posts
  add column if not exists is_published boolean not null default true,
  add column if not exists purpose text not null default 'social_post'
    check (purpose in ('social_post','feature_sheet','open_house')),
  add column if not exists moderated_at timestamptz,
  add column if not exists moderated_by uuid references public.profiles(id);

-- Admin flag (separate from the future role column — REGISTRATION-HANDOFF
-- will fold this in when roles ship; keep both working)
alter table public.profiles
  add column if not exists is_admin boolean not null default false;

-- Make Sean admin (uncomment after confirming the id via Authentication → Users):
-- update public.profiles set is_admin = true where id = '09c52b2c-24e5-41b5-9d27-e257455813d5';
```

- `getPosts()` in `src/lib/data/posts.ts`: filter `is_published = true` for
  the public gallery. Admins see all (moderation view, §6).
- Check existing `posts` RLS before writing policies: public read of
  published rows, owner insert/update of own rows, admin update of any row
  (for moderation). Mirror the existing policy style in `supabase/schema.sql`.

## 2. Upload → canvas → Context Folder (both AI Lab and Co-op Composer)

Owner intent: an uploaded image appears ON the project canvas exactly like a
listing photo (e.g. R3184362) does, so text (hook/headline/CTA) can be
composed WYSIWYG over it — AND the file persists in the Context Folder.

- **Co-op Composer — finish the half-built path:** today `photo` override
  works only with a listing loaded. Add **custom-base mode**: when a
  `photo` data URL is present and NO MLS# is entered, `/api/render/compose`
  skips the Bridge lookup and renders base image + text slots + the agent's
  own brand strip ONLY (no MLS® badge, no listing credits — nothing claimed
  that isn't in the data). Header reads "Custom upload" instead of address.
- **AI Lab — wire it:** uploaded image becomes the canvas background
  (`object-cover`, full-bleed) with text slots overlaid — the live WYSIWYG
  preview. Keep the gradient only as the empty state.
- **Both tabs:** a successful upload ALWAYS lands in the Context Folder
  (session-only until the `context-uploads` bucket SQL from DESIGN §6 is
  run — the existing warning stays until then). Uploading = one action, two
  effects: canvas base + context entry.
- Videos/PDFs stay context-only (never canvas base) — note in UI copy.

## 3. "Generate Prompt" (AI Lab) — image-to-image generation

Owner definition: the agent uploads an image, writes a prompt, picks Style
Presets (+ optional DESIGN.md guidelines); clicking **Generate Prompt**
produces a NEW realistic version of the image with the prompt's described
features applied. This is image-to-image editing, NOT text completion.

- **New server route** `POST /api/render/ai-generate` (server-only keys;
  `maxDuration` set for image-gen latency): body `{ imageDataUrl, prompt,
  stylePreset, designMdText?, tier, aspectRatio }` → provider image-to-image
  call → returns the generated image. **[OPEN] default provider:
  `gemini-2.5-flash-image`** (already the posts-table default; supports
  image input; Ideogram remains selectable via tiers where it supports i2i).
  System-level instruction: photorealistic real-estate marketing output,
  preserve the property's geometry, no invented text overlays baked into
  pixels when avoidable.
- Result replaces the canvas base; agent can iterate (generate again from
  the new base) or switch to direct text overlay (§4) without regenerating.
- Token counter increments per tier on every generation. On provider/keys
  failure: deterministic fallback message, canvas unchanged (existing
  degradation discipline).
- **Secondary "✨ Suggest prompt" button** beside the prompt box: gpt-4o-mini
  drafts/enriches the prompt text from base prompt + preset + context files
  (the surviving half of the button-split idea). Small, optional, cheap.

## 4. Direct text overlay (no regeneration) — AI Lab

- The text-slot editor over the canvas base (uploaded or AI-generated) +
  server-side flatten via the compose path with custom base (§2). This is
  the "add text directly instead of regenerating" escape hatch — same
  clamping/safe-band rules as Co-op Composer.

## 5. "Export Final Post" — publish pipeline (both tabs)

One click does three things, in order, each failure surfacing honestly:

1. **Render & store** — flatten server-side → WebP into the existing
   renders bucket under `posts/<user_id>/` (the agent's Post Folder).
2. **Create the Post** — insert into `public.posts` (`user_id`, `prompt`,
   `ai_model` = tier's provider, `style_preset`, `aspect_ratio`, `image_url`,
   `purpose`, `is_published` from the opt-out checkbox). Default
   `is_published = true` — the checkbox is OPT-OUT ("Don't show in the Real
   Estate Post Gallery — work in progress"), checked = hidden from gallery.
   **[OPEN] default publish-on; flip the default if the owner prefers
   draft-first.**
3. **Queue for scheduler** — insert `publish_jobs` row (status `queued`,
   payload carries the post id; `tracking_url` fills when landing links
   auto-attach). Postiz is deferred — rows wait; add a code comment that
   **cancel/delete of queued jobs + purpose-driven variants (Feature Sheet /
   Open House flyer) ship with the dashboard-consolidation session**.

Post-export UI: success card with image preview, "View in Gallery" (if
published), "Open Post Folder", landing-link CTA (existing component).

**Agent's Post Folder:** minimal index of own posts — add a "My Posts"
section listing own posts (thumb, purpose, published state, created date)
reachable from the Studio header; full dashboard treatment stays deferred.

## 6. Admin (moderation)

- `profiles.is_admin` (SQL §1). Admin powers MVP:
  - Dossier page (`/intel/[id]`): admins see a **"Remove from Gallery"**
    button → sets `is_published=false`, stamps `moderated_at/by`. Post
    remains in the owner's Post Folder (owner sees "Hidden by moderation").
  - Post owner can re-request publish later (code comment only — not built).
- Admin sees all posts regardless of `is_published` (badge "Hidden" in
  their gallery view). No account-impersonation tooling this session.
- Offensive-content reports already arrive via the Phase A mailto flow;
  this gives the action side of that loop.

## 7. Poster template family — the "Squamish" design (owner-approved 2026-11-25)

Reference: `1008-Edgewater.png` — the trending co-op style agents post on
socials: a typographic poster (NOT a photo render). **Architecture decision
(owner-approved): AI generates the decorative background ONLY; every word is
a deterministic text slot.** Never bake text into AI pixels — models garble
typography and it would violate the no-slop policy.

### 7.1 Slot anatomy (the Poster template, in `src/lib/render/text-slots.ts`)
| Slot | Content | Source |
|---|---|---|
| `headline` | Big bold 2-line headline + small house/divider ornament | Editable |
| `address` | Spaced-caps street address | Bridge |
| `locationPill` | 📍 city/region pill | Bridge |
| `priceBanner` | Large rounded pill — the visual anchor, accent-coloured | Bridge |
| `specChips` | Icon row: beds · baths · sqft (omit nulls — no-slop) | Bridge |
| `featureBullets` | Up to 3 italic bullets, "•" separated | Editable |
| `ctaPill` | White pill + icon, e.g. "DM to Book a Viewing" | Editable |
| `agentCard` | Headshot cut-out + name + REALTOR® + brokerage + web/IG row | Profile/`ParticipantBrand` (monogram fallback until onboarding) |
| `complianceFooter` | "MLS® # · Listing courtesy of …" microtext | Bridge — **LOCKED slot** |
| `background` | Flat line-art illustration, empty middle band | AI-generated (§7.2) |

### 7.2 Background generation contract
Text-to-image via the `/api/render/ai-generate` route (§3), prompt template:
*"minimalist white line-art illustration of {motif} on deep {colour}
background, flat vector style, generous empty space in the middle, no text,
no letters, no words, no watermark."*
- **Motif (owner-approved): auto-suggested from the listing's city/region**
  (Squamish→mountains, Vancouver→skyline, Kelowna→lake/vineyards…) with a
  small static map + generic fallback; agent overrides from a preset list
  (mountains, skyline, forest, waterfront, urban abstract) or types custom.
- Colour: deep navy default; brand-accent option via ParticipantBrand.
- Cache generated backgrounds per (motif, colour) — repeated posts in one
  region shouldn't re-burn tokens (code comment: cache table later).

### 7.3 Where it surfaces
- **Co-op Composer → Locked Layer → TEMPLATES tab:** "Poster — Lifestyle"
  alongside the existing formats (4:5, 1:1, 9:16). Locked slots auto-fill
  from Bridge; agent edits headline/bullets/CTA — true to "Two-Click
  Marketing".
- **AI Lab:** matching "Lifestyle Poster" Style Preset driving the same
  pipeline for free-form/custom-base versions.

## 8. Constraints

- Free-prompt philosophy is a standing decision: never re-gate prompt
  viewing/copying for registered users.
- No new npm dependencies. Providers via existing `src/lib/generation/`.
- `posts` writes use the USER-SCOPED client (RLS enforces ownership);
  moderation updates use the admin's own user-scoped client + admin policy.
- Build gate, then commit:
  `feat(studio): upload-to-canvas, AI generate, gallery publishing, Poster templates, admin moderation (Special Ops addendum)`

## 9. Out of scope (code comments only)

Postiz scheduling + queue cancel/delete UI; purpose-specific templates
(Feature Sheet / Open House layouts); full dashboard Post Folder; account
admin tooling beyond gallery moderation; final token pricing; background
cache table.
