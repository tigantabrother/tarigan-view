'use client';

import React from 'react';
import { Activity, CandlestickChart, List, MessageSquareText } from 'lucide-react';
import { useTerminalStore } from '@/store/useTerminalStore';

const TABS = [
  { id: 'watchlist' as const, label: 'Watchlist', icon: List },
  { id: 'chart' as const, label: 'Chart', icon: CandlestickChart },
  { id: 'market' as const, label: 'Market', icon: Activity },
  { id: 'buddy' as const, label: 'Buddy', icon: MessageSquareText },
];

export function MobileBottomNav() {
  const mobileTab = useTerminalStore((s) => s.mobileTab);
  const setMobileTab = useTerminalStore((s) => s.setMobileTab);

  return (
    <nav
      aria-label="Mobile navigation"
      className="flex h-16 shrink-0 items-center justify-around border-t border-[var(--tv-border)] bg-[var(--tv-sidebar)] px-2 pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      {TABS.map(({ id, label, icon: Icon }) => {
        const active = mobileTab === id;
        return (
          <button
            key={id}
            type="button"
            onClick={() => setMobileTab(id)}
            className={`flex flex-col items-center justify-center gap-0.5 rounded-xl px-3 py-1.5 text-[10.5px] font-semibold transition-colors ${
              active
                ? 'bg-[var(--tv-active-bg)] text-[var(--tv-active-fg)] shadow-sm'
                : 'text-[var(--tv-muted)] hover:text-[var(--tv-text)]'
            }`}
            aria-current={active ? 'page' : undefined}
          >
            <Icon className={`h-[18px] w-[18px] ${!active && id === 'buddy' ? 'text-[var(--tv-gold)]' : ''}`} />
            <span>{label}</span>
          </button>
        );
      })}
    </nav>
  );
}
