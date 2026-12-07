import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { resolveLandingLink } from "@/lib/landing/links";
import { lookupListing, type ListingBrief } from "@/lib/bridge/client";
import { resolveParticipantBrand, type ParticipantBrand, DEFAULT_ACCENT } from "@/lib/render/participant";
import { BookingForm } from "@/components/landing/booking-form";
import { ListingChat } from "@/components/landing/listing-chat";
import { AgentTopBar } from "@/components/landing/agent-top-bar";
import { HeroCarousel } from "@/components/landing/hero-carousel";

export const dynamic = "force-dynamic";

/** Same display rule as the locked layer: SHOUTING feed → title case. */
function titleCase(s: string): string {
  return s
    .split(" ")
    .map((w) => {
      if (w.length <= 1) return w.toUpperCase();
      const m = w.match(/^(\d+)(ST|ND|RD|TH)$/i);
      if (m) return m[1] + m[2].toLowerCase();
      return w[0].toUpperCase() + w.slice(1).toLowerCase();
    })
    .join(" ");
}

function formatVirtualTourEmbedUrl(url: string): string {
  const ytMatch = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/)|youtu\.be\/)([a-zA-Z0-9_-]+)/);
  if (ytMatch) {
    return `https://www.youtube.com/embed/${ytMatch[1]}`;
  }
  return url;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ token: string }>;
}): Promise<Metadata> {
  const { token } = await params;
  const link = await resolveLandingLink(token);
  return {
    title: link
      ? `Private Tour – MLS® ${link.listing_no} | The Spy Agency`
      : "Listing | The Spy Agency",
    robots: { index: false }, // participant links are shared, not indexed
  };
}

