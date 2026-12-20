import React from 'react';

export interface TariganViewMarkProps {
  /** Render height in pixels (width scales proportionally). */
  size?: number;
  /** Render inside the Karo Sera Forest squircle app-icon badge. */
  badge?: boolean;
  /** Render strictly single-color (ideal for subtle chart watermarks). */
  monochrome?: boolean;
  className?: string;
}

/**
 * TradingView-inspired geometric `TV` monogram infused with Karo / Beka Buluh heritage:
 * - Siwaluh Jabu / Bulang-bulang horn bevels on the `T` crest and ascending `V` wing
 * - Beka Buluh woven crimson (#C93338), gold (#D9A441), and ivory (#F6F0E3) stripe accents
 * - Karo Tapak Raja Sulaiman / Bintang Karo diamond replacing the center dot
 */
export function TariganViewMark({
  size = 24,
  badge = false,
  monochrome = false,
  className = '',
}: TariganViewMarkProps) {
  const crimson = monochrome ? 'currentColor' : '#C93338';
  const gold = monochrome ? 'currentColor' : '#D9A441';

  if (badge) {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 64 64"
        width={size}
        height={size}
        fill="none"
        className={`shrink-0 ${className}`}
        aria-label="TariganView logo"
      >
        <rect width="64" height="64" rx="14" fill="#102E24" />
        <rect
          x="1"
          y="1"
          width="62"
          height="62"
          rx="13"
          stroke="#D9A441"
          strokeOpacity="0.4"
          strokeWidth="1.5"
        />

        {/* Centered TV x Karo Monogram */}
        <g transform="translate(5.5 11.5) scale(0.83)">
          {/* T with Siwaluh Jabu outer-left horn bevel */}
          <path
            d="M3 17 L3 5.5 L8.5 10 L27.5 10 L27.5 17 L21.5 17 L21.5 37.5 L13.5 37.5 L13.5 17 Z"
            fill="#F6F0E3"
          />
          {/* Beka Buluh woven crest stripe */}
          <rect x="13.5" y="10" width="5.2" height="3" fill="#C93338" />
          <rect x="18.7" y="10" width="4.4" height="3" fill="#D9A441" />
          <rect x="23.1" y="10" width="4.4" height="3" fill="#C93338" />
          <rect x="8.5" y="10" width="5" height="1.2" fill="#D9A441" />

          {/* Karo Tapak Raja Sulaiman center diamond */}
          <polygon points="35.5,6.5 41.2,12.5 35.5,18.5 29.8,12.5" fill="#C93338" />
          <polygon points="35.5,9.8 38.1,12.5 35.5,15.2 32.9,12.5" fill="#D9A441" />

          {/* Ascending breakout V wing with horn crest */}
          <path
            d="M29 21.5 L36.8 21.5 L42 32.5 L53.5 9.5 L61 5.5 L58.2 13 L44.5 37.5 L36.5 37.5 Z"
            fill="#F6F0E3"
          />
          {/* Gold chevron notch anchoring the V breakout */}
          <polygon points="38.2,37.5 41,32.6 43.8,37.5" fill="#D9A441" />
        </g>

        {/* Beka Buluh woven micro-chevron rim trim */}
        <path
          d="M11 54.5 L15 51.5 L19 54.5 L23 51.5 L27 54.5 L31 51.5 L35 54.5 L39 51.5 L43 54.5 L47 51.5 L51 54.5 L53 53"
          stroke="#C93338"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M11 57.5 L15 54.5 L19 57.5 L23 54.5 L27 57.5 L31 54.5 L35 57.5 L39 54.5 L43 57.5 L47 54.5 L51 57.5 L53 56"
          stroke="#D9A441"
          strokeWidth="1.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  const width = Math.round((size * 64) / 44);
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 44"
      width={width}
      height={size}
      fill="none"
      className={`shrink-0 ${className}`}
      aria-label="TV"
    >
      {/* Bold T with Siwaluh Jabu horn bevel */}
      <path
        d="M3 17 L3 5.5 L8.5 10 L27.5 10 L27.5 17 L21.5 17 L21.5 37.5 L13.5 37.5 L13.5 17 Z"
        fill="currentColor"
      />
      {/* Beka Buluh woven crest stripe */}
      <rect x="13.5" y="10" width="5.2" height="3" fill={crimson} />
      <rect x="18.7" y="10" width="4.4" height="3" fill={gold} />
      <rect x="23.1" y="10" width="4.4" height="3" fill={crimson} />
      <rect x="8.5" y="10" width="5" height="1.2" fill={gold} />

      {/* Karo Tapak Raja Sulaiman center diamond */}
      <polygon points="35.5,6.5 41.2,12.5 35.5,18.5 29.8,12.5" fill={crimson} />
      <polygon
        points="35.5,9.8 38.1,12.5 35.5,15.2 32.9,12.5"
        fill={monochrome ? 'currentColor' : gold}
        opacity={monochrome ? 0.5 : 1}
      />

      {/* Ascending breakout V wing with horn crest */}
      <path
        d="M29 21.5 L36.8 21.5 L42 32.5 L53.5 9.5 L61 5.5 L58.2 13 L44.5 37.5 L36.5 37.5 Z"
        fill="currentColor"
      />
      {/* Gold chevron notch anchoring the V breakout */}
      <polygon points="38.2,37.5 41,32.6 43.8,37.5" fill={gold} />
    </svg>
  );
}

export interface TariganViewWordmarkProps {
  compact?: boolean;
  className?: string;
}

export function TariganViewWordmark({
  compact = false,
  className = '',
}: TariganViewWordmarkProps) {
  return (
    <span className={`inline-flex shrink-0 items-center gap-2 ${className}`}>
      <TariganViewMark badge size={compact ? 22 : 26} />
      <span className="font-serif-editorial hidden text-[15px] font-semibold tracking-tight text-[var(--tv-text)] sm:inline">
        TariganView
      </span>
    </span>
  );
}
