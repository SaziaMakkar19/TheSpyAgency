"use client";

import { useState, useRef, useEffect } from "react";

interface Message {
  role: "user" | "assistant";
  content: string;
}

const SUGGESTED_QUESTIONS = [
  "What schools serve this address?",
  "What parks are nearby?",
  "How far is the closest transit stop?",
  "How much is the property tax?",
];

export function ListingChat({
  token,
  agentFirstName,
  accent,
  isOpen: controlledIsOpen,
  onToggleOpen,
}: {
  token: string;
  agentFirstName: string;
  accent: string;
  isOpen?: boolean;
  onToggleOpen?: (open: boolean) => void;
}) {
  const [internalIsOpen, setInternalIsOpen] = useState(false);
  const isOpen = controlledIsOpen !== undefined ? controlledIsOpen : internalIsOpen;

  const toggleOpen = () => {
    if (onToggleOpen) {
      onToggleOpen(!isOpen);
    } else {
      setInternalIsOpen(!isOpen);
    }
  };

  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    if (isOpen) {
      scrollToBottom();
    }
  }, [messages, isLoading, isOpen]);

  const sendQuestion = async (questionText: string) => {
    const trimmed = questionText.trim().slice(0, 500);
    if (!trimmed || isLoading) return;

    const userMessage: Message = { role: "user", content: trimmed };
    const nextMessages = [...messages, userMessage];

    setMessages(nextMessages);
    setInput("");
    setIsLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/landing/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token,
          // Guardrail: send the latest turns
          messages: nextMessages.slice(-6),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Intelligence feed unavailable.");
      }

      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: data.reply || "No intelligence returned." },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    sendQuestion(input);
  };

  return (
    <div className="rounded-xl border border-lum-border-glass bg-lum-surface/40 overflow-hidden transition-all duration-200 w-full">
      {/* Header bar / toggle */}
      <button
        type="button"
        onClick={toggleOpen}
        className="w-full p-4 flex items-center justify-between text-left hover:bg-lum-surface/60 transition-colors focus:outline-none gap-2"
        aria-expanded={isOpen}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div
            className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border"
            style={{
              backgroundColor: `${accent}18`,
              borderColor: `${accent}44`,
              color: accent,
            }}
          >
            {/* Spy radar / crosshair icon */}
            <svg
              className="w-4 h-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="9" />
              <line x1="12" y1="3" x2="12" y2="7" />
              <line x1="12" y1="17" x2="12" y2="21" />
              <line x1="3" y1="12" x2="7" y2="12" />
              <line x1="17" y1="12" x2="21" y2="12" />
              <circle cx="12" cy="12" r="3" />
            </svg>
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-jakarta text-sm font-bold text-lum-text-primary truncate">
                Property Chatbot
              </span>
              <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold tracking-wider uppercase bg-lum-surface-high border border-lum-border-glass text-lum-text-muted shrink-0">
                Intel AI
              </span>
            </div>
            <p className="text-xs text-lum-text-muted truncate">
              {isOpen
                ? "Answers strictly grounded in verified MLS data"
                : "Ask about specs, square footage, and verified facts"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span
            className="text-xs font-semibold px-2 py-1 rounded border hidden sm:inline-block"
            style={{
              color: accent,
              borderColor: `${accent}33`,
              backgroundColor: `${accent}10`,
            }}
          >
            {isOpen ? "Collapse" : "Chat"}
          </span>
          <svg
            className={`w-5 h-5 text-lum-text-muted transition-transform duration-200 ${
              isOpen ? "rotate-180" : ""
            }`}
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
          </svg>
        </div>
      </button>

      {/* Expanded chat panel */}
      {isOpen && (
        <div className="border-t border-lum-border-glass flex flex-col w-full">
          {/* Messages scroll area */}
          <div className="p-4 max-h-72 sm:max-h-80 overflow-y-auto space-y-3">
            {messages.length === 0 ? (
              <div className="space-y-3 text-center py-3">
                <p className="text-xs text-lum-text-muted">
                  Tap a prompt below or ask your own question:
                </p>
                <div className="flex flex-wrap gap-1.5 justify-center">
                  {SUGGESTED_QUESTIONS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => sendQuestion(q)}
                      disabled={isLoading}
                      className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-lum-surface/80 border border-lum-border-glass text-lum-text-primary hover:border-lum-primary transition-colors disabled:opacity-50 text-left leading-snug"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((m, idx) => (
                <div
                  key={idx}
                  className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
                >
                  {m.role === "user" ? (
                    <div className="max-w-[85%] rounded-xl rounded-br-none bg-lum-surface-high border border-lum-border-glass px-3.5 py-2 text-xs sm:text-sm text-lum-text-primary break-words">
                      {m.content}
                    </div>
                  ) : (
                    <div
                      className="max-w-[88%] rounded-xl rounded-bl-none p-3 text-xs sm:text-sm text-lum-text-primary bg-lum-surface/90 border border-lum-border-glass shadow-sm space-y-1"
                      style={{
                        borderLeftColor: accent,
                        borderLeftWidth: "3px",
                      }}
                    >
                      <div
                        className="text-[10px] font-bold uppercase tracking-wider flex items-center gap-1.5"
                        style={{ color: accent }}
                      >
                        <span>{agentFirstName} · Intel</span>
                      </div>
                      <p className="whitespace-pre-wrap break-words leading-relaxed">{m.content}</p>
                    </div>
                  )}
                </div>
              ))
            )}

            {isLoading && (
              <div className="flex justify-start">
                <div
                  className="rounded-xl rounded-bl-none p-3 text-xs bg-lum-surface/90 border border-lum-border-glass space-y-1"
                  style={{
                    borderLeftColor: accent,
                    borderLeftWidth: "3px",
                  }}
                >
                  <div
                    className="text-[10px] font-bold uppercase tracking-wider"
                    style={{ color: accent }}
                  >
                    {agentFirstName} · Intel
                  </div>
                  <div className="flex items-center gap-1.5 text-lum-text-muted">
                    <span className="inline-block w-1.5 h-1.5 rounded-full bg-lum-text-muted animate-pulse" />
                    <span
                      className="inline-block w-1.5 h-1.5 rounded-full bg-lum-text-muted animate-pulse"
                      style={{ animationDelay: "150ms" }}
                    />
                    <span
                      className="inline-block w-1.5 h-1.5 rounded-full bg-lum-text-muted animate-pulse"
                      style={{ animationDelay: "300ms" }}
                    />
                    <span className="ml-1">Verifying listing specs…</span>
                  </div>
                </div>
              </div>
            )}

            {error && (
              <div className="p-2.5 rounded-lg bg-lum-error/10 border border-lum-error/20 text-xs text-lum-error text-center">
                {error}
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Input field */}
          <form
            onSubmit={handleSubmit}
            className="p-3 border-t border-lum-border-glass bg-lum-surface/60 flex items-center gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask Property Chatbot about this listing…"
              maxLength={500}
              disabled={isLoading}
              className="min-w-0 flex-1 rounded-lg bg-lum-surface/60 border border-lum-border-glass px-3 py-2 text-xs sm:text-sm text-lum-text-primary placeholder:text-lum-text-muted focus:outline-none focus:border-lum-primary"
              aria-label="Ask Property Chatbot about this listing"
            />
            <button
              type="submit"
              disabled={!input.trim() || isLoading}
              className="px-3.5 py-2 rounded-lg text-xs font-bold text-lum-void disabled:opacity-40 transition-opacity shrink-0"
              style={{ backgroundColor: accent }}
            >
              {isLoading ? "…" : "Ask"}
            </button>
          </form>

          <div className="px-3 py-1.5 bg-lum-surface/80 border-t border-lum-border-glass/40 text-[10px] text-lum-text-muted text-center">
            Answers strictly derived from verified MLS data · Max 500 chars
          </div>
        </div>
      )}
    </div>
  );
}
