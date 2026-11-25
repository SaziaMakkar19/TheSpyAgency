import type { Metadata } from "next";
import { Suspense } from "react";
import { Navbar } from "@/components/navbar";
import { Footer } from "@/components/footer";
import { StudioModeSwitch } from "@/components/studio/StudioModeSwitch";
import { MyPosts } from "@/components/studio/MyPosts";
import { getGalleryPost } from "@/lib/data/posts-server";

export const metadata: Metadata = {
  title: "Special Ops – REmix Studio | The Spy Agency",
  description:
    "From social media posts to custom campaigns, build everything you need with our real estate focused tools.",
};

export const dynamic = "force-dynamic";

export default async function StudioPage({
  searchParams,
}: {
  searchParams: Promise<{ source?: string }>;
}) {
  const { source } = await searchParams;
  const sourcePost = source ? await getGalleryPost(source) : null;

  return (
    <div className="min-h-screen bg-lum-void text-lum-on-surface font-body">
      <Navbar />

      <main className="max-w-7xl mx-auto px-6 pt-28 pb-16">
        <div className="mb-8 space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-lum-primary-bright">
            The Spy Agency / Special Ops
          </p>
          <div className="flex items-center gap-4 flex-wrap">
            <h1 className="font-jakarta text-3xl sm:text-4xl font-extrabold tracking-tight text-lum-text-primary">
              REmix Studio
            </h1>
            {/* §5 — the agent's Post Folder, reachable from the Studio header */}
            <a
              href="#my-posts"
              className="px-3 py-1.5 rounded-lg bg-lum-surface/60 border border-lum-border-glass text-xs font-semibold text-lum-text-primary hover:border-lum-primary"
            >
              My Posts
            </a>
          </div>
          <p className="font-jakarta text-lg font-semibold text-lum-primary-bright">
            Two-Click Marketing
          </p>
          <p className="max-w-2xl text-sm text-lum-text-muted">
            From social media posts to custom campaigns, build everything you
            need with our real estate focused tools.
          </p>
        </div>

        <Suspense fallback={null}>
          <StudioModeSwitch sourcePost={sourcePost} />
        </Suspense>

        {/* §5 — My Posts: the agent's Post Folder index (full dashboard
            treatment stays deferred — addendum §9). */}
        <section id="my-posts" className="mt-10 scroll-mt-24">
          <MyPosts />
        </section>
      </main>

      <Footer />
    </div>
  );
}
