import type * as KlineChartsModule from 'klinecharts';
import { createAoTemplate } from './ao';
import { createStochRsiTemplate } from './stochRsi';
import { createAutoFibTemplate, createHighLowMarkerTemplate } from './autoFib';
import { createVolumeProfileTemplate } from './volumeProfile';
import {
  createEmaLineTemplate,
  createFibonacciLineOverlay,
  createHorizontalRayLineOverlay,
  createHorizontalStraightLineOverlay,
  createPriceRangeOverlay,
  createTrendBasedFibOverlay,
  createVolumeOverlayTemplate,
  createVwapTemplate,
} from './overlays';

let registered = false;

export function registerCustomChartsAssets(kc: typeof KlineChartsModule): void {
  if (registered) return;
  registered = true;

  // Custom indicators
  kc.registerIndicator(createAoTemplate());
  kc.registerIndicator(createStochRsiTemplate());
  kc.registerIndicator(createAutoFibTemplate());
  kc.registerIndicator(createHighLowMarkerTemplate());
  kc.registerIndicator(createVolumeProfileTemplate());
  kc.registerIndicator(createEmaLineTemplate());
  kc.registerIndicator(createVwapTemplate());
  kc.registerIndicator(createVolumeOverlayTemplate());

  // Custom / enhanced drawing overlays
  kc.registerOverlay(createHorizontalStraightLineOverlay());
  kc.registerOverlay(createHorizontalRayLineOverlay());
  kc.registerOverlay(createFibonacciLineOverlay());
  kc.registerOverlay(createTrendBasedFibOverlay());
  kc.registerOverlay(createPriceRangeOverlay());
}
