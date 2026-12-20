'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Crosshair as CrosshairIcon,
  Lock,
  Minus,
  Plus,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Unlock,
  X,
} from 'lucide-react';
import type {
  ActionType,
  Chart,
  Crosshair,
  DeepPartial,
  KLineData,
  LineType,
  Overlay,
  OverlayMode,
  Styles,
  TooltipShowRule,
  TooltipShowType,
  YAxisType,
} from 'klinecharts';
import type {
  Candle,
  ChartPaneConfig,
  ChartViewConfig,
  ConnectionStatus,
  DrawingStyleConfig,
  KlinesApiResponse,
  SavedDrawing,
  ThemeMode,
  TickerApiResponse,
} from '@/types/market';
import {
  formatCompactVolume,
  formatDisplayName,
  formatPrice,
  getBucketStart,
  getCandleCountdown,
  getPricePrecision,
  getVolumePrecision,
  isIdxMarketOpen,
} from '@/lib/format';
import { BinanceWsClient } from '@/lib/datafeed/binance';
import { registerCustomChartsAssets } from '@/lib/indicators';
import {
  applyLockedPriceToBarRatio,
  applyLockedPriceToBarRatioFast,
  capturePriceToBarRatio,
  ensureIntegerPaneBounds,
  finalizeYAxisLayout,
  getCandlePaneHeight,
  getPaneTopAndHeight,
  isCandleYAxisAuto,
  panVerticalYAxisFast,
  resetFullChartView,
  resetYAxisAutoScale,
  setIndicatorPaneHeight,
  zoomHorizontal,
  zoomVerticalYAxis,
  zoomVerticalYAxisFast,
} from '@/lib/chartViewControl';
import { extractTickSnapshot } from '@/lib/buddy/extractTickSnapshot';
import { publishActiveTickSnapshot } from '@/lib/buddy/tickBridge';
import {
  deleteDrawing,
  loadDrawings,
  saveDrawing,
  subscribeDrawingsChange,
} from '@/lib/storage/drawings';
import { emitCrosshairSync, subscribeCrosshairSync } from '@/lib/sync/crosshairBus';
import { useTerminalStore } from '@/store/useTerminalStore';
import { TariganViewMark } from '@/components/brand/TariganViewLogo';
import { OverlayContextMenu } from './OverlayContextMenu';

const AO_PANE_ID = 'ao_pane';
const STOCH_RSI_PANE_ID = 'stoch_rsi_pane';
const CANDLE_PANE_ID = 'candle_pane';

function buildChartStyles(
  theme: ThemeMode,
  view: ChartViewConfig,
  isCompact = false,
): DeepPartial<Styles> {
  const isDark = theme === 'dark';
  const gridColor = isDark ? '#1A2B23' : '#EAE2D2';
  const textColor = isDark ? '#F6F0E3' : '#102E24';
  const mutedText = isDark ? '#93A89E' : '#566B62';
  const borderColor = isDark ? '#263D32' : '#DDD4C2';
  const crosshairBg = isDark ? '#102E24' : '#102E24';
  const bullColor = isDark ? '#22B07D' : '#0F8F65';
  const bearColor = isDark ? '#E55353' : '#D93D49';
  const monoFont = '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace';

  return {
    grid: {
      show: true,
      horizontal: { show: true, size: 1, color: gridColor, style: 'solid' as LineType },
      vertical: { show: true, size: 1, color: gridColor, style: 'solid' as LineType },
    },
    candle: {
      type: 'candle_solid' as Styles['candle']['type'],
      bar: {
        upColor: bullColor,
        downColor: bearColor,
        noChangeColor: mutedText,
        upBorderColor: bullColor,
        downBorderColor: bearColor,
        noChangeBorderColor: mutedText,
        upWickColor: bullColor,
        downWickColor: bearColor,
        noChangeWickColor: mutedText,
      },
      priceMark: {
        show: true,
        high: { show: false },
        low: { show: false },
        last: {
          show: true,
          upColor: bullColor,
          downColor: bearColor,
          noChangeColor: mutedText,
          line: {
            show: true,
            style: 'dashed' as LineType,
            dashedValue: [3, 3],
            size: 1,
          },
          text: {
            show: true,
            color: '#F6F0E3',
            size: 11,
            family: monoFont,
            weight: 'bold',
            paddingLeft: 5,
            paddingRight: 5,
            paddingTop: 3,
            paddingBottom: 3,
            borderRadius: 2,
          },
        },
      },
      tooltip: {
        showRule: 'none' as TooltipShowRule,
        showType: 'standard' as TooltipShowType,
      },
    },
    indicator: {
      lastValueMark: {
        show: true,
        text: {
          show: true,
          color: '#F6F0E3',
          size: 11,
          family: monoFont,
          weight: 'normal',
          paddingLeft: 4,
          paddingRight: 4,
          paddingTop: 2,
          paddingBottom: 2,
          borderRadius: 2,
        },
      },
      tooltip: {
        showRule: (isCompact ? 'follow_cross' : 'always') as TooltipShowRule,
        showType: 'standard' as TooltipShowType,
        showName: true,
        showParams: !isCompact,
        text: {
          size: isCompact ? 10 : 11,
          family: monoFont,
          weight: 'normal',
          color: mutedText,
          marginTop: isCompact ? 2 : 4,
          marginRight: isCompact ? 4 : 8,
          marginBottom: 0,
          marginLeft: isCompact ? 4 : 8,
        },
      },
    },
    xAxis: {
      show: true,
      size: isCompact ? 22 : 24,
      axisLine: { show: true, color: borderColor, size: 1 },
      tickLine: { show: true, length: 3, color: borderColor, size: 1 },
      tickText: {
        show: true,
        color: mutedText,
        size: isCompact ? 10 : 11,
        family: monoFont,
        weight: 'normal',
      },
    },
    yAxis: {
      show: true,
      type: view.yAxisType as YAxisType,
      reverse: view.yAxisReverse,
      axisLine: { show: true, color: borderColor, size: 1 },
      tickLine: { show: true, length: 3, color: borderColor, size: 1 },
      tickText: {
        show: true,
        color: textColor,
        size: isCompact ? 10 : 11,
        family: monoFont,
        weight: 'normal',
      },
    },
    separator: {
      size: 1,
      color: borderColor,
      fill: true,
      activeBackgroundColor: 'rgba(52, 168, 124, 0.3)',
    },
    crosshair: {
      show: true,
      horizontal: {
        show: true,
        line: { show: true, style: 'dashed' as LineType, dashedValue: [4, 4], size: 1, color: mutedText },
        text: {
          show: true,
          color: '#F6F0E3',
          size: 11,
          family: monoFont,
          backgroundColor: crosshairBg,
          borderColor: borderColor,
          borderSize: 1,
          borderRadius: 2,
          paddingLeft: 5,
          paddingRight: 5,
          paddingTop: 2,
          paddingBottom: 2,
        },
      },
      vertical: {
        show: true,
        line: { show: true, style: 'dashed' as LineType, dashedValue: [4, 4], size: 1, color: mutedText },
        text: {
          show: true,
          color: '#F6F0E3',
          size: 11,
          family: monoFont,
          backgroundColor: crosshairBg,
          borderColor: borderColor,
          borderSize: 1,
          borderRadius: 2,
          paddingLeft: 5,
          paddingRight: 5,
          paddingTop: 2,
          paddingBottom: 2,
        },
      },
    },
    overlay: {
      line: {
        color: isDark ? '#34A87C' : '#103D2E',
        size: 1.5,
        style: 'solid' as LineType,
        dashedValue: [4, 4],
      },
      point: {
        color: '#F6F0E3',
        borderColor: isDark ? '#34A87C' : '#103D2E',
        borderSize: 2,
        radius: 4,
        activeColor: isDark ? '#34A87C' : '#103D2E',
        activeBorderColor: '#F6F0E3',
        activeBorderSize: 2,
        activeRadius: 5,
      },
      text: {
        color: '#F6F0E3',
        backgroundColor: isDark ? '#103D2E' : '#102E24',
        size: 11,
        family: monoFont,
      },
    },
  };
}

function findClosestBarIndex(dataList: KLineData[], targetTs: number): number {
  const len = dataList.length;
  if (len === 0) return -1;
  let lo = 0;
  let hi = len - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const t = dataList[mid].timestamp;
    if (t === targetTs) return mid;
    if (t < targetTs) lo = mid + 1;
    else hi = mid - 1;
  }
  if (lo >= len) return len - 1;
  if (hi < 0) return 0;
  return Math.abs(dataList[lo].timestamp - targetTs) < Math.abs(targetTs - dataList[hi].timestamp)
    ? lo
    : hi;
}

function extractOverlayStyle(overlay: Overlay, fallback: DrawingStyleConfig): DrawingStyleConfig {
  const line = overlay.styles?.line;
  return {
    color: typeof line?.color === 'string' ? line.color : fallback.color,
    size: typeof line?.size === 'number' ? line.size : fallback.size,
    style: line?.style === 'dashed' ? 'dashed' : 'solid',
  };
}

function toKlineOverlayStyles(style: DrawingStyleConfig) {
  return {
    line: {
      color: style.color,
      size: style.size,
      style: style.style as LineType,
      dashedValue: style.style === 'dashed' ? [5, 4] : [],
    },
    point: {
      borderColor: style.color,
      activeColor: style.color,
    },
  };
}

export interface ChartInstanceProps {
  pane: ChartPaneConfig;
  isActive: boolean;
  showPaneHeader: boolean;
  onSelect: () => void;
}

