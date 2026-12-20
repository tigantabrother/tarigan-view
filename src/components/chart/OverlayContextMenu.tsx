'use client';

import React, { useEffect, useRef } from 'react';
import { Trash2, X } from 'lucide-react';
import { TrendRayIcon } from '@/components/icons/ChartIcons';
import type { DrawingStyleConfig } from '@/types/market';

const COLOR_SWATCHES = [
  '#34A87C',
  '#22B07D',
  '#E55353',
  '#D9A441',
  '#5AA9E6',
  '#B388EB',
  '#F6F0E3',
  '#102E24',
];

const WIDTH_OPTIONS = [1, 2, 3, 4];

export interface OverlayContextMenuProps {
  x: number;
  y: number;
  currentStyle: DrawingStyleConfig;
  canToggleRay?: boolean;
  isRay?: boolean;
  onToggleRay?: () => void;
  onUpdateStyle: (patch: Partial<DrawingStyleConfig>) => void;
  onDelete: () => void;
  onClose: () => void;
}

export function OverlayContextMenu({
  x,
  y,
  currentStyle,
  canToggleRay = false,
  isRay = false,
  onToggleRay,
  onUpdateStyle,
  onDelete,
  onClose,
}: OverlayContextMenuProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  const clampedLeft = Math.max(
    12,
    Math.min(x, (typeof window !== 'undefined' ? window.innerWidth : 1024) - 260),
  );
  const clampedTop = Math.max(
    12,
    Math.min(y, (typeof window !== 'undefined' ? window.innerHeight : 768) - (canToggleRay ? 290 : 244)),
  );

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label="Overlay style menu"
      style={{ left: clampedLeft, top: clampedTop }}
      className="tv-glass fixed z-50 w-60 rounded-2xl p-4 text-[var(--tv-text)]"
    >
      <div className="mb-3 flex items-center justify-between">
        <span className="font-serif-editorial text-[14px] font-semibold">Drawing style</span>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1 text-[var(--tv-muted)] hover:bg-[var(--tv-hover)] hover:text-[var(--tv-text)]"
          aria-label="Close style menu"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="mb-3.5">
        <div className="mb-2 text-[11px] font-medium text-[var(--tv-muted)]">Color</div>
        <div className="grid grid-cols-8 gap-1.5">
          {COLOR_SWATCHES.map((swatch) => {
            const active = currentStyle.color.toLowerCase() === swatch.toLowerCase();
            return (
              <button
                key={swatch}
                type="button"
                onClick={() => onUpdateStyle({ color: swatch })}
                style={{ backgroundColor: swatch }}
                className={`h-5 w-5 rounded-full border transition-transform ${
                  active
                    ? 'scale-115 border-[var(--tv-active-bg)] ring-2 ring-[var(--tv-active-bg)] ring-offset-2 ring-offset-[var(--tv-surface)]'
                    : 'border-[var(--tv-border-strong)] hover:scale-110'
                }`}
                aria-label={`Set color ${swatch}`}
              />
            );
          })}
        </div>
      </div>

      <div className="mb-3.5">
        <div className="mb-1.5 text-[11px] font-medium text-[var(--tv-muted)]">Width</div>
        <div className="grid grid-cols-4 gap-1 rounded-xl border border-[var(--tv-border)] bg-[var(--tv-bg)] p-1">
          {WIDTH_OPTIONS.map((w) => {
            const active = Math.round(currentStyle.size) === w;
            return (
              <button
                key={w}
                type="button"
                onClick={() => onUpdateStyle({ size: w })}
                className={`h-7 rounded-lg text-[11px] font-semibold tabular-nums transition-colors ${
                  active
                    ? 'bg-[var(--tv-active-bg)] text-[var(--tv-active-fg)] shadow-sm'
                    : 'text-[var(--tv-muted)] hover:text-[var(--tv-text)]'
                }`}
              >
                {w}px
              </button>
            );
          })}
        </div>
      </div>

      <div className="mb-4">
        <div className="mb-1.5 text-[11px] font-medium text-[var(--tv-muted)]">Line style</div>
        <div className="grid grid-cols-2 gap-1 rounded-xl border border-[var(--tv-border)] bg-[var(--tv-bg)] p-1">
          {(['solid', 'dashed'] as const).map((st) => {
            const active = currentStyle.style === st;
            return (
              <button
                key={st}
                type="button"
                onClick={() => onUpdateStyle({ style: st })}
                className={`h-7 rounded-lg text-[11px] font-semibold capitalize transition-colors ${
                  active
                    ? 'bg-[var(--tv-active-bg)] text-[var(--tv-active-fg)] shadow-sm'
                    : 'text-[var(--tv-muted)] hover:text-[var(--tv-text)]'
                }`}
              >
                {st}
              </button>
            );
          })}
        </div>
      </div>

      {canToggleRay && onToggleRay && (
        <button
          type="button"
          onClick={onToggleRay}
          className="mb-2 flex h-9 w-full items-center justify-center gap-2 rounded-xl border border-[var(--tv-cta-border)] bg-[var(--tv-cta)] text-[12px] font-semibold text-[var(--tv-cta-fg)] transition-colors hover:bg-[var(--tv-cta-hover)]"
        >
          <TrendRayIcon className="h-4 w-4" />
          {isRay ? 'Convert to Segment' : 'Convert to Ray'}
        </button>
      )}

      <button
        type="button"
        onClick={onDelete}
        className="flex h-9 w-full items-center justify-center gap-2 rounded-xl border border-[var(--tv-down)]/35 bg-[var(--tv-down)]/10 text-[12px] font-semibold text-[var(--tv-down)] transition-colors hover:bg-[var(--tv-down)]/20"
      >
        <Trash2 className="h-4 w-4" />
        Delete drawing
      </button>
    </div>
  );
}
