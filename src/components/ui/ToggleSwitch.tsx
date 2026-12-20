'use client';

import React from 'react';

export interface ToggleSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  ariaLabel?: string;
  disabled?: boolean;
  size?: 'sm' | 'md';
}

export function ToggleSwitch({
  checked,
  onChange,
  ariaLabel,
  disabled = false,
  size = 'md',
}: ToggleSwitchProps) {
  const isSm = size === 'sm';
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        onChange(!checked);
      }}
      className={`relative inline-flex shrink-0 cursor-pointer items-center rounded-full border transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-50 ${
        isSm ? 'h-[18px] w-8 p-[2px]' : 'h-[22px] w-10 p-[2px]'
      } ${
        checked
          ? 'border-[var(--tv-accent)] bg-[var(--tv-accent)]'
          : 'border-[var(--tv-border-strong)] bg-[var(--tv-canvas)]'
      }`}
    >
      <span
        className={`pointer-events-none block rounded-full shadow-sm transition-transform duration-200 ${
          isSm ? 'h-3 w-3' : 'h-4 w-4'
        } ${
          checked
            ? `bg-[#F6F0E3] ${isSm ? 'translate-x-3.5' : 'translate-x-[18px]'}`
            : 'translate-x-0 bg-[var(--tv-muted)]'
        }`}
      />
    </button>
  );
}
