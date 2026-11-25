"use client";

import {
  SLOT_SIZES,
  SLOT_COLORS,
  SLOT_WEIGHTS,
  type SlotAlign,
  type SlotCase,
  type SlotSize,
  type SlotWeight,
  type TextSlotTemplate,
  type TextSlotValue,
} from "@/lib/render/text-slots";

interface TextSlotEditorProps {
  template: TextSlotTemplate;
  values: Record<string, TextSlotValue>;
  onChange: (values: Record<string, TextSlotValue>) => void;
  selectedSlot: string | null;
  onSelect: (slotId: string | null) => void;
}

const chipBase =
  "px-2 py-1 rounded-md text-[10px] font-semibold border transition-colors";
const chipOff =
  "bg-lum-surface/60 text-lum-text-muted border-lum-border-glass hover:text-lum-text-primary";
const chipOn = "bg-lum-primary text-lum-void border-lum-primary";

/**
 * TextSlotEditor — per-slot content + curated style tokens (DESIGN §3.4).
 * The slot list lives below the canvas; clicking a slot highlights it on
 * the canvas with the same dashed-outline language as the composer drag
 * ghost. No free font-family pickers — brand consistency + no-slop.
 */
export function TextSlotEditor({
  template,
  values,
  onChange,
  selectedSlot,
  onSelect,
}: TextSlotEditorProps) {
  const update = (slotId: string, patch: Partial<TextSlotValue>) => {
    const current = values[slotId];
    if (!current) return;
    onChange({ ...values, [slotId]: { ...current, ...patch } });
  };
  const updateStyle = (slotId: string, patch: Partial<TextSlotValue["style"]>) => {
    const current = values[slotId];
    if (!current) return;
    update(slotId, { style: { ...current.style, ...patch } });
  };

  const selectedDef = template.slots.find((s) => s.id === selectedSlot) ?? null;
  const selectedValue = selectedSlot ? values[selectedSlot] : null;

  return (
    <div className="glass-card p-5 space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="font-jakarta text-sm font-bold text-lum-text-primary">
          Text Overlay Zones
        </h3>
        <span className="text-[10px] uppercase tracking-wider text-lum-text-muted">
          {template.label}
        </span>
      </div>

      <div className="space-y-2">
        {template.slots.map((slot) => {
          const value = values[slot.id];
          if (!value) return null;
          const active = slot.id === selectedSlot;
          return (
            <div
              key={slot.id}
              onClick={() => onSelect(active ? null : slot.id)}
              className={`rounded-lg border px-3 py-2 cursor-pointer transition-colors ${
                active
                  ? "border-lum-primary bg-lum-primary/10"
                  : "border-lum-border-glass bg-lum-surface/40 hover:border-lum-primary/50"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-lum-primary-bright">
                  {slot.label}
                </span>
                <span className="text-[10px] text-lum-text-muted">
                  {value.content ? `${value.content.length}/${slot.maxLength}` : "empty"}
                </span>
              </div>
              <input
                value={value.content}
                maxLength={slot.maxLength}
                placeholder={slot.placeholder}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelect(slot.id);
                }}
                onChange={(e) => update(slot.id, { content: e.target.value })}
                className="mt-1 w-full rounded bg-lum-void/60 border border-lum-border-glass px-2.5 py-1.5 text-[13px] text-lum-text-primary placeholder:text-lum-text-muted/60 focus:outline-none focus:border-lum-border-glow"
              />
            </div>
          );
        })}
      </div>

      {selectedDef && selectedValue && (
        <div className="rounded-lg border border-lum-border-glass bg-lum-surface/30 p-3 space-y-3">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-lum-text-muted">
            Styling — {selectedDef.label}
          </p>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] text-lum-text-muted w-14">Size</span>
            {(Object.keys(SLOT_SIZES) as SlotSize[]).map((s) => (
              <button
                key={s}
                onClick={() => updateStyle(selectedDef.id, { size: s })}
                className={`${chipBase} ${selectedValue.style.size === s ? chipOn : chipOff}`}
              >
                {SLOT_SIZES[s].label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] text-lum-text-muted w-14">Colour</span>
            {Object.entries(SLOT_COLORS).map(([id, c]) => (
              <button
                key={id}
                title={c.label}
                onClick={() => updateStyle(selectedDef.id, { color: id })}
                className={`h-6 w-6 rounded-full border-2 transition-colors ${
                  selectedValue.style.color === id
                    ? "border-lum-primary-bright scale-110"
                    : "border-white/20 hover:border-white/50"
                }`}
                style={{ backgroundColor: c.value }}
              />
            ))}
            <span className="text-[10px] text-lum-text-muted">
              {SLOT_COLORS[selectedValue.style.color]?.label}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] text-lum-text-muted w-14">Weight</span>
            {(Object.keys(SLOT_WEIGHTS) as SlotWeight[]).map((w) => (
              <button
                key={w}
                onClick={() => updateStyle(selectedDef.id, { weight: w })}
                className={`${chipBase} ${selectedValue.style.weight === w ? chipOn : chipOff}`}
                style={{ fontWeight: SLOT_WEIGHTS[w].css }}
              >
                {SLOT_WEIGHTS[w].label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] text-lum-text-muted w-14">Case</span>
            {(
              [
                { id: "as-typed", label: "As typed" },
                { id: "upper", label: "UPPER" },
              ] as { id: SlotCase; label: string }[]
            ).map((c) => (
              <button
                key={c.id}
                onClick={() => updateStyle(selectedDef.id, { transform: c.id })}
                className={`${chipBase} ${selectedValue.style.transform === c.id ? chipOn : chipOff}`}
              >
                {c.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] text-lum-text-muted w-14">Align</span>
            {(
              [
                { id: "left", label: "Left" },
                { id: "center", label: "Center" },
                { id: "right", label: "Right" },
              ] as { id: SlotAlign; label: string }[]
            ).map((a) => (
              <button
                key={a.id}
                onClick={() => updateStyle(selectedDef.id, { align: a.id })}
                className={`${chipBase} ${selectedValue.style.align === a.id ? chipOn : chipOff}`}
              >
                {a.label}
              </button>
            ))}
          </div>
        </div>
      )}

      <p className="text-[11px] text-lum-text-muted">
        Positions and safe bands come from the template — the server clamps
        slots at render time so they can never cover the locked header or
        credits.
      </p>
    </div>
  );
}
