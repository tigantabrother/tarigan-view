import React from 'react';
import type { LayoutType } from '@/types/market';

interface IconProps {
  className?: string;
}

export function CrosshairToolIcon({ className = 'h-[19px] w-[19px]' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" className={className} aria-hidden="true">
      <line x1="12" y1="3.5" x2="12" y2="8.5" />
      <line x1="12" y1="15.5" x2="12" y2="20.5" />
      <line x1="3.5" y1="12" x2="8.5" y2="12" />
      <line x1="15.5" y1="12" x2="20.5" y2="12" />
      <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function TrendSegmentIcon({ className = 'h-[19px] w-[19px]' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" className={className} aria-hidden="true">
      <line x1="6.8" y1="17.2" x2="17.2" y2="6.8" />
      <circle cx="5.2" cy="18.8" r="2.2" />
      <circle cx="18.8" cy="5.2" r="2.2" />
    </svg>
  );
}

export function TrendRayIcon({ className = 'h-[19px] w-[19px]' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <line x1="6.8" y1="17.2" x2="19.5" y2="4.5" />
      <polyline points="14.5 4.5 19.5 4.5 19.5 9.5" />
      <circle cx="5.2" cy="18.8" r="2.2" />
    </svg>
  );
}

export function HorizontalLineIcon({ className = 'h-[19px] w-[19px]' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" className={className} aria-hidden="true">
      <line x1="3" y1="12" x2="9.7" y2="12" />
      <line x1="14.3" y1="12" x2="21" y2="12" />
      <circle cx="12" cy="12" r="2.3" />
    </svg>
  );
}

export function HorizontalRayIcon({ className = 'h-[19px] w-[19px]' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <line x1="7.8" y1="12" x2="20.2" y2="12" />
      <polyline points="16.5 8.5 20.5 12 16.5 15.5" />
      <circle cx="5.5" cy="12" r="2.3" />
    </svg>
  );
}

export function FibRetracementIcon({ className = 'h-[19px] w-[19px]' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" className={className} aria-hidden="true">
      <line x1="3.5" y1="5.5" x2="20.5" y2="5.5" />
      <line x1="3.5" y1="10" x2="20.5" y2="10" strokeDasharray="2 2.2" opacity="0.78" />
      <line x1="3.5" y1="14" x2="20.5" y2="14" strokeDasharray="2 2.2" opacity="0.78" />
      <line x1="3.5" y1="18.5" x2="20.5" y2="18.5" />
      <circle cx="7.5" cy="18.5" r="1.9" fill="var(--tv-bg)" />
      <circle cx="16.5" cy="5.5" r="1.9" fill="var(--tv-bg)" />
    </svg>
  );
}

export function TrendBasedFibIcon({ className = 'h-[19px] w-[19px]' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <polyline points="4 18 9.5 6 13.5 13.5" strokeDasharray="2 1.8" opacity="0.85" />
      <line x1="13.5" y1="13.5" x2="21" y2="13.5" />
      <line x1="13.5" y1="9" x2="21" y2="9" opacity="0.85" />
      <line x1="13.5" y1="4.8" x2="21" y2="4.8" />
      <circle cx="4" cy="18" r="1.7" fill="var(--tv-bg)" />
      <circle cx="9.5" cy="6" r="1.7" fill="var(--tv-bg)" />
      <circle cx="13.5" cy="13.5" r="1.7" fill="var(--tv-bg)" />
    </svg>
  );
}

export function PriceRangeIcon({ className = 'h-[19px] w-[19px]' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <rect x="4" y="4.5" width="16" height="15" rx="2" fill="currentColor" fillOpacity="0.14" strokeDasharray="2.5 2" />
      <line x1="12" y1="8" x2="12" y2="16" />
      <polyline points="9.2 10.6 12 7.8 14.8 10.6" />
      <polyline points="9.2 13.4 12 16.2 14.8 13.4" />
    </svg>
  );
}

export function MagnetToolIcon({ className = 'h-[19px] w-[19px]' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M6 5.5v6.5a6 6 0 0 0 12 0V5.5" />
      <path d="M9.8 5.5v6.5a2.2 2.2 0 0 0 4.4 0V5.5" />
      <line x1="6" y1="5.5" x2="9.8" y2="5.5" />
      <line x1="14.2" y1="5.5" x2="18" y2="5.5" />
      <line x1="6" y1="8.7" x2="9.8" y2="8.7" />
      <line x1="14.2" y1="8.7" x2="18" y2="8.7" />
    </svg>
  );
}

export function LayoutGridIcon({ layout, className = 'h-4 w-4' }: { layout: LayoutType; className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" className={className} aria-hidden="true">
      {layout === '1x1' && <rect x="3" y="3" width="14" height="14" rx="2.5" />}
      {layout === '1x2' && (
        <>
          <rect x="2.5" y="3" width="6.25" height="14" rx="2" />
          <rect x="11.25" y="3" width="6.25" height="14" rx="2" />
        </>
      )}
      {layout === '2x1' && (
        <>
          <rect x="3" y="2.5" width="14" height="6.25" rx="2" />
          <rect x="3" y="11.25" width="14" height="6.25" rx="2" />
        </>
      )}
      {layout === '2x2' && (
        <>
          <rect x="2.5" y="2.5" width="6.25" height="6.25" rx="1.6" />
          <rect x="11.25" y="2.5" width="6.25" height="6.25" rx="1.6" />
          <rect x="2.5" y="11.25" width="6.25" height="6.25" rx="1.6" />
          <rect x="11.25" y="11.25" width="6.25" height="6.25" rx="1.6" />
        </>
      )}
    </svg>
  );
}