export default function ChartInstance({
  pane,
  isActive,
  showPaneHeader,
  onSelect,
}: ChartInstanceProps) {
  const theme = useTerminalStore((s) => s.theme);
  const sync = useTerminalStore((s) => s.sync);
  const indicatorParams = useTerminalStore((s) => s.indicatorParams);
  const activeDrawingTool = useTerminalStore((s) => s.activeDrawingTool);
  const setActiveDrawingTool = useTerminalStore((s) => s.setActiveDrawingTool);
  const magnetMode = useTerminalStore((s) => s.magnetMode);
  const defaultDrawingStyle = useTerminalStore((s) => s.defaultDrawingStyle);
  const setSelectedOverlayInfo = useTerminalStore((s) => s.setSelectedOverlayInfo);
  const selectedOverlayInfo = useTerminalStore((s) => s.selectedOverlayInfo);
  const updatePaneView = useTerminalStore((s) => s.updatePaneView);
  const resetPaneView = useTerminalStore((s) => s.resetPaneView);
  const updatePaneIndicators = useTerminalStore((s) => s.updatePaneIndicators);
  const pickTickMode = useTerminalStore((s) => s.pickTickMode);
  const setPickTickMode = useTerminalStore((s) => s.setPickTickMode);
  const pinnedTick = useTerminalStore((s) => s.pinnedTick);
  const setPinnedTick = useTerminalStore((s) => s.setPinnedTick);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<Chart | null>(null);
  const lastCandleRef = useRef<Candle | null>(null);
  const isSyncingCrosshairRef = useRef(false);
  const localWriteDepthRef = useRef(0);
  const activeDraftOverlayIdRef = useRef<string | null>(null);
  const activeSymbolRef = useRef(pane.symbol);
  const activeAssetTypeRef = useRef(pane.assetType);
  const paneRef = useRef(pane);
  const indicatorParamsRef = useRef(indicatorParams);
  const themeRef = useRef(theme);
  const viewRef = useRef(pane.view);
  const syncCrosshairRef = useRef(sync.crosshair);
  const magnetModeRef = useRef(magnetMode);
  const defaultStyleRef = useRef(defaultDrawingStyle);
  const selectedOverlayIdRef = useRef<string | null>(null);
  const onSelectRef = useRef(onSelect);
  const pickTickModeRef = useRef(pickTickMode);
  const pinnedTickRef = useRef(pinnedTick);
  const publishTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [chartReady, setChartReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<ConnectionStatus>('live');
  const [dataSource, setDataSource] = useState<string>('');
  const [reloadNonce, setReloadNonce] = useState(0);
  const [lastCandle, setLastCandle] = useState<Candle | null>(null);
  const [hoverCandle, setHoverCandle] = useState<Candle | null>(null);
  const [countdown, setCountdown] = useState<string>('--:--');
  const [badgeTopPx, setBadgeTopPx] = useState<number | null>(null);
  const [ratioPopoverOpen, setRatioPopoverOpen] = useState(false);
  const [ratioInput, setRatioInput] = useState('');
  const [isCompactWidth, setIsCompactWidth] = useState(false);
  const [candlePaneHeight, setCandlePaneHeight] = useState<number | null>(null);
  const [subPaneBounds, setSubPaneBounds] = useState<{
    ao: { top: number; height: number } | null;
    stoch: { top: number; height: number } | null;
  }>({ ao: null, stoch: null });
  const paneResizeDragRef = useRef<{
    paneId: string;
    startY: number;
    startHeight: number;
    rafId: number | null;
    pendingHeight: number | null;
  } | null>(null);
  const yAxisDragRef = useRef<{ active: boolean; lastY: number; pendingFactor: number; rafId: number | null } | null>(null);
  const badgeRafRef = useRef<number | null>(null);
  const zoomRafRef = useRef<number | null>(null);
  const badgeTopRef = useRef<number | null>(null);
  const lastYAxisTapRef = useRef<{ time: number; y: number } | null>(null);
  const activeDrawingToolRef = useRef(activeDrawingTool);
  const isCompactRef = useRef(false);
  const [contextMenu, setContextMenu] = useState<{
    overlayId: string;
    overlayName: string;
    x: number;
    y: number;
    style: DrawingStyleConfig;
  } | null>(null);
  const [selectedMobileBar, setSelectedMobileBar] = useState<{
    overlayId: string;
    overlayName: string;
    style: DrawingStyleConfig;
  } | null>(null);

  useEffect(() => {
    activeSymbolRef.current = pane.symbol;
    activeAssetTypeRef.current = pane.assetType;
    paneRef.current = pane;
    viewRef.current = pane.view;
  }, [pane]);

  useEffect(() => {
    indicatorParamsRef.current = indicatorParams;
  }, [indicatorParams]);

  useEffect(() => {
    themeRef.current = theme;
  }, [theme]);

  useEffect(() => {
    syncCrosshairRef.current = sync.crosshair;
  }, [sync.crosshair]);

  useEffect(() => {
    magnetModeRef.current = magnetMode;
  }, [magnetMode]);

  useEffect(() => {
    defaultStyleRef.current = defaultDrawingStyle;
  }, [defaultDrawingStyle]);

  useEffect(() => {
    onSelectRef.current = onSelect;
  }, [onSelect]);

  useEffect(() => {
    pickTickModeRef.current = pickTickMode;
  }, [pickTickMode]);

  useEffect(() => {
    pinnedTickRef.current = pinnedTick;
  }, [pinnedTick]);

  useEffect(() => {
    activeDrawingToolRef.current = activeDrawingTool;
  }, [activeDrawingTool]);

  const schedulePublishTickSnapshot = useCallback(() => {
    if (publishTimerRef.current) clearTimeout(publishTimerRef.current);
    publishTimerRef.current = setTimeout(() => {
      const chart = chartRef.current;
      if (!chart) return;
      const dataList = chart.getDataList() as Candle[];
      if (dataList.length === 0) return;

      const curPane = paneRef.current;
      const pin = pinnedTickRef.current;
      let targetIdx = dataList.length - 1;
      if (
        pin &&
        pin.paneId === curPane.id &&
        pin.symbol === curPane.symbol &&
        pin.timeframe === curPane.timeframe
      ) {
        targetIdx = findClosestBarIndex(dataList as KLineData[], pin.timestamp);
      }

      const vr = chart.getVisibleRange();
      const snapshot = extractTickSnapshot({
        candles: dataList,
        targetIndex: targetIdx,
        pane: curPane,
        indicatorParams: indicatorParamsRef.current,
        visibleRange: { from: vr.from, to: vr.to },
        savedDrawings: loadDrawings(curPane.symbol),
      });
      publishActiveTickSnapshot(curPane.id, snapshot);
    }, 400);
  }, []);

  const updateCountdownBadgePosition = useCallback(() => {
    const chart = chartRef.current;
    const candle = lastCandleRef.current;
    if (!chart || !candle) {
      if (badgeTopRef.current !== null) {
        badgeTopRef.current = null;
        setBadgeTopPx(null);
      }
      return;
    }
    try {
      const coord = chart.convertToPixel(
        { value: candle.close },
        { paneId: CANDLE_PANE_ID },
      ) as { y?: number };
      if (typeof coord?.y === 'number' && Number.isFinite(coord.y) && coord.y > 0 && coord.y < 1400) {
        const nextTop = Math.round(coord.y + 12);
        if (nextTop !== badgeTopRef.current) {
          badgeTopRef.current = nextTop;
          setBadgeTopPx(nextTop);
        }
      } else if (badgeTopRef.current !== null) {
        badgeTopRef.current = null;
        setBadgeTopPx(null);
      }
    } catch {
      if (badgeTopRef.current !== null) {
        badgeTopRef.current = null;
        setBadgeTopPx(null);
      }
    }
  }, []);

  const persistOverlay = useCallback((overlay: Overlay) => {
    const sym = activeSymbolRef.current;
    const drawing: SavedDrawing = {
      id: overlay.id,
      symbol: sym,
      name: overlay.name,
      points: overlay.points.map((p) => ({
        timestamp: typeof p.timestamp === 'number' ? p.timestamp : undefined,
        value: typeof p.value === 'number' ? p.value : undefined,
      })),
      styles: (overlay.styles ?? undefined) as Record<string, unknown> | undefined,
    };
    localWriteDepthRef.current += 1;
    saveDrawing(drawing);
    localWriteDepthRef.current = Math.max(0, localWriteDepthRef.current - 1);
    schedulePublishTickSnapshot();
  }, [schedulePublishTickSnapshot]);

  const attachOverlayCallbacks = useCallback(
    (overlaySpec: Partial<Overlay>) => {
      return {
        ...overlaySpec,
        extendData: { assetType: activeAssetTypeRef.current },
        onDrawEnd: (event: { overlay: Overlay }) => {
          activeDraftOverlayIdRef.current = null;
          persistOverlay(event.overlay);
          setActiveDrawingTool(null);
          return false;
        },
        onPressedMoveEnd: (event: { overlay: Overlay }) => {
          persistOverlay(event.overlay);
          return false;
        },
        onRightClick: (event: {
          overlay: Overlay;
          pageX?: number;
          pageY?: number;
          preventDefault?: () => void;
        }) => {
          event.preventDefault?.();
          onSelectRef.current();
          selectedOverlayIdRef.current = event.overlay.id;
          setSelectedOverlayInfo({ paneId: pane.id, overlayId: event.overlay.id });
          const st = extractOverlayStyle(event.overlay, defaultStyleRef.current);
          setContextMenu({
            overlayId: event.overlay.id,
            overlayName: event.overlay.name,
            x: event.pageX ?? 200,
            y: event.pageY ?? 200,
            style: st,
          });
          return true;
        },
        onSelected: (event: { overlay: Overlay }) => {
          selectedOverlayIdRef.current = event.overlay.id;
          setSelectedOverlayInfo({ paneId: pane.id, overlayId: event.overlay.id });
          const st = extractOverlayStyle(event.overlay, defaultStyleRef.current);
          setSelectedMobileBar({
            overlayId: event.overlay.id,
            overlayName: event.overlay.name,
            style: st,
          });
          return false;
        },
        onDeselected: (event: { overlay: Overlay }) => {
          if (selectedOverlayIdRef.current === event.overlay.id) {
            selectedOverlayIdRef.current = null;
            setSelectedOverlayInfo(null);
          }
          setSelectedMobileBar((prev) =>
            prev?.overlayId === event.overlay.id ? null : prev,
          );
          return false;
        },
      };
    },
    [pane.id, persistOverlay, setActiveDrawingTool, setSelectedOverlayInfo],
  );

  const loadPersistedOverlaysIntoChart = useCallback(
    (chart: Chart, symbol: string) => {
      chart.removeOverlay();
      const saved = loadDrawings(symbol);
      for (const d of saved) {
        try {
          chart.createOverlay(
            attachOverlayCallbacks({
              id: d.id,
              name: d.name,
              points: d.points.map((p) => ({
                timestamp: p.timestamp,
                value: p.value,
              })),
              styles: d.styles as Overlay['styles'],
              mode: 'normal' as OverlayMode,
            }) as Parameters<Chart['createOverlay']>[0],
            CANDLE_PANE_ID,
          );
        } catch {
          // Skip corrupted saved overlay entries
        }
      }
    },
    [attachOverlayCallbacks],
  );

  // Initialize klinecharts once on client
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    let cancelled = false;
    let instance: Chart | null = null;
    let resizeObserver: ResizeObserver | null = null;
    let kcRef: typeof import('klinecharts') | null = null;

    const handleCrosshairAction = (raw: unknown) => {
      const data = raw as Crosshair | undefined;
      if (data?.kLineData) {
        setHoverCandle(data.kLineData as Candle);
      } else {
        setHoverCandle(null);
      }
      if (!isSyncingCrosshairRef.current && syncCrosshairRef.current) {
        emitCrosshairSync({
          sourcePaneId: pane.id,
          timestamp: data?.kLineData?.timestamp ?? null,
          dataIndex: data?.dataIndex ?? null,
        });
      }
    };

    const handleZoomAction = () => {
      const v = viewRef.current;
      if (instance && v.lockRatio && v.lockedPricePerBar && v.lockedPricePerBar > 0) {
        if (zoomRafRef.current === null) {
          zoomRafRef.current = requestAnimationFrame(() => {
            zoomRafRef.current = null;
            const curV = viewRef.current;
            if (instance && curV.lockRatio && curV.lockedPricePerBar && curV.lockedPricePerBar > 0) {
              applyLockedPriceToBarRatioFast(instance, curV.lockedPricePerBar);
            }
          });
        }
      }
      if (badgeRafRef.current === null) {
        badgeRafRef.current = requestAnimationFrame(() => {
          badgeRafRef.current = null;
          updateCountdownBadgePosition();
        });
      }
      schedulePublishTickSnapshot();
    };

    const handleVisibleRangeChange = () => {
      if (badgeRafRef.current === null) {
        badgeRafRef.current = requestAnimationFrame(() => {
          badgeRafRef.current = null;
          updateCountdownBadgePosition();
        });
      }
      schedulePublishTickSnapshot();
    };

    const syncMeasuredPaneBounds = (targetChart: Chart) => {
      const nextCandleH = getCandlePaneHeight(targetChart);
      if (nextCandleH > 0) setCandlePaneHeight(nextCandleH);
      setSubPaneBounds({
        ao: getPaneTopAndHeight(targetChart, AO_PANE_ID),
        stoch: getPaneTopAndHeight(targetChart, STOCH_RSI_PANE_ID),
      });
    };

    const handlePaneDrag = () => {
      if (instance) {
        ensureIntegerPaneBounds(instance);
        syncMeasuredPaneBounds(instance);
      }
      updateCountdownBadgePosition();
    };

    const handleCandleBarClick = (raw: unknown) => {
      const evt = raw as { data?: { kLineData?: KLineData; dataIndex?: number }; kLineData?: KLineData; dataIndex?: number } | undefined;
      const bar = evt?.data?.kLineData ?? evt?.kLineData;
      const idx = evt?.data?.dataIndex ?? evt?.dataIndex;
      if (!bar || typeof idx !== 'number') return;
      if (pickTickModeRef.current) {
        onSelectRef.current();
        setPinnedTick({
          paneId: paneRef.current.id,
          symbol: paneRef.current.symbol,
          timeframe: paneRef.current.timeframe,
          timestamp: bar.timestamp,
          index: idx,
        });
        setPickTickMode(false);
      }
    };

    void import('klinecharts').then((kc) => {
      if (cancelled || !containerRef.current) return;
      kcRef = kc;
      registerCustomChartsAssets(kc);

      const initCompact = containerRef.current.clientWidth > 0 && containerRef.current.clientWidth < 560;
      isCompactRef.current = initCompact;
      setIsCompactWidth(initCompact);

      const chart = kc.init(containerRef.current, {
        styles: buildChartStyles(themeRef.current, viewRef.current, initCompact),
        thousandsSeparator: ',',
      });
      if (!chart) return;

      instance = chart;
      chartRef.current = chart;

      chart.subscribeAction('onCrosshairChange' as ActionType, handleCrosshairAction);
      chart.subscribeAction('onZoom' as ActionType, handleZoomAction);
      chart.subscribeAction('onVisibleRangeChange' as ActionType, handleVisibleRangeChange);
      chart.subscribeAction('onPaneDrag' as ActionType, handlePaneDrag);
      chart.subscribeAction('onCandleBarClick' as ActionType, handleCandleBarClick);

      ensureIntegerPaneBounds(chart);
      syncMeasuredPaneBounds(chart);

      resizeObserver = new ResizeObserver(() => {
        chart.resize();
        ensureIntegerPaneBounds(chart);
        const width = containerRef.current?.clientWidth ?? 0;
        const nextCompact = width > 0 && width < 560;
        if (nextCompact !== isCompactRef.current) {
          isCompactRef.current = nextCompact;
          setIsCompactWidth(nextCompact);
          chart.setStyles(buildChartStyles(themeRef.current, viewRef.current, nextCompact));
          ensureIntegerPaneBounds(chart);
        }
        syncMeasuredPaneBounds(chart);
        const v = viewRef.current;
        if (v.lockRatio && v.lockedPricePerBar && v.lockedPricePerBar > 0) {
          applyLockedPriceToBarRatioFast(chart, v.lockedPricePerBar);
        }
        updateCountdownBadgePosition();
      });
      resizeObserver.observe(containerRef.current);
      setChartReady(true);
    });

    return () => {
      cancelled = true;
      setChartReady(false);
      if (publishTimerRef.current) clearTimeout(publishTimerRef.current);
      if (badgeRafRef.current !== null) {
        cancelAnimationFrame(badgeRafRef.current);
        badgeRafRef.current = null;
      }
      if (zoomRafRef.current !== null) {
        cancelAnimationFrame(zoomRafRef.current);
        zoomRafRef.current = null;
      }
      resizeObserver?.disconnect();
      if (instance && kcRef) {
        instance.unsubscribeAction('onCrosshairChange' as ActionType, handleCrosshairAction);
        instance.unsubscribeAction('onZoom' as ActionType, handleZoomAction);
        instance.unsubscribeAction('onVisibleRangeChange' as ActionType, handleVisibleRangeChange);
        instance.unsubscribeAction('onPaneDrag' as ActionType, handlePaneDrag);
        instance.unsubscribeAction('onCandleBarClick' as ActionType, handleCandleBarClick);
        kcRef.dispose(instance);
      }
      chartRef.current = null;
    };
  }, [pane.id, updateCountdownBadgePosition, schedulePublishTickSnapshot, setPinnedTick, setPickTickMode]);

  // Apply Shift+Wheel vertical Y-axis zoom on the chart container
  useEffect(() => {
    const el = containerRef.current;
    if (!el || !chartReady) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.shiftKey) return;
      const chart = chartRef.current;
      if (!chart) return;
      e.preventDefault();
      e.stopPropagation();
      const factor = e.deltaY > 0 ? 1.12 : 0.89;
      const nextRatio = zoomVerticalYAxisFast(chart, factor);
      if (nextRatio !== null && nextRatio > 0) {
        const lockOn = viewRef.current.lockRatio;
        updatePaneView(pane.id, {
          autoScale: false,
          ...(lockOn ? { lockedPricePerBar: nextRatio } : {}),
        });
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false, capture: true });
    return () => el.removeEventListener('wheel', onWheel, { capture: true });
  }, [chartReady, pane.id, updatePaneView]);

  // Smooth 60fps mobile touch vertical panning on candle_pane ONLY when in Manual or Lock mode
  useEffect(() => {
    const el = containerRef.current;
    if (!el || !chartReady) return;

    let active = false;
    let lastY = 0;
    let pendingDy = 0;
    let rafId: number | null = null;

    const onTouchStart = (e: TouchEvent) => {
      const chart = chartRef.current;
      if (!chart || e.touches.length !== 1) {
        active = false;
        return;
      }
      if (activeDrawingToolRef.current || pickTickModeRef.current) {
        active = false;
        return;
      }
      // In Auto mode, defer 100% to klinecharts' native touch panning
      if (isCandleYAxisAuto(chart)) {
        active = false;
        return;
      }
      const rect = el.getBoundingClientRect();
      const touch = e.touches[0];
      const localX = touch.clientX - rect.left;
      const localY = touch.clientY - rect.top;
      const candleH = getCandlePaneHeight(chart);
      if (candleH <= 0 || localY >= candleH || localX >= rect.width - 70) {
        active = false;
        return;
      }
      active = true;
      lastY = touch.clientY;
      pendingDy = 0;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!active || e.touches.length !== 1) return;
      const chart = chartRef.current;
      if (!chart || isCandleYAxisAuto(chart)) {
        active = false;
        return;
      }
      const touch = e.touches[0];
      const dy = touch.clientY - lastY;
      lastY = touch.clientY;
      if (Math.abs(dy) < 0.25) return;
      pendingDy += dy;
      if (rafId === null) {
        rafId = requestAnimationFrame(() => {
          rafId = null;
          const dyToApply = pendingDy;
          pendingDy = 0;
          const curChart = chartRef.current;
          if (!curChart || Math.abs(dyToApply) < 0.25) return;
          panVerticalYAxisFast(curChart, dyToApply);
          updateCountdownBadgePosition();
        });
      }
    };

    const onTouchEnd = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      active = false;
      pendingDy = 0;
    };

    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: true });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('touchcancel', onTouchEnd, { passive: true });

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [chartReady, updateCountdownBadgePosition]);

  // Apply theme & Y-axis scale-type changes ONLY (never rebuild styles on ratio/auto drags)
  useEffect(() => {
    const chart = chartRef.current;
    if (!chartReady || !chart) return;
    chart.setStyles(buildChartStyles(theme, viewRef.current, isCompactWidth));
    try {
      chart.overrideIndicator(
        { name: 'AUTO_FIB', extendData: { assetType: pane.assetType, theme } },
        CANDLE_PANE_ID,
      );
      chart.overrideIndicator(
        { name: 'HL_MARKER', extendData: { assetType: pane.assetType, theme } },
        CANDLE_PANE_ID,
      );
      chart.overrideIndicator(
        { name: 'VOL_PROFILE', extendData: { assetType: pane.assetType, theme } },
        CANDLE_PANE_ID,
      );
    } catch {
      // Indicator might not be mounted yet
    }
    const v = viewRef.current;
    if (v.lockRatio && v.lockedPricePerBar && v.lockedPricePerBar > 0) {
      applyLockedPriceToBarRatio(chart, v.lockedPricePerBar);
    }
  }, [chartReady, theme, pane.assetType, pane.view.yAxisType, pane.view.yAxisReverse, isCompactWidth]);

  // Sync indicators to chart instance
  useEffect(() => {
    const chart = chartRef.current;
    if (!chartReady || !chart) return;

    const indicators = pane.indicators;

    const ensureMain = (
      name: string,
      enabled: boolean,
      calcParams?: number[],
      extendData?: Record<string, unknown>,
    ) => {
      if (enabled) {
        const existing = chart.getIndicatorByPaneId(CANDLE_PANE_ID, name);
        if (existing) {
          chart.overrideIndicator(
            { name, ...(calcParams ? { calcParams } : {}), ...(extendData ? { extendData } : {}) },
            CANDLE_PANE_ID,
          );
        } else {
          chart.createIndicator(
            { name, ...(calcParams ? { calcParams } : {}), ...(extendData ? { extendData } : {}) },
            true,
            { id: CANDLE_PANE_ID },
          );
        }
      } else {
        chart.removeIndicator(CANDLE_PANE_ID, name);
      }
    };

    ensureMain('VOL_OVERLAY', indicators.volume);
    ensureMain(
      'VOL_PROFILE',
      indicators.volumeProfile,
      [indicatorParams.vpRows, indicatorParams.vpValueAreaPct],
      { assetType: pane.assetType, theme },
    );
    ensureMain(
      'AUTO_FIB',
      indicators.autoFib,
      [indicatorParams.autoFibLookback, indicatorParams.autoFibUseVisibleRange ? 1 : 0],
      { assetType: pane.assetType, theme },
    );
    ensureMain('HL_MARKER', indicators.highLowMarker, [], {
      assetType: pane.assetType,
      theme,
    });
    ensureMain('CUSTOM_VWAP', indicators.vwap);
    ensureMain('EMA_LINE', indicators.ema.length > 0, indicators.ema);

    // Sub-pane 1: Awesome Oscillator
    if (indicators.ao) {
      const aoParams = [indicatorParams.aoFast, indicatorParams.aoSlow];
      const existing = chart.getIndicatorByPaneId(AO_PANE_ID, 'CUSTOM_AO');
      if (existing) {
        chart.overrideIndicator({ name: 'CUSTOM_AO', calcParams: aoParams }, AO_PANE_ID);
      } else {
        chart.createIndicator(
          { name: 'CUSTOM_AO', calcParams: aoParams },
          false,
          { id: AO_PANE_ID, height: 88, minHeight: 54 },
        );
      }
    } else {
      chart.removeIndicator(AO_PANE_ID);
    }

    // Sub-pane 2: Stochastic RSI
    if (indicators.stochRsi) {
      const srParams = [
        indicatorParams.stochSmoothK,
        indicatorParams.stochSmoothD,
        indicatorParams.stochRsiLength,
        indicatorParams.stochLength,
      ];
      const existing = chart.getIndicatorByPaneId(STOCH_RSI_PANE_ID, 'CUSTOM_STOCH_RSI');
      if (existing) {
        chart.overrideIndicator(
          { name: 'CUSTOM_STOCH_RSI', calcParams: srParams },
          STOCH_RSI_PANE_ID,
        );
      } else {
        chart.createIndicator(
          { name: 'CUSTOM_STOCH_RSI', calcParams: srParams },
          false,
          { id: STOCH_RSI_PANE_ID, height: 98, minHeight: 58 },
        );
      }
    } else {
      chart.removeIndicator(STOCH_RSI_PANE_ID);
    }

    requestAnimationFrame(() => {
      const nextH = getCandlePaneHeight(chart);
      if (nextH > 0) setCandlePaneHeight(nextH);
      setSubPaneBounds({
        ao: getPaneTopAndHeight(chart, AO_PANE_ID),
        stoch: getPaneTopAndHeight(chart, STOCH_RSI_PANE_ID),
      });
    });
    schedulePublishTickSnapshot();
  }, [chartReady, pane.assetType, pane.indicators, indicatorParams, theme, schedulePublishTickSnapshot]);

  // Publish tick snapshot whenever pinnedTick changes
  useEffect(() => {
    if (!chartReady) return;
    schedulePublishTickSnapshot();
  }, [chartReady, pinnedTick, schedulePublishTickSnapshot]);

  // Fetch historical klines & start real-time stream/polling
  useEffect(() => {
    const chart = chartRef.current;
    if (!chartReady || !chart) return;

    let cancelled = false;
    let wsClient: BinanceWsClient | null = null;
    let pollTimer: ReturnType<typeof setInterval> | null = null;

    const loadData = async () => {
      setLoading(true);
      setError(null);
      setHoverCandle(null);

      try {
        const qs = new URLSearchParams({
          symbol: pane.symbol,
          assetType: pane.assetType,
          timeframe: pane.timeframe,
        });
        const res = await fetch(`/api/klines?${qs.toString()}`, { cache: 'no-store' });
        const json = (await res.json()) as KlinesApiResponse;

        if (cancelled) return;
        if (!res.ok || !Array.isArray(json.candles) || json.candles.length === 0) {
          throw new Error(json.error ?? `No candle data available for ${pane.symbol}`);
        }

        const candles = json.candles;
        const latest = candles[candles.length - 1];
        const precision = getPricePrecision(latest.close, pane.assetType);
        const volPrecision = getVolumePrecision(pane.assetType);

        chart.setPriceVolumePrecision(precision, volPrecision);
        chart.applyNewData(candles, false);
        lastCandleRef.current = latest;
        setLastCandle(latest);
        setDataSource(json.source);
        setLoading(false);

        loadPersistedOverlaysIntoChart(chart, pane.symbol);
        requestAnimationFrame(() => {
          updateCountdownBadgePosition();
          schedulePublishTickSnapshot();
        });

        // Start real-time updates
        if (pane.assetType === 'CRYPTO_USDT') {
          setStatus('live');
          wsClient = new BinanceWsClient({
            symbol: pane.symbol,
            timeframe: pane.timeframe,
            onCandle: (bar) => {
              if (cancelled || !chartRef.current) return;
              chartRef.current.updateData(bar);
              lastCandleRef.current = bar;
              setLastCandle(bar);
              updateCountdownBadgePosition();
              schedulePublishTickSnapshot();
            },
            onStatus: (st) => {
              if (!cancelled) setStatus(st);
            },
          });
          wsClient.connect();
        } else if (pane.assetType === 'CRYPTO_IDR') {
          setStatus('polling');
          const pollIdr = async () => {
            if (cancelled || document.hidden || !chartRef.current) return;
            try {
              const tRes = await fetch(
                `/api/ticker?items=${encodeURIComponent(`${pane.symbol}:CRYPTO_IDR`)}`,
                { cache: 'no-store' },
              );
              if (!tRes.ok) return;
              const tJson = (await tRes.json()) as TickerApiResponse;
              const q = tJson.tickers[pane.symbol];
              const cur = lastCandleRef.current;
              if (!q || !cur || !Number.isFinite(q.price)) return;

              const bucketTs = getBucketStart(Date.now(), pane.timeframe);
              let updated: Candle;
              if (bucketTs > cur.timestamp) {
                updated = {
                  timestamp: bucketTs,
                  open: cur.close,
                  high: Math.max(cur.close, q.price),
                  low: Math.min(cur.close, q.price),
                  close: q.price,
                  volume: 0,
                };
              } else {
                updated = {
                  ...cur,
                  high: Math.max(cur.high, q.price),
                  low: Math.min(cur.low, q.price),
                  close: q.price,
                };
              }
              chartRef.current.updateData(updated);
              lastCandleRef.current = updated;
              setLastCandle(updated);
              updateCountdownBadgePosition();
              schedulePublishTickSnapshot();
            } catch {
              // Keep existing candles
            }
          };
          pollTimer = setInterval(pollIdr, 4000);
        } else {
          setStatus('delayed');
          const pollIdx = async () => {
            if (cancelled || document.hidden || !chartRef.current) return;
            if (!isIdxMarketOpen()) return;
            try {
              const tRes = await fetch(
                `/api/ticker?items=${encodeURIComponent(`${pane.symbol}:IDX_STOCK`)}`,
                { cache: 'no-store' },
              );
              if (!tRes.ok) return;
              const tJson = (await tRes.json()) as TickerApiResponse;
              const q = tJson.tickers[pane.symbol];
              const cur = lastCandleRef.current;
              if (!q || !cur || !Number.isFinite(q.price)) return;
              const updated: Candle = {
                ...cur,
                high: Math.max(cur.high, q.price),
                low: Math.min(cur.low, q.price),
                close: q.price,
              };
              chartRef.current.updateData(updated);
              lastCandleRef.current = updated;
              setLastCandle(updated);
              updateCountdownBadgePosition();
              schedulePublishTickSnapshot();
            } catch {
              // Keep existing data
            }
          };
          pollTimer = setInterval(pollIdx, 60_000);
        }
      } catch (err) {
        if (cancelled) return;
        setLoading(false);
        setStatus('error');
        setError(err instanceof Error ? err.message : 'Failed to load market data');
      }
    };

    void loadData();

    return () => {
      cancelled = true;
      wsClient?.close();
      if (pollTimer) clearInterval(pollTimer);
    };
  }, [
    chartReady,
    pane.symbol,
    pane.assetType,
    pane.timeframe,
    reloadNonce,
    loadPersistedOverlaysIntoChart,
    updateCountdownBadgePosition,
    schedulePublishTickSnapshot,
  ]);

  // Countdown 1-second timer
  useEffect(() => {
    const tick = () => {
      const c = lastCandleRef.current;
      setCountdown(getCandleCountdown(c?.timestamp, pane.timeframe));
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [pane.timeframe, lastCandle]);

  // Crosshair sync subscriber
  useEffect(() => {
    if (!chartReady) return;
    return subscribeCrosshairSync((evt) => {
      if (evt.sourcePaneId === pane.id || !syncCrosshairRef.current) return;
      const chart = chartRef.current;
      if (!chart) return;

      isSyncingCrosshairRef.current = true;
      try {
        if (evt.timestamp === null) {
          chart.executeAction('onCrosshairChange' as ActionType, { paneId: CANDLE_PANE_ID });
          return;
        }
        const dataList = chart.getDataList();
        const idx = findClosestBarIndex(dataList, evt.timestamp);
        if (idx < 0) return;
        const coord = chart.convertToPixel(
          { dataIndex: idx },
          { paneId: CANDLE_PANE_ID },
        ) as { x?: number };
        if (typeof coord?.x === 'number' && Number.isFinite(coord.x)) {
          chart.executeAction('onCrosshairChange' as ActionType, {
            x: coord.x,
            y: 120,
            paneId: CANDLE_PANE_ID,
          });
        }
      } finally {
        isSyncingCrosshairRef.current = false;
      }
    });
  }, [chartReady, pane.id]);

  // Multi-pane & backup drawings sync subscriber
  useEffect(() => {
    if (!chartReady) return;
    return subscribeDrawingsChange((changedSymbol) => {
      if (localWriteDepthRef.current > 0) return;
      if (changedSymbol !== activeSymbolRef.current.toUpperCase()) return;
      const chart = chartRef.current;
      if (!chart) return;
      loadPersistedOverlaysIntoChart(chart, changedSymbol);
      schedulePublishTickSnapshot();
    });
  }, [chartReady, loadPersistedOverlaysIntoChart, schedulePublishTickSnapshot]);

  // Activate selected drawing tool on the active pane
  useEffect(() => {
    const chart = chartRef.current;
    if (!chartReady || !chart) return;

    if (activeDraftOverlayIdRef.current) {
      try {
        chart.removeOverlay({ id: activeDraftOverlayIdRef.current });
      } catch {
        // Ignore if already removed
      }
      activeDraftOverlayIdRef.current = null;
    }

    if (!isActive || !activeDrawingTool) return;

    const createdId = chart.createOverlay(
      attachOverlayCallbacks({
        name: activeDrawingTool,
        mode: (magnetModeRef.current ? 'weak_magnet' : 'normal') as OverlayMode,
        modeSensitivity: 10,
        styles: toKlineOverlayStyles(defaultStyleRef.current),
      }) as Parameters<Chart['createOverlay']>[0],
      CANDLE_PANE_ID,
    );

    if (typeof createdId === 'string') {
      activeDraftOverlayIdRef.current = createdId;
    }
  }, [chartReady, isActive, activeDrawingTool, attachOverlayCallbacks]);

  // Apply magnetMode change live to any active draft overlay
  useEffect(() => {
    const chart = chartRef.current;
    const draftId = activeDraftOverlayIdRef.current;
    if (!chart || !draftId) return;
    chart.overrideOverlay({
      id: draftId,
      mode: (magnetMode ? 'weak_magnet' : 'normal') as OverlayMode,
    });
  }, [magnetMode]);

  // Handle Delete/Backspace for selected overlay in this pane
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Delete' && e.key !== 'Backspace') return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }
      if (!selectedOverlayInfo || selectedOverlayInfo.paneId !== pane.id) return;
      const chart = chartRef.current;
      if (!chart) return;
      const oid = selectedOverlayInfo.overlayId;
      e.preventDefault();
      chart.removeOverlay({ id: oid });
      deleteDrawing(activeSymbolRef.current, oid);
      selectedOverlayIdRef.current = null;
      setSelectedOverlayInfo(null);
      setContextMenu(null);
      setSelectedMobileBar(null);
      schedulePublishTickSnapshot();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pane.id, selectedOverlayInfo, setSelectedOverlayInfo, schedulePublishTickSnapshot]);

  const handleUpdateOverlayStyle = useCallback(
    (overlayId: string, patch: Partial<DrawingStyleConfig>) => {
      const chart = chartRef.current;
      if (!chart) return;
      const overlay = chart.getOverlayById(overlayId);
      if (!overlay) return;
      const merged = { ...extractOverlayStyle(overlay, defaultStyleRef.current), ...patch };
      chart.overrideOverlay({ id: overlayId, styles: toKlineOverlayStyles(merged) });
      const updatedOverlay = chart.getOverlayById(overlayId);
      if (updatedOverlay) persistOverlay(updatedOverlay);
      setContextMenu((prev) =>
        prev && prev.overlayId === overlayId ? { ...prev, style: merged } : prev,
      );
      setSelectedMobileBar((prev) =>
        prev && prev.overlayId === overlayId ? { ...prev, style: merged } : prev,
      );
    },
    [persistOverlay],
  );

  const handleToggleRay = useCallback(
    (overlayId: string) => {
      const chart = chartRef.current;
      if (!chart) return;
      const overlay = chart.getOverlayById(overlayId);
      if (!overlay) return;
      if (overlay.name !== 'segment' && overlay.name !== 'rayLine') return;
      const targetName = overlay.name === 'segment' ? 'rayLine' : 'segment';
      const points = overlay.points.map((p) => ({
        timestamp: p.timestamp,
        value: p.value,
      }));
      const style = extractOverlayStyle(overlay, defaultStyleRef.current);

      chart.removeOverlay({ id: overlayId });
      deleteDrawing(activeSymbolRef.current, overlayId);

      const newId = chart.createOverlay(
        attachOverlayCallbacks({
          name: targetName,
          points,
          styles: toKlineOverlayStyles(style) as Overlay['styles'],
          mode: 'normal' as OverlayMode,
        }) as Parameters<Chart['createOverlay']>[0],
        CANDLE_PANE_ID,
      );

      if (typeof newId === 'string') {
        const created = chart.getOverlayById(newId);
        if (created) persistOverlay(created);
      }
      setContextMenu(null);
      setSelectedMobileBar(null);
      setSelectedOverlayInfo(null);
    },
    [attachOverlayCallbacks, persistOverlay, setSelectedOverlayInfo],
  );

  const handleDeleteOverlay = useCallback(
    (overlayId: string) => {
      const chart = chartRef.current;
      if (!chart) return;
      chart.removeOverlay({ id: overlayId });
      deleteDrawing(activeSymbolRef.current, overlayId);
      selectedOverlayIdRef.current = null;
      setSelectedOverlayInfo(null);
      setContextMenu(null);
      setSelectedMobileBar(null);
      schedulePublishTickSnapshot();
    },
    [setSelectedOverlayInfo, schedulePublishTickSnapshot],
  );

  const handleToggleLockRatio = () => {
    const chart = chartRef.current;
    if (!chart) return;
    if (pane.view.lockRatio) {
      // Unlock geometric ratio, stay in Manual mode (do NOT snap back to Auto)
      updatePaneView(pane.id, { lockRatio: false, lockedPricePerBar: null, autoScale: false });
    } else {
      const ratio = capturePriceToBarRatio(chart);
      if (ratio !== null && ratio > 0) {
        updatePaneView(pane.id, { lockRatio: true, lockedPricePerBar: ratio, autoScale: false });
      }
    }
  };

  const handleApplyCustomRatio = (e: React.FormEvent) => {
    e.preventDefault();
    const chart = chartRef.current;
    const val = Number(ratioInput);
    if (!chart || !Number.isFinite(val) || val <= 0) return;
    updatePaneView(pane.id, { lockRatio: true, lockedPricePerBar: val, autoScale: false });
    applyLockedPriceToBarRatio(chart, val);
    setRatioPopoverOpen(false);
  };

  const displayCandle = hoverCandle ?? lastCandle;
  const isUpCandle = displayCandle ? displayCandle.close >= displayCandle.open : true;
  const candleColorClass = isUpCandle ? 'text-[var(--tv-up)]' : 'text-[var(--tv-down)]';
  const isPinnedOnThisPane =
    pinnedTick !== null &&
    pinnedTick.paneId === pane.id &&
    pinnedTick.symbol === pane.symbol &&
    pinnedTick.timeframe === pane.timeframe;

  const statusMeta = (() => {
    switch (status) {
      case 'live':
        return { dot: 'bg-[var(--tv-up)]', text: 'Live', textClass: 'text-[var(--tv-up)]' };
      case 'polling':
        return {
          dot: 'bg-[var(--tv-accent)]',
          text: dataSource === 'indodax_synthetic' ? 'Synthetic' : 'Polling',
          textClass: 'text-[var(--tv-muted)]',
        };
      case 'delayed':
        return { dot: 'bg-[var(--tv-gold)]', text: 'Delayed ~15m', textClass: 'text-[var(--tv-gold)]' };
      case 'reconnecting':
        return {
          dot: 'bg-[var(--tv-gold)] animate-pulse',
          text: 'Reconnecting...',
          textClass: 'text-[var(--tv-gold)]',
        };
      case 'error':
        return { dot: 'bg-[var(--tv-down)]', text: 'Error', textClass: 'text-[var(--tv-down)]' };
    }
  })();

  const formattedRatio =
    pane.view.lockedPricePerBar !== null && Number.isFinite(pane.view.lockedPricePerBar)
      ? pane.view.lockedPricePerBar >= 1
        ? pane.view.lockedPricePerBar.toFixed(2)
        : pane.view.lockedPricePerBar.toPrecision(3)
      : '';

  const handleYAxisPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!chartRef.current) return;
    e.preventDefault();
    e.stopPropagation();

    // Reliable mobile double-tap detection (mobile browsers often skip dblclick on touch-none)
    const now = e.timeStamp;
    const lastTap = lastYAxisTapRef.current;
    if (lastTap && now - lastTap.time < 300 && Math.abs(e.clientY - lastTap.y) < 18) {
      lastYAxisTapRef.current = null;
      handleYAxisDoubleClick();
      return;
    }
    lastYAxisTapRef.current = { time: now, y: e.clientY };

    e.currentTarget.setPointerCapture(e.pointerId);
    yAxisDragRef.current = { active: true, lastY: e.clientY, pendingFactor: 1, rafId: null };
  };

  const handleYAxisPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = yAxisDragRef.current;
    const chart = chartRef.current;
    if (!drag?.active || !chart) return;
    e.preventDefault();
    const dy = e.clientY - drag.lastY;
    drag.lastY = e.clientY;
    if (Math.abs(dy) < 0.25) return;
    // Coalesce pointer moves into a single rAF frame for silky 60fps dragging
    drag.pendingFactor *= Math.exp(dy * 0.0085);
    if (drag.rafId === null) {
      drag.rafId = requestAnimationFrame(() => {
        const curDrag = yAxisDragRef.current;
        const curChart = chartRef.current;
        if (!curDrag || !curChart) return;
        const factor = curDrag.pendingFactor;
        curDrag.pendingFactor = 1;
        curDrag.rafId = null;
        const nextRatio = zoomVerticalYAxisFast(curChart, factor);
        if (nextRatio !== null && nextRatio > 0) {
          viewRef.current = {
            ...viewRef.current,
            autoScale: false,
            ...(viewRef.current.lockRatio ? { lockedPricePerBar: nextRatio } : {}),
          };
        }
        updateCountdownBadgePosition();
      });
    }
  };

  const handleYAxisPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = yAxisDragRef.current;
    if (!drag?.active) return;
    if (drag.rafId !== null) {
      cancelAnimationFrame(drag.rafId);
    }
    const chart = chartRef.current;
    if (chart && Math.abs(drag.pendingFactor - 1) > 0.001) {
      const nextRatio = zoomVerticalYAxisFast(chart, drag.pendingFactor);
      if (nextRatio !== null && nextRatio > 0 && viewRef.current.lockRatio) {
        viewRef.current = { ...viewRef.current, lockedPricePerBar: nextRatio };
      }
    }
    yAxisDragRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore release errors
    }
    if (chart) {
      finalizeYAxisLayout(chart);
    }
    updateCountdownBadgePosition();
    if (viewRef.current.autoScale !== false || viewRef.current.lockRatio) {
      updatePaneView(pane.id, {
        autoScale: false,
        ...(viewRef.current.lockRatio ? { lockedPricePerBar: viewRef.current.lockedPricePerBar } : {}),
      });
    }
  };

  const handleYAxisDoubleClick = () => {
    if (!chartRef.current) return;
    updatePaneView(pane.id, { autoScale: true, lockRatio: false, lockedPricePerBar: null });
    resetYAxisAutoScale(chartRef.current);
  };

  const handleStepVerticalZoom = (scaleFactor: number) => {
    if (!chartRef.current) return;
    const nextRatio = zoomVerticalYAxis(chartRef.current, scaleFactor);
    if (nextRatio !== null && nextRatio > 0) {
      const lockOn = pane.view.lockRatio;
      updatePaneView(pane.id, {
        autoScale: false,
        ...(lockOn ? { lockedPricePerBar: nextRatio } : {}),
      });
      setRatioInput(nextRatio >= 1 ? nextRatio.toFixed(2) : nextRatio.toPrecision(4));
      updateCountdownBadgePosition();
    }
  };

  const handleSubPaneResizeDown = (paneId: string, e: React.PointerEvent<HTMLDivElement>) => {
    const chart = chartRef.current;
    if (!chart) return;
    const cur = getPaneTopAndHeight(chart, paneId);
    if (!cur) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    paneResizeDragRef.current = {
      paneId,
      startY: e.clientY,
      startHeight: cur.height,
      rafId: null,
      pendingHeight: null,
    };
  };

  const handleSubPaneResizeMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = paneResizeDragRef.current;
    const chart = chartRef.current;
    if (!drag || !chart) return;
    e.preventDefault();
    e.stopPropagation();
    // Dragging separator UP increases the sub-pane height below it
    const delta = drag.startY - e.clientY;
    drag.pendingHeight = drag.startHeight + delta;
    if (drag.rafId === null) {
      drag.rafId = requestAnimationFrame(() => {
        const curDrag = paneResizeDragRef.current;
        const curChart = chartRef.current;
        if (!curDrag || !curChart || curDrag.pendingHeight === null) return;
        const targetH = curDrag.pendingHeight;
        curDrag.pendingHeight = null;
        curDrag.rafId = null;
        setIndicatorPaneHeight(curChart, curDrag.paneId, targetH);
        const nextCandleH = getCandlePaneHeight(curChart);
        if (nextCandleH > 0) setCandlePaneHeight(nextCandleH);
        setSubPaneBounds({
          ao: getPaneTopAndHeight(curChart, AO_PANE_ID),
          stoch: getPaneTopAndHeight(curChart, STOCH_RSI_PANE_ID),
        });
        updateCountdownBadgePosition();
      });
    }
  };

  const handleSubPaneResizeUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = paneResizeDragRef.current;
    if (!drag) return;
    if (drag.rafId !== null) {
      cancelAnimationFrame(drag.rafId);
    }
    const chart = chartRef.current;
    if (chart && drag.pendingHeight !== null) {
      setIndicatorPaneHeight(chart, drag.paneId, drag.pendingHeight);
      const nextCandleH = getCandlePaneHeight(chart);
      if (nextCandleH > 0) setCandlePaneHeight(nextCandleH);
      setSubPaneBounds({
        ao: getPaneTopAndHeight(chart, AO_PANE_ID),
        stoch: getPaneTopAndHeight(chart, STOCH_RSI_PANE_ID),
      });
      updateCountdownBadgePosition();
    }
    paneResizeDragRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore release errors
    }
  };

  const isAutoScale = (pane.view.autoScale ?? true) && !pane.view.lockRatio;
  const isManualScale = !isAutoScale && !pane.view.lockRatio;

  return (
    <div
      onMouseDown={onSelect}
      onTouchStart={onSelect}
      onContextMenu={(e) => {
        if (contextMenu) e.preventDefault();
      }}
      className={`relative flex h-full w-full min-h-0 min-w-0 flex-col overflow-hidden bg-[var(--tv-bg)] transition-colors min-[480px]:rounded-2xl min-[480px]:border min-[480px]:shadow-[var(--tv-shadow)] ${
        isActive
          ? 'min-[480px]:border-[var(--tv-accent)]/60'
          : 'min-[480px]:border-[var(--tv-border)]'
      }`}
    >
      {/* Compact Modern OHLC + Status Bar */}
      <div className="pointer-events-none z-10 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 border-b border-[var(--tv-border)] bg-[var(--tv-surface)]/55 px-2.5 py-1.5 text-[11px] leading-tight sm:gap-x-3 sm:gap-y-1 sm:px-3.5 sm:py-2 sm:text-[12px]">
        <span className="font-serif-editorial text-[13px] font-semibold tracking-tight text-[var(--tv-text)] sm:text-[14px]">
          {showPaneHeader
            ? `${formatDisplayName(pane.symbol, pane.assetType)} · ${pane.timeframe}`
            : formatDisplayName(pane.symbol, pane.assetType)}
        </span>
        <div className="ml-auto flex items-center gap-1.5 font-mono text-[10px] tabular-nums sm:order-last sm:gap-2 sm:text-[11px]">
          {isPinnedOnThisPane && (
            <span className="rounded-full border border-[var(--tv-gold)]/35 bg-[var(--tv-gold)]/15 px-2 py-0.5 font-sans text-[9.5px] font-semibold text-[var(--tv-gold)] sm:px-2.5 sm:text-[10px]">
              Tick pinned
            </span>
          )}
          <span
            className="rounded-full border border-[var(--tv-border)] bg-[var(--tv-bg)]/80 px-1.5 py-0.5 text-[9.5px] text-[var(--tv-muted)] sm:px-2 sm:text-[10px]"
            title="Candle close countdown"
          >
            {countdown}
          </span>
          <span
            className={`inline-flex items-center gap-1 rounded-full border border-[var(--tv-border)] bg-[var(--tv-bg)]/80 px-1.5 py-0.5 text-[9.5px] font-medium sm:gap-1.5 sm:px-2 sm:text-[10px] ${statusMeta.textClass}`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dot}`} />
            {statusMeta.text}
          </span>
        </div>
        {displayCandle && (
          <div className="flex w-full flex-wrap items-center gap-x-2 font-mono text-[10px] text-[var(--tv-muted)] tabular-nums sm:w-auto sm:gap-x-2.5 sm:text-[11px]">
            <span>
              O <span className={`font-medium ${candleColorClass}`}>{formatPrice(displayCandle.open, pane.assetType)}</span>
            </span>
            <span>
              H <span className={`font-medium ${candleColorClass}`}>{formatPrice(displayCandle.high, pane.assetType)}</span>
            </span>
            <span>
              L <span className={`font-medium ${candleColorClass}`}>{formatPrice(displayCandle.low, pane.assetType)}</span>
            </span>
            <span>
              C <span className={`font-semibold ${candleColorClass}`}>{formatPrice(displayCandle.close, pane.assetType)}</span>
            </span>
            <span className="hidden sm:inline">
              V <span className="text-[var(--tv-text)]">{formatCompactVolume(displayCandle.volume)}</span>
            </span>
          </div>
        )}
      </div>

      {/* Pick-tick-mode Banner */}
      {pickTickMode && isActive && (
        <div className="z-20 flex items-center justify-between border-b border-[var(--tv-gold)]/40 bg-[var(--tv-gold)]/15 px-3 py-1 text-[11px] text-[var(--tv-gold)]">
          <span className="flex items-center gap-1.5 font-medium">
            <CrosshairIcon className="h-3.5 w-3.5" />
            Klik candle mana pun untuk mengunci tick bagi Tarigan Buddy
          </span>
          <button
            type="button"
            onClick={() => setPickTickMode(false)}
            className="rounded px-1.5 py-0.5 font-medium underline hover:opacity-80"
          >
            Batal
          </button>
        </div>
      )}

      {/* klinecharts Canvas Mount */}
      <div className="relative flex-1 min-h-0 w-full">
        <div
          ref={containerRef}
          className={`h-full w-full ${
            (activeDrawingTool && isActive) || (pickTickMode && isActive) ? 'cursor-crosshair' : ''
          }`}
        />

        {/* Direct touch/mouse Y-axis drag strip for manual price scaling (bounded to candle_pane only) */}
        <div
          role="slider"
          aria-label="Drag vertically to scale price axis"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={50}
          tabIndex={-1}
          title="Drag vertical untuk atur skala harga manual · Double-tap untuk Auto"
          style={candlePaneHeight && candlePaneHeight > 0 ? { height: `${candlePaneHeight}px` } : undefined}
          onPointerDown={handleYAxisPointerDown}
          onPointerMove={handleYAxisPointerMove}
          onPointerUp={handleYAxisPointerUp}
          onPointerCancel={handleYAxisPointerUp}
          onDoubleClick={handleYAxisDoubleClick}
          className={`absolute right-0 top-0 z-[15] w-[62px] cursor-ns-resize touch-none select-none active:bg-[var(--tv-gold)]/10 sm:w-[70px] ${
            candlePaneHeight && candlePaneHeight > 0 ? '' : 'bottom-[190px]'
          }`}
        />

        {/* Touch/Mouse Resize Handles & Quick Hide/Remove Controls for AO & Stoch RSI panes */}
        {pane.indicators.ao && subPaneBounds.ao && (
          <>
            <div
              role="separator"
              aria-orientation="horizontal"
              aria-label="Resize Awesome Oscillator pane"
              style={{ top: Math.max(24, subPaneBounds.ao.top - 9) }}
              onPointerDown={(e) => handleSubPaneResizeDown(AO_PANE_ID, e)}
              onPointerMove={handleSubPaneResizeMove}
              onPointerUp={handleSubPaneResizeUp}
              onPointerCancel={handleSubPaneResizeUp}
              title="Tarik atas/bawah untuk resize window AO"
              className="group absolute left-0 right-0 z-[18] flex h-[18px] cursor-row-resize touch-none items-center justify-center"
            >
              <span className="h-[3px] w-10 rounded-full bg-[var(--tv-border-strong)] opacity-55 transition-all group-hover:w-14 group-hover:bg-[var(--tv-gold)] group-hover:opacity-100 group-active:bg-[var(--tv-gold)]" />
            </div>
            <button
              type="button"
              onClick={() => updatePaneIndicators(pane.id, { ao: false })}
              style={{ top: subPaneBounds.ao.top + 4 }}
              className="absolute right-[66px] z-[17] inline-flex h-5 items-center gap-0.5 rounded-md border border-[var(--tv-border)] bg-[var(--tv-surface)]/85 px-1.5 text-[9.5px] font-semibold text-[var(--tv-muted)] backdrop-blur-sm transition-colors hover:border-[var(--tv-down)]/50 hover:text-[var(--tv-down)] sm:right-[74px]"
              title="Sembunyikan / hapus Awesome Oscillator"
              aria-label="Hide Awesome Oscillator"
            >
              <span>AO</span>
              <X className="h-2.5 w-2.5" />
            </button>
          </>
        )}

        {pane.indicators.stochRsi && subPaneBounds.stoch && (
          <>
            <div
              role="separator"
              aria-orientation="horizontal"
              aria-label="Resize Stochastic RSI pane"
              style={{ top: Math.max(24, subPaneBounds.stoch.top - 9) }}
              onPointerDown={(e) => handleSubPaneResizeDown(STOCH_RSI_PANE_ID, e)}
              onPointerMove={handleSubPaneResizeMove}
              onPointerUp={handleSubPaneResizeUp}
              onPointerCancel={handleSubPaneResizeUp}
              title="Tarik atas/bawah untuk resize window Stoch RSI"
              className="group absolute left-0 right-0 z-[18] flex h-[18px] cursor-row-resize touch-none items-center justify-center"
            >
              <span className="h-[3px] w-10 rounded-full bg-[var(--tv-border-strong)] opacity-55 transition-all group-hover:w-14 group-hover:bg-[var(--tv-gold)] group-hover:opacity-100 group-active:bg-[var(--tv-gold)]" />
            </div>
            <button
              type="button"
              onClick={() => updatePaneIndicators(pane.id, { stochRsi: false })}
              style={{ top: subPaneBounds.stoch.top + 4 }}
              className="absolute right-[66px] z-[17] inline-flex h-5 items-center gap-0.5 rounded-md border border-[var(--tv-border)] bg-[var(--tv-surface)]/85 px-1.5 text-[9.5px] font-semibold text-[var(--tv-muted)] backdrop-blur-sm transition-colors hover:border-[var(--tv-down)]/50 hover:text-[var(--tv-down)] sm:right-[74px]"
              title="Sembunyikan / hapus Stochastic RSI"
              aria-label="Hide Stochastic RSI"
            >
              <span>SR</span>
              <X className="h-2.5 w-2.5" />
            </button>
          </>
        )}

        {/* TradingView-style subtle bottom-left TV x Karo watermark */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute bottom-7 left-3 z-[5] select-none text-[var(--tv-text)] ${
            theme === 'dark' ? 'opacity-[0.16]' : 'opacity-[0.12]'
          }`}
        >
          <TariganViewMark size={28} monochrome />
        </div>

        {/* Countdown Badge pinned right beneath live Y-axis price mark */}
        {badgeTopPx !== null && !loading && !error && countdown !== '--:--' && (
          <div
            style={{ top: badgeTopPx }}
            className={`pointer-events-none absolute right-0.5 z-10 rounded-sm px-1 py-[1px] font-mono text-[10px] leading-tight text-[#F6F0E3] tabular-nums ${
              lastCandle && lastCandle.close >= lastCandle.open
                ? 'bg-[var(--tv-up)]'
                : 'bg-[var(--tv-down)]'
            }`}
          >
            {countdown}
          </div>
        )}

        {/* Loading Overlay */}
        {loading && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2.5 bg-[var(--tv-bg)]/85 backdrop-blur-[1px]">
            <div className="relative flex items-center justify-center">
              <span className="absolute h-11 w-11 animate-ping rounded-2xl bg-[var(--tv-gold)]/20" />
              <TariganViewMark badge size={36} className="relative shadow-lg" />
            </div>
            <span className="flex items-center gap-1.5 text-[12px] text-[var(--tv-muted)]">
              <RefreshCw className="h-3.5 w-3.5 animate-spin text-[var(--tv-accent)]" />
              Loading {pane.symbol} ({pane.timeframe})...
            </span>
          </div>
        )}

        {/* Error Overlay with Retry */}
        {error && !loading && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-[var(--tv-bg)] p-6 text-center">
            <div className="max-w-sm space-y-1">
              <div className="font-serif-editorial text-[14px] font-semibold text-[var(--tv-down)]">
                Failed to load {pane.symbol}
              </div>
              <p className="text-[12px] text-[var(--tv-muted)]">{error}</p>
            </div>
            <button
              type="button"
              onClick={() => setReloadNonce((n) => n + 1)}
              className="flex items-center gap-1.5 rounded border border-[var(--tv-cta-border)] bg-[var(--tv-cta)] px-3.5 py-1.5 text-[12px] font-medium text-[var(--tv-cta-fg)] hover:bg-[var(--tv-cta-hover)]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry
            </button>
          </div>
        )}

        {/* Floating Quick Style Bar when overlay selected */}
        {selectedMobileBar && !contextMenu && (
          <div className="absolute bottom-2 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-md border border-[var(--tv-border)] bg-[var(--tv-surface)] px-2.5 py-1.5 shadow-lg">
            <span
              className="h-3.5 w-3.5 rounded-sm border border-[var(--tv-border)]"
              style={{ backgroundColor: selectedMobileBar.style.color }}
            />
            <button
              type="button"
              onClick={(e) => {
                const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                setContextMenu({
                  overlayId: selectedMobileBar.overlayId,
                  overlayName: selectedMobileBar.overlayName,
                  x: rect.left,
                  y: rect.top - 180,
                  style: selectedMobileBar.style,
                });
              }}
              className="flex items-center gap-1 text-[11px] font-medium text-[var(--tv-text)] hover:text-[var(--tv-accent)]"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Style
            </button>
            {(selectedMobileBar.overlayName === 'segment' ||
              selectedMobileBar.overlayName === 'rayLine') && (
              <>
                <span className="h-3.5 w-px bg-[var(--tv-border)]" />
                <button
                  type="button"
                  onClick={() => handleToggleRay(selectedMobileBar.overlayId)}
                  className="text-[11px] font-medium text-[var(--tv-gold)] hover:underline"
                >
                  {selectedMobileBar.overlayName === 'segment' ? '→ Ray' : '→ Segment'}
                </button>
              </>
            )}
            <span className="h-3.5 w-px bg-[var(--tv-border)]" />
            <button
              type="button"
              onClick={() => handleDeleteOverlay(selectedMobileBar.overlayId)}
              className="text-[11px] font-medium text-[var(--tv-down)] hover:underline"
            >
              Delete
            </button>
          </div>
        )}
      </div>

      {/* Floating-Pill View Control Bar (Zoom, Lock Ratio, Auto, Log, %, Inv, Reset) */}
      <div className="relative z-10 flex shrink-0 items-center justify-between gap-1.5 overflow-x-auto border-t border-[var(--tv-border)] bg-[var(--tv-surface)]/45 px-2 py-1.5 text-[11px] select-none sm:gap-2 sm:px-3">
        <div className="flex shrink-0 items-center gap-1.5">
          <div className="inline-flex items-center gap-0.5 rounded-xl border border-[var(--tv-border)] bg-[var(--tv-bg)] p-0.5">
            <button
              type="button"
              onClick={() => {
                if (!chartRef.current) return;
                zoomHorizontal(
                  chartRef.current,
                  -2,
                  pane.view.lockRatio,
                  pane.view.lockedPricePerBar,
                );
              }}
              className="flex h-6 w-6 items-center justify-center rounded-lg text-[var(--tv-muted)] transition-colors hover:bg-[var(--tv-hover)] hover:text-[var(--tv-text)]"
              title="Zoom out horizontally"
              aria-label="Zoom out"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                if (!chartRef.current) return;
                zoomHorizontal(
                  chartRef.current,
                  2,
                  pane.view.lockRatio,
                  pane.view.lockedPricePerBar,
                );
              }}
              className="flex h-6 w-6 items-center justify-center rounded-lg text-[var(--tv-muted)] transition-colors hover:bg-[var(--tv-hover)] hover:text-[var(--tv-text)]"
              title="Zoom in horizontally"
              aria-label="Zoom in"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="inline-flex items-center gap-0.5 rounded-xl border border-[var(--tv-border)] bg-[var(--tv-bg)] p-0.5">
            <button
              type="button"
              onClick={() => updatePaneIndicators(pane.id, { ao: !pane.indicators.ao })}
              className={`h-6 rounded-lg px-1.5 text-[10px] font-semibold transition-colors ${
                pane.indicators.ao
                  ? 'bg-[var(--tv-up)]/18 text-[var(--tv-up)]'
                  : 'text-[var(--tv-muted)] hover:bg-[var(--tv-hover)] hover:text-[var(--tv-text)]'
              }`}
              title={pane.indicators.ao ? 'Hide Awesome Oscillator' : 'Show Awesome Oscillator'}
            >
              AO
            </button>
            <button
              type="button"
              onClick={() => updatePaneIndicators(pane.id, { stochRsi: !pane.indicators.stochRsi })}
              className={`h-6 rounded-lg px-1.5 text-[10px] font-semibold transition-colors ${
                pane.indicators.stochRsi
                  ? 'bg-[var(--tv-info)]/18 text-[var(--tv-info)]'
                  : 'text-[var(--tv-muted)] hover:bg-[var(--tv-hover)] hover:text-[var(--tv-text)]'
              }`}
              title={pane.indicators.stochRsi ? 'Hide Stochastic RSI' : 'Show Stochastic RSI'}
            >
              SR
            </button>
          </div>
          <span className="hidden text-[11px] text-[var(--tv-muted)] lg:inline">
            Drag Y-axis or Shift+Scroll
          </span>
        </div>

        <div className="relative inline-flex shrink-0 items-center gap-0.5 rounded-xl border border-[var(--tv-border)] bg-[var(--tv-bg)] p-0.5">
          <button
            type="button"
            onClick={handleToggleLockRatio}
            className={`flex h-6 items-center gap-1 rounded-lg px-1.5 text-[10.5px] font-medium transition-colors sm:px-2 sm:text-[11px] ${
              pane.view.lockRatio
                ? 'bg-[var(--tv-gold)]/20 text-[var(--tv-gold)]'
                : 'text-[var(--tv-muted)] hover:bg-[var(--tv-hover)] hover:text-[var(--tv-text)]'
            }`}
            title="Lock price-to-bar ratio"
          >
            {pane.view.lockRatio ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
            <span>Lock</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const cur =
                pane.view.lockedPricePerBar ??
                (chartRef.current ? capturePriceToBarRatio(chartRef.current) : null);
              if (cur !== null && cur > 0) {
                setRatioInput(cur >= 1 ? cur.toFixed(2) : cur.toPrecision(4));
              }
              setRatioPopoverOpen((v) => !v);
            }}
            className={`h-6 rounded-lg px-1.5 font-mono text-[10px] tabular-nums transition-colors hover:bg-[var(--tv-hover)] ${
              pane.view.lockRatio
                ? 'text-[var(--tv-gold)]'
                : isManualScale
                  ? 'bg-[var(--tv-accent)]/18 font-sans font-semibold text-[var(--tv-accent)]'
                  : 'text-[var(--tv-muted)]'
            }`}
            title="Edit manual price-to-bar ratio & Y-scale"
          >
            {pane.view.lockRatio && formattedRatio
              ? formattedRatio
              : isManualScale
                ? 'Manual'
                : 'Ratio'}
          </button>

          <button
            type="button"
            onClick={() => {
              if (!chartRef.current) return;
              updatePaneView(pane.id, { autoScale: true, lockRatio: false, lockedPricePerBar: null });
              resetYAxisAutoScale(chartRef.current);
            }}
            className={`h-6 rounded-lg px-1.5 text-[10.5px] font-medium transition-colors sm:px-2 sm:text-[11px] ${
              isAutoScale
                ? 'bg-[var(--tv-hover)] text-[var(--tv-text)]'
                : 'text-[var(--tv-muted)] hover:bg-[var(--tv-hover)] hover:text-[var(--tv-text)]'
            }`}
            title="Auto-fit Y-axis"
          >
            Auto
          </button>

          <button
            type="button"
            onClick={() =>
              updatePaneView(pane.id, {
                yAxisType: pane.view.yAxisType === 'log' ? 'normal' : 'log',
              })
            }
            className={`h-6 rounded-lg px-2 text-[11px] font-medium transition-colors ${
              pane.view.yAxisType === 'log'
                ? 'bg-[var(--tv-active-bg)] text-[var(--tv-active-fg)] shadow-sm'
                : 'text-[var(--tv-muted)] hover:bg-[var(--tv-hover)] hover:text-[var(--tv-text)]'
            }`}
            title="Toggle logarithmic scale"
          >
            Log
          </button>

          <button
            type="button"
            onClick={() =>
              updatePaneView(pane.id, {
                yAxisType: pane.view.yAxisType === 'percentage' ? 'normal' : 'percentage',
              })
            }
            className={`h-6 rounded-lg px-2 text-[11px] font-medium transition-colors ${
              pane.view.yAxisType === 'percentage'
                ? 'bg-[var(--tv-active-bg)] text-[var(--tv-active-fg)] shadow-sm'
                : 'text-[var(--tv-muted)] hover:bg-[var(--tv-hover)] hover:text-[var(--tv-text)]'
            }`}
            title="Toggle percentage scale"
          >
            %
          </button>

          <button
            type="button"
            onClick={() => updatePaneView(pane.id, { yAxisReverse: !pane.view.yAxisReverse })}
            className={`h-6 rounded-lg px-2 text-[11px] font-medium transition-colors ${
              pane.view.yAxisReverse
                ? 'bg-[var(--tv-active-bg)] text-[var(--tv-active-fg)] shadow-sm'
                : 'text-[var(--tv-muted)] hover:bg-[var(--tv-hover)] hover:text-[var(--tv-text)]'
            }`}
            title="Invert Y-axis"
          >
            Inv
          </button>

          <span className="mx-0.5 h-4 w-px bg-[var(--tv-border)]" />

          <button
            type="button"
            onClick={() => {
              if (!chartRef.current) return;
              resetPaneView(pane.id);
              resetFullChartView(chartRef.current);
            }}
            className="flex h-6 w-6 items-center justify-center rounded-lg text-[var(--tv-muted)] transition-colors hover:bg-[var(--tv-hover)] hover:text-[var(--tv-text)]"
            title="Reset chart view"
            aria-label="Reset chart view"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Manual Y-scale / Price-to-Bar Ratio Popover (placed outside overflow-x-auto) */}
      {ratioPopoverOpen && (
        <div className="tv-glass absolute bottom-11 right-2.5 z-40 flex flex-col gap-2 rounded-2xl p-2.5 shadow-xl">
          <div className="flex items-center justify-between gap-2 text-[10.5px] font-semibold text-[var(--tv-muted)]">
            <span>Skala Harga Manual</span>
            <button
              type="button"
              onClick={() => setRatioPopoverOpen(false)}
              className="rounded px-1 text-[var(--tv-muted)] hover:text-[var(--tv-text)]"
            >
              ✕
            </button>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleStepVerticalZoom(1.2)}
              className="h-7 flex-1 rounded-lg border border-[var(--tv-border-strong)] bg-[var(--tv-bg)] px-2 font-mono text-[10.5px] font-semibold text-[var(--tv-text)] hover:bg-[var(--tv-hover)]"
              title="Perluas rentang harga (perkecil candle)"
            >
              Y−
            </button>
            <button
              type="button"
              onClick={() => handleStepVerticalZoom(0.82)}
              className="h-7 flex-1 rounded-lg border border-[var(--tv-border-strong)] bg-[var(--tv-bg)] px-2 font-mono text-[10.5px] font-semibold text-[var(--tv-text)] hover:bg-[var(--tv-hover)]"
              title="Sempitkan rentang harga (perbesar candle)"
            >
              Y+
            </button>
          </div>
          <form onSubmit={handleApplyCustomRatio} className="flex items-center gap-1.5">
            <input
              type="number"
              step="any"
              value={ratioInput}
              onChange={(e) => setRatioInput(e.target.value)}
              className="h-7 w-24 rounded-lg border border-[var(--tv-border-strong)] bg-[var(--tv-bg)] px-2 font-mono text-[11px] text-[var(--tv-text)] tabular-nums"
              placeholder="Ratio"
            />
            <button
              type="submit"
              className="h-7 rounded-lg bg-[var(--tv-cta)] px-2.5 text-[11px] font-semibold text-[var(--tv-cta-fg)] hover:bg-[var(--tv-cta-hover)]"
            >
              Set
            </button>
          </form>
        </div>
      )}

      {/* Right-click / Style Context Menu */}
      {contextMenu && (
        <OverlayContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          currentStyle={contextMenu.style}
          canToggleRay={
            contextMenu.overlayName === 'segment' || contextMenu.overlayName === 'rayLine'
          }
          isRay={contextMenu.overlayName === 'rayLine'}
          onToggleRay={() => handleToggleRay(contextMenu.overlayId)}
          onUpdateStyle={(patch) => handleUpdateOverlayStyle(contextMenu.overlayId, patch)}
          onDelete={() => handleDeleteOverlay(contextMenu.overlayId)}
          onClose={() => setContextMenu(null)}
        />
      )}
    </div>
  );
}
