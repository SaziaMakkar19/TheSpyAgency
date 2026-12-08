"use client";

import { useState, useRef, useEffect } from "react";
import type { ParticipantBrand } from "@/lib/render/participant";
import { BookingForm } from "./booking-form";

function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("");
}

export function AgentTopBar({
  brand,
  token,
  agentFirstName,
  accent,
}: {
  brand: ParticipantBrand;
  token: string;
  agentFirstName: string;
  accent: string;
}) {
  const [contactMenuOpen, setContactMenuOpen] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // Close contact menu when clicking outside
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setContactMenuOpen(false);
      }
    }
    if (contactMenuOpen) {
      document.addEventListener("mousedown", handleClickOutside);
      return () => document.removeEventListener("mousedown", handleClickOutside);
    }
  }, [contactMenuOpen]);

  // Close modal on Escape key
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setIsModalOpen(false);
        setContactMenuOpen(false);
      }
    }
    if (isModalOpen || contactMenuOpen) {
      document.addEventListener("keydown", handleKeyDown);
      return () => document.removeEventListener("keydown", handleKeyDown);
    }
  }, [isModalOpen, contactMenuOpen]);

  const cleanWhatsapp = brand.whatsapp?.trim() || null;
  const waDigits = cleanWhatsapp ? cleanWhatsapp.replace(/\D/g, "") : null;

  return (
    <>
      <section className="rounded-2xl border border-lum-border-glass bg-lum-surface/60 backdrop-blur p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        {/* Left: Agent Identity */}
        <div className="flex items-center gap-3.5">
          {brand.headshotUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={brand.headshotUrl}
              alt={brand.displayName}
              className="w-12 h-12 rounded-full object-cover border-2 shrink-0"
              style={{ borderColor: accent }}
            />
          ) : (
            <div
              className="w-12 h-12 rounded-full flex items-center justify-center font-jakarta font-extrabold text-base text-lum-void shrink-0"
              style={{ backgroundColor: accent }}
            >
              {initialsOf(brand.displayName)}
            </div>
          )}
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.15em] text-lum-text-muted">
              For more information
            </p>
            <p className="font-jakarta text-base sm:text-lg font-bold text-lum-text-primary leading-tight">
              {brand.displayName}
            </p>
            <div className="flex items-center gap-2 mt-0.5">
              {(brand.brokerageLogoUrl || brand.logoUrl) && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={brand.brokerageLogoUrl || brand.logoUrl || ""}
                  alt={brand.brokerage || "Brokerage logo"}
                  className="h-4 max-w-[80px] object-contain opacity-85"
                />
              )}
              {brand.brokerage && (
                <p className="text-xs text-lum-text-muted leading-tight">
                  {brand.brokerage}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Right: Action Buttons */}
        <div className="flex items-center gap-2.5 sm:self-center">
          {/* "Contact me" Button & Dropdown */}
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setContactMenuOpen(!contactMenuOpen)}
              className="px-4 py-2.5 rounded-xl border border-lum-border-glass bg-lum-surface hover:bg-lum-surface-high hover:border-lum-primary/40 text-xs font-semibold text-lum-text-primary flex items-center gap-2 transition-all shadow-sm"
              aria-expanded={contactMenuOpen}
            >
              <span>Contact me</span>
              <svg
                className={`w-3.5 h-3.5 text-lum-text-muted transition-transform duration-200 ${
                  contactMenuOpen ? "rotate-180" : ""
                }`}
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
              </svg>
            </button>

            {contactMenuOpen && (
              <div className="absolute right-0 top-full mt-2 w-64 rounded-xl border border-lum-border-glass bg-lum-surface-highest/95 backdrop-blur-md p-2 shadow-2xl z-30 space-y-1">
                {brand.email && (
                  <a
                    href={`mailto:${brand.email}`}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-lum-text-primary hover:bg-lum-surface/80 transition-colors"
                  >
                    <svg className="w-4 h-4 text-lum-primary shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                    </svg>
                    <div className="truncate">
                      <span className="block font-semibold">Email</span>
                      <span className="text-[11px] text-lum-text-muted truncate">{brand.email}</span>
                    </div>
                  </a>
                )}

                {/* Render WhatsApp option ONLY when whatsapp is populated */}
                {cleanWhatsapp && waDigits && (
                  <a
                    href={`https://wa.me/${waDigits}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-lum-text-primary hover:bg-lum-surface/80 transition-colors"
                  >
                    <svg className="w-4 h-4 text-[#25D366] shrink-0" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M12.04 2c-5.46 0-9.91 4.45-9.91 9.91 0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.82 9.82 0 0012.04 2zm.01 1.67c4.54 0 8.24 3.7 8.24 8.24 0 2.2-.86 4.28-2.42 5.83a8.19 8.19 0 01-5.82 2.41c-1.42 0-2.82-.37-4.05-1.07l-.29-.17-3.01.79.8-2.93-.19-.3a8.16 8.16 0 01-1.25-4.56c0-4.54 3.7-8.24 8.24-8.24zm4.5 11.66c-.25-.13-1.47-.73-1.7-.81-.23-.08-.39-.13-.56.13-.17.25-.64.81-.79.97-.14.17-.29.19-.54.06-.25-.13-1.07-.39-2.03-1.25-.75-.67-1.26-1.5-1.41-1.75-.14-.25-.02-.39.11-.51.11-.11.25-.29.37-.44.13-.14.17-.25.25-.42.08-.17.04-.31-.02-.44-.06-.13-.56-1.34-.76-1.84-.2-.48-.41-.42-.56-.42h-.48c-.17 0-.44.06-.67.31-.23.25-.87.85-.87 2.08s.89 2.41 1.01 2.58c.13.17 1.75 2.67 4.24 3.74.59.26 1.06.41 1.42.52.6.19 1.14.16 1.57.1.48-.07 1.47-.6 1.68-1.18.21-.58.21-1.08.15-1.18-.06-.1-.23-.17-.48-.29z" />
                    </svg>
                    <div className="truncate">
                      <span className="block font-semibold">WhatsApp</span>
                      <span className="text-[11px] text-lum-text-muted truncate">{cleanWhatsapp}</span>
                    </div>
                  </a>
                )}

                {brand.phone && (
                  <a
                    href={`tel:${brand.phone}`}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-lum-text-primary hover:bg-lum-surface/80 transition-colors"
                  >
                    <svg className="w-4 h-4 text-lum-tertiary-bright shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                    </svg>
                    <div className="truncate">
                      <span className="block font-semibold">Call / Text</span>
                      <span className="text-[11px] text-lum-text-muted truncate">{brand.phone}</span>
                    </div>
                  </a>
                )}

                {!brand.email && !cleanWhatsapp && !brand.phone && (
                  <p className="px-3 py-2 text-xs text-lum-text-muted">
                    Contact info will be provided upon showing inquiry.
                  </p>
                )}
              </div>
            )}
          </div>

          {/* "I will contact you" Button */}
          <button
            type="button"
            onClick={() => setIsModalOpen(true)}
            className="px-4 py-2.5 rounded-xl text-xs font-bold text-lum-void shadow-sm transition-all active:scale-95 hover:opacity-90 whitespace-nowrap"
            style={{ backgroundColor: accent }}
          >
            I will contact you
          </button>
        </div>
      </section>

      {/* Pop-up Modal for "I will contact you" */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
          onClick={() => setIsModalOpen(false)}
        >
          <div
            className="relative w-full max-w-lg rounded-2xl border border-lum-border-glass bg-lum-surface p-6 shadow-2xl max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="absolute top-4 right-4 text-lum-text-muted hover:text-lum-text-primary p-1.5 rounded-lg border border-lum-border-glass hover:bg-lum-surface-high transition-colors"
              aria-label="Close modal"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>

            <BookingForm
              token={token}
              agentFirstName={agentFirstName}
              accent={accent}
              title={`Request a showing with ${brand.displayName}`}
            />
          </div>
        </div>
      )}
    </>
  );
}
