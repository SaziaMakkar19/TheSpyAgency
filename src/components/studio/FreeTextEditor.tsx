"use client";

import { useEffect, useRef, useState, type CSSProperties, type PointerEvent, type RefObject } from "react";
import {
  FREE_TEXT_FONTS,
  FREE_TEXT_MAX_BLOCKS,
  FREE_TEXT_MAX_CONTENT,
  FREE_TEXT_MAX_ROTATION,
  FREE_TEXT_MAX_SIZE,
  FREE_TEXT_MIN_SIZE,
  FREE_TEXT_SWATCHES,
  blockTextCss,
  blockWrapperCss,
  clampCenter,
  fontDefFor,
  isValidHexColor,
  newTextBlock,
  type FreeTextAlign,
  type FreeTextBlock,
  type FreeTextEffects,
  type FreeTextWeight,
} from "@/lib/render/free-text";

/* ── @font-face for the preview — same WOFF bytes the server loads, so the
 * DOM canvas and the satori export render identical glyphs (one render
 * path). Family names match the satori font registry exactly. */
const FONT_FACE_CSS = FREE_TEXT_FONTS.map((def) =>
  def.weights
    .map(
      (w) => `@font-face {
  font-family: '${def.family}';
  font-weight: ${w};
  font-style: normal;
  font-display: swap;
  src: url('/fonts/render/${def.files[w]}') format('woff');
}`,
    )
    .join("\n"),
).join("\n");

const chipBase =
  "px-2 py-1 rounded-md text-[10px] font-semibold border transition-colors";
const chipOff =
  "bg-lum-surface/60 text-lum-text-muted border-lum-border-glass hover:text-lum-text-primary";
const chipOn = "bg-lum-primary text-lum-void border-lum-primary";

/** Live width of the canvas element → px scale vs the 1080px export. */
function useCanvasScale(ref: RefObject<HTMLElement | null>): number {
  const [scale, setScale] = useState(0.5);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setScale(el.clientWidth / 1080);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return scale;
}

interface BlocksLayerProps {
  blocks: FreeTextBlock[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onMove: (id: string, x: number, y: number) => void;
  canvasRef: RefObject<HTMLDivElement | null>;
}

/**
 * FreeTextBlocksLayer — renders INSIDE the studio canvas: margin guides
 * (preview-only, never exported) + the draggable, selectable text blocks.
 * Drag stores the block CENTER as canvas fractions, same model the server
 * overlay consumes; pointer handling mirrors the composer drag ghost.
 */
export function FreeTextBlocksLayer({
  blocks,
  selectedId,
  onSelect,
  onMove,
  canvasRef,
}: BlocksLayerProps) {
  const scale = useCanvasScale(canvasRef);
  const dragRef = useRef<{
    id: string;
    pointerId: number;
    startX: number;
    startY: number;
    blockX: number;
    blockY: number;
    moved: boolean;
  } | null>(null);

  const onPointerDown = (e: PointerEvent<HTMLDivElement>, block: FreeTextBlock) => {
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    dragRef.current = {
      id: block.id,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      blockX: block.x,
      blockY: block.y,
      moved: false,
    };
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    const canvas = canvasRef.current;
    if (!drag || drag.pointerId !== e.pointerId || !canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dx = (e.clientX - drag.startX) / rect.width;
    const dy = (e.clientY - drag.startY) / rect.height;
    if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 0.004) return;
    drag.moved = true;
    onMove(drag.id, clampCenter(drag.blockX + dx), clampCenter(drag.blockY + dy));
  };

  const onPointerUp = (e: PointerEvent<HTMLDivElement>, block: FreeTextBlock) => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag || drag.pointerId !== e.pointerId) return;
    // A click (no movement) selects; a drag only moves.
    if (!drag.moved) onSelect(selectedId === block.id ? null : block.id);
  };

  return (
    <>
      <style>{FONT_FACE_CSS}</style>

      {/* Margin guides — preview aid only, NOT part of the export. */}
      <div
        aria-hidden
        className="absolute pointer-events-none rounded border border-dashed border-white/15"
        style={{ inset: "4%" }}
      />

      {blocks.map((block) => {
        const selected = block.id === selectedId;
        return (
          <div
            key={block.id}
            onPointerDown={(e) => onPointerDown(e, block)}
            onPointerMove={onPointerMove}
            onPointerUp={(e) => onPointerUp(e, block)}
            className={`cursor-grab touch-none select-none rounded ${
              selected ? "border-2 border-dashed border-lum-primary" : "border-2 border-transparent hover:border-lum-primary/40"
            }`}
            style={blockWrapperCss(block, scale) as CSSProperties}
            title="Drag to move · click to select"
          >
            <p style={blockTextCss(block, scale) as CSSProperties}>{block.content}</p>
          </div>
        );
      })}
    </>
  );
}