function SpecChip({ children }: { children: React.ReactNode }) {
  return (
    <span className="px-3 py-1.5 rounded-lg bg-lum-surface/60 border border-lum-border-glass text-xs font-semibold text-lum-text-primary">
      {children}
    </span>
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

function PageShell({
  brief,
  brand,
  token,
}: {
  brief: ListingBrief | null;
  brand: ParticipantBrand;
  token: string;
}) {
  const accent = brand.accentColor || DEFAULT_ACCENT;
  const firstName = brand.displayName.split(" ")[0] || "Your agent";
  const address = brief ? titleCase(brief.city ? `${brief.address}, ${brief.city}` : brief.address) : null;

  return (
    <div className="min-h-screen bg-lum-void text-lum-on-surface font-body">
      {/* Slim brand bar */}
      <header className="border-b border-lum-border-glass">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between">
          <span className="font-jakarta font-extrabold tracking-tight text-white">
            BOOK A TOUR
          </span>
          <span className="text-[10px] uppercase tracking-[0.2em] text-lum-text-muted">
            Private presentation
          </span>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-6 py-8 space-y-8">
        {/* Top Designated Agent Bar (above hero) */}
        <AgentTopBar
          brand={brand}
          token={token}
          agentFirstName={firstName}
          accent={accent}
        />

        {/* Hero Gallery Carousel & Bottom Overlay */}
        <HeroCarousel brief={brief} address={address} />

        {/* Property Specs Pills */}
        {brief && (
          <section className="flex flex-wrap gap-2">
            {brief.beds > 0 && <SpecChip>{brief.beds} Bed</SpecChip>}
            {brief.baths > 0 && <SpecChip>{brief.baths} Bath</SpecChip>}
            {brief.interiorSqft && <SpecChip>{brief.interiorSqft.toLocaleString("en-CA")} sqft</SpecChip>}
            {brief.propertyType && brief.propertyType !== "—" && <SpecChip>{brief.propertyType}</SpecChip>}
            {brief.yearBuilt && <SpecChip>Built {brief.yearBuilt}</SpecChip>}
            {brief.lotSqft && <SpecChip>{brief.lotSqft.toLocaleString("en-CA")} sqft lot</SpecChip>}
            <SpecChip>{brief.daysOnMarket} days on market</SpecChip>
          </section>
        )}

        {/* MLS Listing Description (PublicRemarks) */}
        {brief?.publicRemarks && (
          <section className="rounded-xl border border-lum-border-glass bg-lum-surface/40 p-5 space-y-2">
            <h2 className="font-jakarta text-xs font-semibold uppercase tracking-[0.12em] text-lum-text-muted">
              Property Description
            </h2>
            <p className="text-sm text-lum-text-primary leading-relaxed whitespace-pre-line">
              {brief.publicRemarks}
            </p>
          </section>
        )}

        {/* Virtual Tour Embed (Matterport/YouTube) — CRITICAL: Render nothing if absent */}
        {brief?.virtualTourUrl && (
          <section className="rounded-xl border border-lum-border-glass bg-lum-surface/40 p-5 space-y-3">
            <h2 className="font-jakarta text-xs font-semibold uppercase tracking-[0.12em] text-lum-text-muted">
              Virtual Tour
            </h2>
            <div className="relative w-full aspect-video rounded-lg overflow-hidden border border-lum-border-glass bg-black">
              <iframe
                src={formatVirtualTourEmbedUrl(brief.virtualTourUrl)}
                title="Virtual Tour"
                className="w-full h-full border-0"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                allowFullScreen
              />
            </div>
          </section>
        )}

        {/* 1. Bottom Buyer's Agent Branding + Inline Booking Form */}
        <section className="grid md:grid-cols-2 gap-6 items-start">
          <div className="rounded-xl border border-lum-border-glass bg-lum-surface/40 p-5 space-y-4">
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-lum-text-muted">
              For more information
            </p>
            <div className="flex items-center gap-4">
              {brand.headshotUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={brand.headshotUrl}
                  alt={brand.displayName}
                  className="w-16 h-16 rounded-full object-cover border-2 shrink-0"
                  style={{ borderColor: accent }}
                />
              ) : (
                <div
                  className="w-16 h-16 rounded-full flex items-center justify-center font-jakarta font-extrabold text-xl text-lum-void shrink-0"
                  style={{ backgroundColor: accent }}
                >
                  {initialsOf(brand.displayName)}
                </div>
              )}
              <div>
                <p className="font-jakarta text-lg font-bold text-lum-text-primary">{brand.displayName}</p>
                {brand.brokerage && <p className="text-sm text-lum-text-muted">{brand.brokerage}</p>}
              </div>
            </div>
            <div className="space-y-1 text-sm">
              {brand.phone && (
                <p>
                  <a href={`tel:${brand.phone}`} className="font-semibold" style={{ color: accent }}>
                    {brand.phone}
                  </a>
                </p>
              )}
              {brand.email && (
                <p>
                  <a href={`mailto:${brand.email}`} className="font-semibold" style={{ color: accent }}>
                    {brand.email}
                  </a>
                </p>
              )}
              {brand.whatsapp && (
                <p>
                  <a
                    href={`https://wa.me/${brand.whatsapp.replace(/\D/g, "")}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold flex items-center gap-1.5"
                    style={{ color: "#25D366" }}
                  >
                    WhatsApp: {brand.whatsapp}
                  </a>
                </p>
              )}
            </div>
          </div>

          <div>
            {brief ? (
              <BookingForm token={token} agentFirstName={firstName} accent={accent} />
            ) : (
              <div className="rounded-xl border border-lum-border-glass bg-lum-surface/40 p-5 text-sm text-lum-text-muted flex items-center">
                Booking opens as soon as the listing feed is reachable — please
                check back shortly or contact {firstName} directly.
              </div>
            )}
          </div>
        </section>

        {/* 2. Grounded Listing Chatbot (full-width stacked cleanly below) */}
        <section>
          <ListingChat token={token} agentFirstName={firstName} accent={accent} />
        </section>

        {/* 3. Powered by: THE SPY AGENCY footer (below the AI chatbot box) */}
        <footer className="pt-4 pb-8 border-t border-lum-border-glass text-[11px] text-lum-text-muted space-y-2">
          {brief && (
            <p>
              Listing data: Greater Vancouver REALTORS® MLS® feed · MLS® {brief.mlsNo}
              {brief.brokerage ? ` · Courtesy of ${brief.brokerage}` : ""}.
              Information believed reliable but not guaranteed.
            </p>
          )}
          <p>Presented by {brand.displayName}.</p>
          <p className="font-jakarta text-xs font-semibold tracking-wider text-lum-text-primary pt-1">
            Powered by: THE SPY AGENCY
          </p>
        </footer>
      </main>
    </div>
  );
}

export default async function LandingPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const link = await resolveLandingLink(token);
  if (!link) notFound();

  const [briefResult, brand] = await Promise.all([
    lookupListing(link.listing_no).catch((err) => {
      console.error("Landing listing lookup failed:", err);
      return null;
    }),
    resolveParticipantBrand(link.user_id),
  ]);

  // If the profile vanished, fall back to a minimal anonymous brand block.
  const safeBrand: ParticipantBrand =
    brand ?? {
      displayName: "Your Agent",
      brokerage: null,
      phone: null,
      email: null,
      whatsapp: null,
      headshotUrl: null,
      logoUrl: null,
      accentColor: DEFAULT_ACCENT,
    };

  return <PageShell brief={briefResult} brand={safeBrand} token={token} />;
}
