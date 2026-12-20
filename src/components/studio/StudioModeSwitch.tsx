"use client";

import { useSearchParams, useRouter, usePathname } from "next/navigation";
import type { Post } from "@/lib/data/posts";
import { AILabStudio } from "./AILabStudio";
import { ComposerStudio } from "./ComposerStudio";
import { RemixStudio } from "./RemixStudio";

type Tab = "ai-lab" | "composer" | "remix";

const TABS: { id: Tab; label: string }[] = [
  { id: "ai-lab", label: "AI Lab" },
  { id: "composer", label: "Co-op Composer" },
  { id: "remix", label: "REmix" },
];

/**
 * Studio mode switcher — the three-tab Special Ops layout.
 *
 * - AI Lab: whole-image AI render pipeline (Ideogram/OpenAI) — creative
 *   exploration; renders feed /intel, not co-op campaigns.
 * - Co-op Composer: the two-layer deterministic composer (locked compliance
 *   layer + editable participant layer). This is the campaign workflow.
 * - REmix: reworking a published dossier's prompt into your own render,
 *   entered from gallery cards via /studio?source=<postId>.
 *
 * Deep-linkable via ?tab=ai-lab|composer|remix; ?source=<postId> implies
 * tab=remix. [OPEN] Default tab is AI Lab per the design doc — if the owner
 * wants the campaign workflow first, flip DEFAULT_TAB to "composer".
 */

// [OPEN] Default tab — design doc says AI Lab; owner may prefer "composer".
const DEFAULT_TAB: Tab = "ai-lab";

export function StudioModeSwitch({ sourcePost }: { sourcePost?: Post | null }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const source = searchParams.get("source");

  const tabParam = searchParams.get("tab") as Tab | null;
  const tab: Tab =
    (source && !tabParam ? "remix" : TABS.find((t) => t.id === tabParam)?.id) ??
    DEFAULT_TAB;

  const selectTab = (next: Tab) => {
    const params = new URLSearchParams(searchParams.toString());
    if (next === DEFAULT_TAB && !source) params.delete("tab");
    else if (next !== DEFAULT_TAB) params.set("tab", next);
    else params.delete("tab");
    router.replace(`${pathname}${params.size ? `?${params}` : ""}`, { scroll: false });
  };

  return (
    <div className="space-y-6">
      <div className="inline-flex rounded-xl border border-lum-border-glass bg-lum-surface/40 p-1 gap-1">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => selectTab(t.id)}
            className={`px-4 py-2 rounded-lg text-sm font-semibold transition-colors ${
              tab === t.id
                ? "bg-lum-primary text-lum-void"
                : "text-lum-text-muted hover:text-lum-text-primary"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "ai-lab" && <AILabStudio sourcePost={sourcePost} />}
      {tab === "composer" && <ComposerStudio />}
      {tab === "remix" && <RemixStudio sourcePost={sourcePost} />}
    </div>
  );
}
