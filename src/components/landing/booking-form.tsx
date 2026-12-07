"use client";

import { useState } from "react";

const TIME_SLOTS = [
  { value: "11:00", label: "11:00 AM" },
  { value: "11:30", label: "11:30 AM" },
  { value: "12:00", label: "12:00 PM" },
  { value: "12:30", label: "12:30 PM" },
  { value: "13:00", label: "1:00 PM" },
  { value: "13:30", label: "1:30 PM" },
  { value: "14:00", label: "2:00 PM" },
  { value: "14:30", label: "2:30 PM" },
  { value: "15:00", label: "3:00 PM" },
  { value: "15:30", label: "3:30 PM" },
  { value: "16:00", label: "4:00 PM" },
  { value: "16:30", label: "4:30 PM" },
  { value: "17:00", label: "5:00 PM" },
  { value: "17:30", label: "5:30 PM" },
  { value: "18:00", label: "6:00 PM" },
  { value: "18:30", label: "6:30 PM" },
  { value: "19:00", label: "7:00 PM" },
];

/**
 * Booking form on the co-branded landing page. Posts to /api/landing/lead;
 * the link token carries the attribution so the request lands in the owning
 * participant's leads inbox.
 */
export function BookingForm({
  token,
  agentFirstName,
  accent,
  title = "Book a private showing",
  onSuccess,
}: {
  token: string;
  agentFirstName: string;
  accent: string;
  title?: string;
  onSuccess?: () => void;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("12:00");
  const [note, setNote] = useState("");
  const [company, setCompany] = useState(""); // honeypot
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/landing/lead", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, name, email, date, time, note, company }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Something went wrong.");
      setDone(true);
      if (onSuccess) {
        onSuccess();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setSubmitting(false);
    }
  };

  if (done) {
    return (
      <div className="rounded-xl border border-lum-border-glass bg-lum-surface/40 p-5 text-center space-y-2">
        <p className="text-sm font-semibold text-lum-tertiary-bright">✓ Request sent</p>
        <p className="text-xs text-lum-text-muted">
          {agentFirstName} will confirm your showing by email shortly.
        </p>
      </div>
    );
  }

  const inputCls =
    "w-full rounded-lg bg-lum-surface/60 border border-lum-border-glass px-3 py-2 text-sm text-lum-text-primary placeholder:text-lum-text-muted focus:outline-none focus:border-lum-primary";

  return (
    <form onSubmit={submit} className="rounded-xl border border-lum-border-glass bg-lum-surface/40 p-5 space-y-3">
      <h3 className="font-jakarta text-sm font-bold text-lum-text-primary">
        {title}
      </h3>

      <input
        type="text"
        name="company"
        value={company}
        onChange={(e) => setCompany(e.target.value)}
        className="hidden"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
      />

      <input
        className={inputCls}
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Your name"
        required
        maxLength={120}
      />
      <input
        className={inputCls}
        type="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="Your email"
        required
        maxLength={200}
      />

      <div>
        <label className="block text-[11px] font-semibold uppercase tracking-wider text-lum-text-muted mb-1">
          Select Date
        </label>
        <input
          className={`${inputCls} [color-scheme:dark] [&::-webkit-calendar-picker-indicator]:filter [&::-webkit-calendar-picker-indicator]:invert [&::-webkit-calendar-picker-indicator]:cursor-pointer`}
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          required
          min={new Date().toISOString().slice(0, 10)}
        />
      </div>

      <div>
        <label className="block text-[11px] font-semibold uppercase tracking-wider text-lum-text-muted mb-1.5">
          Select Time Slot
        </label>
        <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5 max-h-40 overflow-y-auto p-1.5 rounded-lg bg-lum-surface/60 border border-lum-border-glass">
          {TIME_SLOTS.map((slot) => {
            const isSelected = time === slot.value;
            return (
              <button
                key={slot.value}
                type="button"
                onClick={() => setTime(slot.value)}
                className={`px-2 py-1.5 rounded text-xs font-semibold transition-all border text-center ${
                  isSelected
                    ? "text-lum-void border-transparent font-bold"
                    : "bg-lum-surface/80 border-lum-border-glass text-lum-text-muted hover:text-lum-text-primary hover:border-lum-primary/50"
                }`}
                style={isSelected ? { backgroundColor: accent } : undefined}
              >
                {slot.label}
              </button>
            );
          })}
        </div>
      </div>

      <textarea
        className={`${inputCls} resize-none`}
        rows={2}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Anything we should know? (optional)"
        maxLength={1000}
      />

      <button
        type="submit"
        disabled={submitting}
        className="w-full px-4 py-3 rounded-xl text-sm font-semibold text-lum-void disabled:opacity-50"
        style={{ backgroundColor: accent }}
      >
        {submitting ? "Sending…" : "Request this showing"}
      </button>
      {error && <p className="text-xs text-lum-error text-center">{error}</p>}
    </form>
  );
}
