import type { Chart } from 'klinecharts';

interface AxisRangeInternal {
  from: number;
  to: number;
  range: number;
  realFrom: number;
  realTo: number;
  realRange: number;
}

interface YAxisInternal {
  getRange: () => AxisRangeInternal;
  setRange: (range: AxisRangeInternal) => void;
  setAutoCalcTickFlag: (flag: boolean) => void;
  getAutoCalcTickFlag: () => boolean;
  convertToRealValue: (value: number) => number;
  buildTicks?: (force?: boolean) => boolean;
  isReverse?: () => boolean;
}

interface DrawPaneInternal {
  getAxisComponent: () => YAxisInternal;
  update?: (level: number) => void;
  getBounding?: () => { height: number; width: number; top?: number };
  setBounding?: (b: { height?: number }) => void;
}

interface ChartInternal extends Chart {
  getDrawPaneById?: (paneId: string) => DrawPaneInternal | null;
  getAllDrawPanes?: () => DrawPaneInternal[];
  adjustPaneViewport?: (
    shouldMeasureHeight: boolean,
    shouldMeasureWidth: boolean,
    shouldUpdate: boolean,
    shouldAdjustYAxis: boolean,
    shouldForceAdjustYAxis?: boolean,
  ) => void;
}

const CANDLE_PANE_ID = 'candle_pane';

function getCandleYAxis(chart: Chart): {
  internal: ChartInternal;
  pane: DrawPaneInternal;
  yAxis: YAxisInternal;
  paneHeight: number;
} | null {
  const internal = chart as ChartInternal;
  const pane = internal.getDrawPaneById?.(CANDLE_PANE_ID);
  const yAxis = pane?.getAxisComponent();
  const size = chart.getSize(CANDLE_PANE_ID);
  const paneHeight = size?.height ?? 0;
  if (!pane || !yAxis || paneHeight <= 0) return null;
  return { internal, pane, yAxis, paneHeight };
}

function applyRangeFast(
  pane: DrawPaneInternal,
  yAxis: YAxisInternal,
  from: number,
  to: number,
): void {
  const range = to - from;
  if (!Number.isFinite(from) || !Number.isFinite(to) || range <= 0) return;
  yAxis.setAutoCalcTickFlag(false);
  const realFrom = yAxis.convertToRealValue(from);
  const realTo = yAxis.convertToRealValue(to);
  yAxis.setRange({
    from,
    to,
    range,
    realFrom,
    realTo,
    realRange: realTo - realFrom,
  });
  yAxis.buildTicks?.(false);
  pane.update?.(4 /* UpdateLevel.All */);
}

function applyRange(internal: ChartInternal, yAxis: YAxisInternal, from: number, to: number): void {
  const range = to - from;
  if (!Number.isFinite(from) || !Number.isFinite(to) || range <= 0) return;
  yAxis.setAutoCalcTickFlag(false);
  const realFrom = yAxis.convertToRealValue(from);
  const realTo = yAxis.convertToRealValue(to);
  yAxis.setRange({
    from,
    to,
    range,
    realFrom,
    realTo,
    realRange: realTo - realFrom,
  });
  internal.adjustPaneViewport?.(false, true, true, true, false);
}

/**
 * Ensures every draw pane has an exact integer height so klinecharts v9's
 * Canvas.update(w, h) never skips repainting on Chrome Android (devicePixelContentBox).
 */
export function ensureIntegerPaneBounds(chart: Chart): void {
  const internal = chart as ChartInternal;
  const panes = internal.getAllDrawPanes?.();
  if (!Array.isArray(panes) || panes.length === 0) return;

  let changed = false;
  for (const pane of panes) {
    const height = pane.getBounding?.().height;
    if (typeof height === 'number' && Number.isFinite(height) && !Number.isInteger(height)) {
      pane.setBounding?.({ height: Math.round(height) });
      changed = true;
    }
  }

  if (changed) {
    internal.adjustPaneViewport?.(true, true, true, false, false);
  }
}

/**
 * Finalizes Y-axis layout width after a fast drag ends.
 */
export function finalizeYAxisLayout(chart: Chart): void {
  const ctx = getCandleYAxis(chart);
  if (!ctx) return;
  ctx.internal.adjustPaneViewport?.(false, true, true, false, false);
}

