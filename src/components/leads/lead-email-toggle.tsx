"use client";

/**
 * Site-wide lead-email kill switch (Session 4.7). Rendered in the /leads
 * header for admins only — the server component gates on ADMIN_EMAILS and
 * passes the current state down. Optimistic flip; reverts if the POST fails.
 */
import { useState } from "react";

export function LeadEmailToggle({ initialEnabled }: { initialEnabled: boolean }) {
  const [enabled, setEnabled] = useState(initialEnabled);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  async function flip() {
    const next = !enabled;
    setEnabled(next); // optimistic
    setPending(true);
    setFailed(false);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: "lead_email_enabled", value: next }),
      });
      if (!res.ok) {
        setEnabled(!next); // revert
        setFailed(true);
      }
    } catch {
      setEnabled(!next); // revert
      setFailed(true);
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        onClick={flip}
        disabled={pending}
        title="Site-wide kill switch — turns ALL outbound lead email on or off"
        className="inline-flex items-center gap-3 rounded-xl border border-lum-border-glass bg-lum-surface/40 px-4 py-2.5 text-sm font-semibold text-lum-text-primary transition-colors hover:bg-lum-surface/70 disabled:opacity-50"
      >
        Lead emails: {enabled ? "On" : "Off"}
        <span
          aria-hidden
          className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
            enabled ? "bg-lum-primary-bright" : "bg-lum-high"
          }`}
        >
          <span
            className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
              enabled ? "translate-x-[18px]" : "translate-x-[2px]"
            }`}
          />
        </span>
      </button>
      {failed && (
        <span className="text-xs text-lum-error whitespace-nowrap">
          didn&rsquo;t save — reverted
        </span>
      )}
    </div>
  );
}
