"use client";

import { useState, useRef } from "react";
import type { ListingBrief } from "@/lib/bridge/client";

export function HeroCarousel({
  brief,
  address,
}: {
  brief: ListingBrief | null;
  address: string | null;
}) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const touchStartX = useRef<number | null>(null);

  const photos =
    brief?.photos && brief.photos.length > 0
      ? brief.photos
      : brief?.photoUrl
      ? [brief.photoUrl]
      : [];

  const hasMultiple = photos.length > 1;

  const goToPrev = () => {
    setCurrentIndex((prev) => (prev - 1 + photos.length) % photos.length);
  };

  const goToNext = () => {
    setCurrentIndex((prev) => (prev + 1) % photos.length);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0].clientX;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null) return;
    const diff = touchStartX.current - e.changedTouches[0].clientX;
    if (Math.abs(diff) > 40) {
      if (diff > 0) goToNext();
      else goToPrev();
    }
    touchStartX.current = null;
  };

  // Compliance credit: Listed by <Brokerage> | Agent: <Listing Agent>
  // If agent is empty/null, render Listed by <Brokerage> only (never undefined/null)
  const listingAgent = brief?.agentName?.trim();
  const brokerage = brief?.brokerage?.trim();
  let complianceCredit = "";
  if (brokerage && listingAgent) {
    complianceCredit = `Listed by ${brokerage} | Agent: ${listingAgent}`;
  } else if (brokerage) {
    complianceCredit = `Listed by ${brokerage}`;
  } else if (listingAgent) {
    complianceCredit = `Agent: ${listingAgent}`;
  }

  return (
    <section
      className="relative rounded-2xl overflow-hidden border border-lum-border-glass bg-lum-surface select-none"
      style={{ aspectRatio: "16/8", minHeight: 340 }}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      {/* Current photo */}
      {photos.length > 0 ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={photos[currentIndex]}
          src={photos[currentIndex]}
          alt={address ? `${address} - photo ${currentIndex + 1}` : "Listing photo"}
          className="absolute inset-0 w-full h-full object-cover transition-opacity duration-200"
        />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center text-lum-text-muted text-sm">
          {brief ? "No photo on file for this listing." : "Listing details are temporarily unavailable."}
        </div>
      )}

      {/* Navigation Arrows */}
      {hasMultiple && (
        <>
          <button
            type="button"
            onClick={goToPrev}
            aria-label="Previous photo"
            className="absolute left-3 sm:left-4 top-1/2 -translate-y-1/2 z-20 w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-black/55 hover:bg-black/80 text-white flex items-center justify-center backdrop-blur transition-all border border-white/20 active:scale-95"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M15 19l-7-7 7-7" />
            </svg>
          </button>
          <button
            type="button"
            onClick={goToNext}
            aria-label="Next photo"
            className="absolute right-3 sm:right-4 top-1/2 -translate-y-1/2 z-20 w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-black/55 hover:bg-black/80 text-white flex items-center justify-center backdrop-blur transition-all border border-white/20 active:scale-95"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M9 5l7 7-7 7" />
            </svg>
          </button>

          {/* Photo Counter */}
          <span className="absolute top-4 right-4 z-20 px-2.5 py-1 rounded-lg bg-black/60 backdrop-blur border border-white/15 text-[11px] font-semibold text-white/90">
            {currentIndex + 1} / {photos.length}
          </span>
        </>
      )}

      {/* Subtle dark bottom gradient */}
      <div
        className="absolute inset-x-0 bottom-0 h-3/5 pointer-events-none z-10"
        style={{
          background:
            "linear-gradient(to top, rgba(0,0,0,0.82) 0%, rgba(0,0,0,0.35) 45%, transparent 100%)",
        }}
      />

      {/* Bottom Text Overlays */}
      {brief && (
        <div className="absolute bottom-5 left-5 right-5 z-20 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          {/* Bottom-Left Stack: Address + Compliance */}
          <div className="space-y-1 max-w-full sm:max-w-[65%]">
            <h1 className="font-jakarta text-xl sm:text-2xl md:text-3xl font-extrabold tracking-tight text-white leading-tight drop-shadow-sm">
              {address}
            </h1>
            {complianceCredit && (
              <p className="text-xs sm:text-sm text-white/85 leading-tight drop-shadow-sm">
                {complianceCredit}
              </p>
            )}
          </div>

          {/* Bottom-Right Stack: Price + MLS / Status (no #) */}
          <div className="space-y-0.5 text-left sm:text-right shrink-0">
            {brief.price > 0 && (
              <span className="font-jakarta text-xl sm:text-2xl md:text-3xl font-extrabold text-white whitespace-nowrap block drop-shadow-sm">
                ${brief.price.toLocaleString("en-CA")}
              </span>
            )}
            <span className="text-xs sm:text-sm text-white/85 whitespace-nowrap block drop-shadow-sm">
              MLS® {brief.mlsNo} · {brief.status === "Active" ? "Verified Active" : brief.status}
            </span>
          </div>
        </div>
      )}
    </section>
  );
}