/**
 * Returns whether the candle pane Y-axis is currently in Auto-scale mode.
 */
export function isCandleYAxisAuto(chart: Chart): boolean {
  const ctx = getCandleYAxis(chart);
  return ctx?.yAxis.getAutoCalcTickFlag() ?? true;
}

/**
 * Returns the exact pixel top offset and height of a draw pane.
 */
export function getPaneTopAndHeight(
  chart: Chart,
  paneId: string,
): { top: number; height: number } | null {
  const internal = chart as ChartInternal;
  const pane = internal.getDrawPaneById?.(paneId);
  const b = pane?.getBounding?.();
  if (!b || !Number.isFinite(b.height) || b.height <= 0) return null;
  return {
    top: typeof b.top === 'number' && Number.isFinite(b.top) ? b.top : 0,
    height: Math.round(b.height),
  };
}

/**
 * Resizes an indicator sub-pane cleanly using exact integer height bounds.
 */
export function setIndicatorPaneHeight(
  chart: Chart,
  paneId: string,
  nextHeight: number,
): number | null {
  const internal = chart as ChartInternal;
  const pane = internal.getDrawPaneById?.(paneId);
  if (!pane || !Number.isFinite(nextHeight)) return null;

  const totalH = chart.getSize()?.height ?? 0;
  const maxH = totalH > 220 ? Math.round(totalH * 0.55) : 260;
  const clamped = Math.round(Math.max(48, Math.min(maxH, nextHeight)));
  pane.setBounding?.({ height: clamped });
  internal.adjustPaneViewport?.(true, true, true, true, false);
  return clamped;
}

/**
 * Returns the pixel height of the main candle pane.
 */
export function getCandlePaneHeight(chart: Chart): number {
  return chart.getSize(CANDLE_PANE_ID)?.height ?? 0;
}

/**
 * Fast single-pane vertical zoom for smooth 60fps Y-axis dragging.
 */
export function zoomVerticalYAxisFast(chart: Chart, scaleFactor: number): number | null {
  const ctx = getCandleYAxis(chart);
  if (!ctx || !Number.isFinite(scaleFactor) || scaleFactor <= 0) return null;

  const currentRange = ctx.yAxis.getRange();
  if (!Number.isFinite(currentRange.range) || currentRange.range <= 0) return null;

  const mid = (currentRange.from + currentRange.to) / 2;
  const newRange = currentRange.range * scaleFactor;
  if (!Number.isFinite(newRange) || newRange <= 0) return null;

  applyRangeFast(ctx.pane, ctx.yAxis, mid - newRange / 2, mid + newRange / 2);
  return capturePriceToBarRatio(chart);
}

/**
 * Fast single-pane locked price-to-bar ratio enforcement (no full multi-pane relayout).
 */
export function applyLockedPriceToBarRatioFast(chart: Chart, lockedPricePerBar: number): boolean {
  if (!Number.isFinite(lockedPricePerBar) || lockedPricePerBar <= 0) return false;
  const ctx = getCandleYAxis(chart);
  if (!ctx) return false;
  const barSpace = chart.getBarSpace();
  if (!Number.isFinite(barSpace) || barSpace <= 0) return false;

  const currentRange = ctx.yAxis.getRange();
  const mid = (currentRange.from + currentRange.to) / 2;
  const newRange = lockedPricePerBar * (ctx.paneHeight / barSpace);
  if (!Number.isFinite(newRange) || newRange <= 0) return false;

  applyRangeFast(ctx.pane, ctx.yAxis, mid - newRange / 2, mid + newRange / 2);
  return true;
}

/**
 * Smooth vertical pan of the candle Y-axis for mobile touch gestures in Manual/Lock mode.
 * Matches klinecharts' native desktop vertical pan direction.
 */
