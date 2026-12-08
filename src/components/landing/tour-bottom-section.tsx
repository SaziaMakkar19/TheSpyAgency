"use client";

import { useState } from "react";
import type { ParticipantBrand } from "@/lib/render/participant";
import type { ListingBrief } from "@/lib/bridge/client";
import { BookingForm } from "./booking-form";
import { ListingChat } from "./listing-chat";

function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("");
}

export function TourBottomSection({
  brief,
  brand,
  token,
  agentFirstName,
  accent,
}: {
  brief: ListingBrief | null;
  brand: ParticipantBrand;
  token: string;
  agentFirstName: string;
  accent: string;
}) {
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [isChatOpen, setIsChatOpen] = useState(false);

  const handleBookingSuccess = () => {
    setIsSubmitted(true);
    setIsChatOpen(true);
  };

  const isChatExpandedFull = isSubmitted && isChatOpen;

  return (
    <section className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
      {/* 1. Agent Contact Info Box (Left Column Top) */}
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
            <p className="font-jakarta text-lg font-bold text-lum-text-primary">
              {brand.displayName}
            </p>
            <div className="flex items-center gap-2 mt-1">
              {(brand.brokerageLogoUrl || brand.logoUrl) && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={brand.brokerageLogoUrl || brand.logoUrl || ""}
                  alt={brand.brokerage || "Brokerage logo"}
                  className="h-5 max-w-[110px] object-contain opacity-90"
                />
              )}
              {brand.brokerage && (
                <span className="text-sm text-lum-text-muted">
                  {brand.brokerage}
                </span>
              )}
            </div>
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

      {/* 2. Booking Form (Right Column Top) */}
      <div>
        {brief ? (
          <BookingForm
            token={token}
            agentFirstName={agentFirstName}
            accent={accent}
            onSuccess={handleBookingSuccess}
          />
        ) : (
          <div className="rounded-xl border border-lum-border-glass bg-lum-surface/40 p-5 text-sm text-lum-text-muted flex items-center">
            Booking opens as soon as the listing feed is reachable — please
            check back shortly or contact {agentFirstName} directly.
          </div>
        )}
      </div>

      {/* 3. Property Chatbot
          - When collapsed: matches the exact width of the left Agent Contact box (md:col-span-1)
          - On submit: auto-expands across the full container width (col-span-full / md:col-span-2) */}
      <div className={isChatExpandedFull ? "col-span-full transition-all duration-300" : "md:col-span-1 transition-all duration-300"}>
        <ListingChat
          token={token}
          agentFirstName={agentFirstName}
          accent={accent}
          isOpen={isChatOpen}
          onToggleOpen={setIsChatOpen}
        />
      </div>
    </section>
  );
}