interface InspectorProps {
  blocks: FreeTextBlock[];
  onChange: (blocks: FreeTextBlock[]) => void;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}

/** FreeTextInspector — "Add text block" + per-block controls. */
export function FreeTextInspector({ blocks, onChange, selectedId, onSelect }: InspectorProps) {
  const selected = blocks.find((b) => b.id === selectedId) ?? null;
  const confirmRef = useRef<HTMLDialogElement>(null);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);

  const askDelete = (id: string) => {
    setPendingDelete(id);
    confirmRef.current?.showModal();
  };

  // <form method="dialog"> sets returnValue from the clicked button;
  // only "delete" performs the removal.
  const onConfirmClose = () => {
    const dialog = confirmRef.current;
    if (dialog?.returnValue === "delete" && pendingDelete) {
      removeBlock(pendingDelete);
    }
    if (dialog) dialog.returnValue = "";
    setPendingDelete(null);
  };

  const patch = (id: string, p: Partial<FreeTextBlock>) =>
    onChange(blocks.map((b) => (b.id === id ? { ...b, ...p } : b)));

  const patchEffects = (id: string, p: Partial<FreeTextEffects>) => {
    const block = blocks.find((b) => b.id === id);
    if (!block) return;
    patch(id, { effects: { ...block.effects, ...p } });
  };

  const addBlock = () => {
    if (blocks.length >= FREE_TEXT_MAX_BLOCKS) return;
    const block = newTextBlock(crypto.randomUUID());
    onChange([...blocks, block]);
    onSelect(block.id);
  };

  const removeBlock = (id: string) => {
    onChange(blocks.filter((b) => b.id !== id));
    if (selectedId === id) onSelect(null);
  };

  const fontDef = selected ? fontDefFor(selected.fontFamily) : null;

  return (
    <div className="glass-card p-5 space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="font-jakarta text-sm font-bold text-lum-text-primary">Text Blocks</h3>
        <button
          onClick={addBlock}
          disabled={blocks.length >= FREE_TEXT_MAX_BLOCKS}
          className={`${chipBase} ${chipOff} disabled:opacity-40`}
        >
          + Add text block
        </button>
      </div>

      {blocks.length === 0 && (
        <p className="text-[11px] text-lum-text-muted">
          No text yet — add a block, then drag it anywhere on the canvas and
          style it here.
        </p>
      )}

      <div className="space-y-2">
        {blocks.map((block, i) => {
          const active = block.id === selectedId;
          return (
            <div
              key={block.id}
              onClick={() => onSelect(active ? null : block.id)}
              className={`rounded-lg border px-3 py-2 cursor-pointer transition-colors ${
                active
                  ? "border-lum-primary bg-lum-primary/10"
                  : "border-lum-border-glass bg-lum-surface/40 hover:border-lum-primary/50"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-lum-primary-bright">
                  Block {i + 1}
                </span>
                <span className="flex items-center gap-2 text-[10px] text-lum-text-muted">
                  {block.content ? `${block.content.length}/${FREE_TEXT_MAX_CONTENT}` : "empty"}
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      askDelete(block.id);
                    }}
                    className="text-lum-error/80 hover:text-lum-error"
                    title="Delete block"
                  >
                    ✕
                  </button>
                </span>
              </div>
              <p className="mt-1 text-[13px] text-lum-text-primary truncate">
                {block.content || <span className="text-lum-text-muted/60">Empty block</span>}
              </p>
            </div>
          );
        })}
      </div>

      {selected && fontDef && (
        <div className="rounded-lg border border-lum-border-glass bg-lum-surface/30 p-3 space-y-3">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-lum-text-muted">
            Styling — selected block
          </p>

          <textarea
            value={selected.content}
            maxLength={FREE_TEXT_MAX_CONTENT}
            rows={2}
            placeholder="Your text — Enter for a new line"
            onChange={(e) => patch(selected.id, { content: e.target.value })}
            className="w-full rounded bg-lum-void/60 border border-lum-border-glass px-2.5 py-1.5 text-[13px] text-lum-text-primary placeholder:text-lum-text-muted/60 focus:outline-none focus:border-lum-border-glow resize-y"
          />

          <label className="block space-y-1">
            <span className="text-[10px] text-lum-text-muted">Font</span>
            <select
              value={selected.fontFamily}
              onChange={(e) =>
                patch(selected.id, {
                  fontFamily: e.target.value,
                  weight: fontDefFor(e.target.value).weights[0],
                })
              }
              className="w-full rounded bg-lum-void/60 border border-lum-border-glass px-2.5 py-1.5 text-[13px] text-lum-text-primary focus:outline-none focus:border-lum-border-glow"
            >
              {FREE_TEXT_FONTS.map((f) => (
                <option key={f.key} value={f.key}>
                  {f.label}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-[10px] text-lum-text-muted">
              Size — {selected.fontSize}px at 1080 width
            </span>
            <input
              type="range"
              min={FREE_TEXT_MIN_SIZE}
              max={FREE_TEXT_MAX_SIZE}
              value={selected.fontSize}
              onChange={(e) => patch(selected.id, { fontSize: Number(e.target.value) })}
              className="w-full accent-lum-primary"
            />
          </label>

          <div className="space-y-1">
            <span className="text-[10px] text-lum-text-muted">Colour</span>
            <div className="flex flex-wrap items-center gap-1.5">
              {FREE_TEXT_SWATCHES.map((s) => (
                <button
                  key={s.id}
                  title={s.label}
                  onClick={() => patch(selected.id, { color: s.value })}
                  className={`h-6 w-6 rounded-full border-2 transition-colors ${
                    selected.color.toLowerCase() === s.value.toLowerCase()
                      ? "border-lum-primary-bright scale-110"
                      : "border-white/20 hover:border-white/50"
                  }`}
                  style={{ backgroundColor: s.value }}
                />
              ))}
              <input
                type="color"
                value={isValidHexColor(selected.color) ? selected.color : "#ffffff"}
                onChange={(e) => patch(selected.id, { color: e.target.value })}
                className="h-7 w-9 rounded cursor-pointer bg-transparent border border-lum-border-glass"
                title="Custom colour"
              />
              <span className="text-[10px] text-lum-text-muted">{selected.color}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] text-lum-text-muted w-14">Weight</span>
            {fontDef.weights.map((w) => (
              <button
                key={w}
                onClick={() => patch(selected.id, { weight: w as FreeTextWeight })}
                className={`${chipBase} ${selected.weight === w ? chipOn : chipOff}`}
                style={{ fontWeight: w }}
              >
                {w}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] text-lum-text-muted w-14">Align</span>
            {(["left", "center", "right"] as FreeTextAlign[]).map((a) => (
              <button
                key={a}
                onClick={() => patch(selected.id, { align: a })}
                className={`${chipBase} ${selected.align === a ? chipOn : chipOff}`}
              >
                {a === "left" ? "⇤ Left" : a === "center" ? "Center" : "Right ⇥"}
              </button>
            ))}
          </div>

          <label className="block space-y-1">
            <span className="text-[10px] text-lum-text-muted">
              Incline / decline — {selected.rotation}°
            </span>
            <input
              type="range"
              min={-FREE_TEXT_MAX_ROTATION}
              max={FREE_TEXT_MAX_ROTATION}
              value={selected.rotation}
              onChange={(e) => patch(selected.id, { rotation: Number(e.target.value) })}
              className="w-full accent-lum-primary"
            />
          </label>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] text-lum-text-muted w-14">Effects</span>
            {(
              [
                { id: "shadow", label: "Shadow" },
                { id: "glow", label: "Glow" },
                { id: "pill", label: "Pill band" },
                { id: "outline", label: "Outline" },
              ] as { id: keyof FreeTextEffects; label: string }[]
            ).map((fx) => (
              <button
                key={fx.id}
                onClick={() => patchEffects(selected.id, { [fx.id]: !selected.effects[fx.id] })}
                className={`${chipBase} ${selected.effects[fx.id] ? chipOn : chipOff}`}
              >
                {fx.label}
              </button>
            ))}
          </div>

          <button
            onClick={() => askDelete(selected.id)}
            className="text-[11px] font-semibold text-lum-error/90 hover:text-lum-error"
          >
            Delete this block
          </button>
        </div>
      )}

      {/* Native <dialog> confirmation (modern-web-guidance: dialog) —
          showModal() gives focus trapping, ::backdrop, and Esc for free;
          <form method="dialog"> + returnValue carries the choice. Cancel
          carries autofocus (the safe action). */}
      <dialog
        ref={confirmRef}
        aria-labelledby="delete-block-title"
        onClose={onConfirmClose}
        className="m-auto w-[min(24rem,calc(100vw-2rem))] rounded-xl border border-lum-border-glass bg-lum-surface p-0 text-lum-text-primary shadow-2xl"
      >
        <form method="dialog" className="space-y-4 p-5">
          <h3 id="delete-block-title" className="font-jakarta text-sm font-bold">
            Delete this text block?
          </h3>
          <p className="text-xs text-lum-text-muted">
            Its text, position, and styling will be lost. This can&apos;t be
            undone.
          </p>
          <div className="flex justify-end gap-2">
            <button value="cancel" autoFocus className={`${chipBase} ${chipOff}`}>
              Cancel
            </button>
            <button
              value="delete"
              className={`${chipBase} border border-lum-error bg-lum-error/15 font-semibold text-lum-error hover:bg-lum-error/25`}
            >
              Delete
            </button>
          </div>
        </form>
      </dialog>

      <p className="text-[11px] text-lum-text-muted">
        Drag a block anywhere on the canvas; the exported post renders exactly
        what you see — same fonts, position, rotation and effects.
      </p>
    </div>
  );
}