export function panVerticalYAxisFast(chart: Chart, deltaY: number): boolean {
  const ctx = getCandleYAxis(chart);
  if (!ctx || !Number.isFinite(deltaY) || deltaY === 0 || ctx.paneHeight <= 0) return false;

  const currentRange = ctx.yAxis.getRange();
  if (!Number.isFinite(currentRange.range) || currentRange.range <= 0) return false;

  const isRev = ctx.yAxis.isReverse?.() ?? false;
  const signedDy = isRev ? -deltaY : deltaY;
  const difRange = currentRange.range * (signedDy / ctx.paneHeight);
  applyRangeFast(ctx.pane, ctx.yAxis, currentRange.from + difRange, currentRange.to + difRange);
  return true;
}

/**
 * Returns the current price units per bar-space unit (consistent ratio regardless of pane zoom).
 */
export function capturePriceToBarRatio(chart: Chart): number | null {
  const ctx = getCandleYAxis(chart);
  if (!ctx) return null;
  const barSpace = chart.getBarSpace();
  const currentRange = ctx.yAxis.getRange();
  if (!Number.isFinite(barSpace) || barSpace <= 0 || !Number.isFinite(currentRange.range) || currentRange.range <= 0) {
    return null;
  }
  return (currentRange.range / ctx.paneHeight) * barSpace;
}

/**
 * Enforces a locked price-to-bar ratio while preserving the current vertical center price.
 */
export function applyLockedPriceToBarRatio(chart: Chart, lockedPricePerBar: number): boolean {
  if (!Number.isFinite(lockedPricePerBar) || lockedPricePerBar <= 0) return false;
  const ctx = getCandleYAxis(chart);
  if (!ctx) return false;
  const barSpace = chart.getBarSpace();
  if (!Number.isFinite(barSpace) || barSpace <= 0) return false;

  const currentRange = ctx.yAxis.getRange();
  const mid = (currentRange.from + currentRange.to) / 2;
  const newRange = lockedPricePerBar * (ctx.paneHeight / barSpace);
  if (!Number.isFinite(newRange) || newRange <= 0) return false;

  applyRange(ctx.internal, ctx.yAxis, mid - newRange / 2, mid + newRange / 2);
  return true;
}

/**
 * Vertically zooms the candle Y-axis around its current midpoint.
 * scaleFactor > 1 zooms OUT (expands price range), scaleFactor < 1 zooms IN.
 */
export function zoomVerticalYAxis(chart: Chart, scaleFactor: number): number | null {
  const ctx = getCandleYAxis(chart);
  if (!ctx || !Number.isFinite(scaleFactor) || scaleFactor <= 0) return null;

  const currentRange = ctx.yAxis.getRange();
  if (!Number.isFinite(currentRange.range) || currentRange.range <= 0) return null;

  const mid = (currentRange.from + currentRange.to) / 2;
  const newRange = currentRange.range * scaleFactor;
  if (!Number.isFinite(newRange) || newRange <= 0) return null;

  applyRange(ctx.internal, ctx.yAxis, mid - newRange / 2, mid + newRange / 2);
  return capturePriceToBarRatio(chart);
}

/**
 * Horizontally zooms bars and immediately preserves locked price-to-bar ratio if enabled.
 */
export function zoomHorizontal(
  chart: Chart,
  scaleDelta: number,
  lockRatio: boolean,
  lockedPricePerBar: number | null,
): void {
  const size = chart.getSize(CANDLE_PANE_ID);
  const anchor = size ? { x: size.width * 0.75, y: size.height * 0.5 } : undefined;
  chart.zoomAtCoordinate(scaleDelta, anchor, 100);
  if (lockRatio && lockedPricePerBar !== null && lockedPricePerBar > 0) {
    requestAnimationFrame(() => {
      applyLockedPriceToBarRatio(chart, lockedPricePerBar);
    });
  }
}

export function resetYAxisAutoScale(chart: Chart): void {
  const ctx = getCandleYAxis(chart);
  if (!ctx) return;
  ctx.yAxis.setAutoCalcTickFlag(true);
  ctx.internal.adjustPaneViewport?.(false, true, true, true, true);
}

export function resetFullChartView(chart: Chart): void {
  const ctx = getCandleYAxis(chart);
  if (ctx) {
    ctx.yAxis.setAutoCalcTickFlag(true);
  }
  chart.setBarSpace(9);
  chart.setOffsetRightDistance(60);
  chart.scrollToRealTime(150);
  ctx?.internal.adjustPaneViewport?.(false, true, true, true, true);
}
