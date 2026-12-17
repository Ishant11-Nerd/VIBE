import React from 'react';
import { resolveColorMode } from '../../lib/themes';
import { ColorMode, ThemeId } from '../../types/vibe';

export interface ThemeDecorationMeta {
  decorLabel: string;
  accentSecondary: string;
  storyGradient: string;
  homeQuote: string;
}

export const THEME_DECOR_META: Record<ThemeId, ThemeDecorationMeta> = {
  default: {
    decorLabel: 'Orbital Glass & Prism Rings',
    accentSecondary: '#38bdf8',
    storyGradient: 'linear-gradient(135deg, #2563eb, #38bdf8)',
    homeQuote: 'Clear space for the conversations that matter.',
  },
  love: {
    decorLabel: 'Rose Filigree & Silk Hearts',
    accentSecondary: '#fb7185',
    storyGradient: 'linear-gradient(135deg, #e11d48, #fb7185, #f472b6)',
    homeQuote: 'Warmth, shared memories & little notes of love.',
  },
  midnight: {
    decorLabel: 'Crescent Moon & Star Constellations',
    accentSecondary: '#a78bfa',
    storyGradient: 'linear-gradient(135deg, #7c3aed, #c4b5fd)',
    homeQuote: 'Quiet midnight sky for late-night conversations.',
  },
  ocean: {
    decorLabel: 'Tide Waves & Rising Seafoam',
    accentSecondary: '#22d3ee',
    storyGradient: 'linear-gradient(135deg, #0891b2, #2dd4bf)',
    homeQuote: 'Calm coastal currents & sunlit seafoam.',
  },
  sunset: {
    decorLabel: 'Golden Horizon Sun & Dusk Clouds',
    accentSecondary: '#ec4899',
    storyGradient: 'linear-gradient(135deg, #f97316, #db2777, #9333ea)',
    homeQuote: 'Amber twilight fading into warm dusk skies.',
  },
  forest: {
    decorLabel: 'Botanical Ferns & Glowing Fireflies',
    accentSecondary: '#4ade80',
    storyGradient: 'linear-gradient(135deg, #15803d, #4ade80)',
    homeQuote: 'Grounded woodland calm & dappled light.',
  },
  lavender: {
    decorLabel: 'Lilac Blossoms & Soft Clouds',
    accentSecondary: '#c084fc',
    storyGradient: 'linear-gradient(135deg, #9333ea, #e879f9)',
    homeQuote: 'Soft botanical petals & airy twilight mist.',
  },
  minimal: {
    decorLabel: 'Swiss Bauhaus Hairlines & Grid',
    accentSecondary: '#71717a',
    storyGradient: 'linear-gradient(135deg, #52525b, #a1a1aa)',
    homeQuote: 'Pure focus, crisp geometry, zero noise.',
  },
  cyberpunk: {
    decorLabel: 'Neon Horizon Grid & Circuit Traces',
    accentSecondary: '#a855f7',
    storyGradient: 'linear-gradient(135deg, #38bdf8, #a855f7)',
    homeQuote: 'High-voltage ultraviolet & cobalt telemetry.',
  },
  custom: {
    decorLabel: 'Adaptive Prism Ribbons & Bokeh',
    accentSecondary: 'var(--vibe-bubble-me)',
    storyGradient: 'linear-gradient(135deg, var(--vibe-accent), var(--vibe-bubble-me))',
    homeQuote: 'Styled to your exact palette and mood.',
  },
};

interface ThemeDecorationsProps {
  themeId: ThemeId;
  mode: ColorMode;
  variant: 'header' | 'stage' | 'preview' | 'auth';
  floatingHeartsEnabled?: boolean;
  effectsEnabled?: boolean;
}

const HomepageAmbientLayer: React.FC<{
  themeId: ThemeId;
  isDark: boolean;
  variant: 'header' | 'stage' | 'preview' | 'auth';
}> = React.memo(({ themeId, isDark, variant }) => {
  if (variant === 'preview') return null;
  const meta = THEME_DECOR_META[themeId] || THEME_DECOR_META.default;
  const isHeader = variant === 'header';

  return (
    <>
      {/* Drifting soft aurora mesh ribbon */}
      <div
        className="pointer-events-none absolute -inset-x-10 -top-10 h-44 rounded-full blur-3xl animate-vibe-aurora"
        style={{
          background: `radial-gradient(ellipse at 30% 40%, var(--vibe-accent) 0%, ${meta.accentSecondary} 45%, transparent 74%)`,
          opacity: isDark ? (isHeader ? 0.24 : 0.2) : isHeader ? 0.16 : 0.14,
        }}
      />

      {/* Subtle glass shimmer sweep across homepage header */}
      {isHeader && (
        <div
          className="pointer-events-none absolute inset-y-0 left-0 w-1/3 animate-vibe-sheen"
          style={{
            background: isDark
              ? 'linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.09) 50%, transparent 100%)'
              : 'linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.42) 50%, transparent 100%)',
          }}
        />
      )}

      {/* Floating luminous ambient particles (compositor-only, lightweight) */}
      {(isHeader
        ? [
            { left: '14%', bottom: '10%', size: 5, delay: '0s' },
            { left: '42%', bottom: '18%', size: 4, delay: '2.2s' },
            { left: '72%', bottom: '12%', size: 6, delay: '4.1s' },
            { left: '88%', bottom: '24%', size: 4, delay: '1.3s' },
          ]
        : [
            { left: '18%', bottom: '12%', size: 7, delay: '0.4s' },
            { left: '34%', bottom: '28%', size: 5, delay: '2.6s' },
            { left: '62%', bottom: '16%', size: 6, delay: '1.4s' },
            { left: '78%', bottom: '32%', size: 5, delay: '3.8s' },
            { left: '50%', bottom: '8%', size: 4, delay: '5.1s' },
          ]
      ).map((mote, i) => (
        <span
          key={i}
          className="absolute rounded-full animate-vibe-mote"
          style={{
            left: mote.left,
            bottom: mote.bottom,
            width: mote.size,
            height: mote.size,
            animationDelay: mote.delay,
            backgroundColor: i % 2 === 0 ? 'var(--vibe-accent)' : meta.accentSecondary,
            boxShadow: `0 0 ${mote.size * 2}px var(--vibe-accent)`,
            opacity: isDark ? 0.65 : 0.45,
          }}
        />
      ))}
    </>
  );
});

const ThemeDecorationsInner: React.FC<ThemeDecorationsProps> = ({
  themeId,
  mode,
  variant,
  floatingHeartsEnabled = true,
  effectsEnabled = true,
}) => {
  const isDark = resolveColorMode(mode) === 'dark';
  const isCompact = variant === 'header' || variant === 'preview';
  const isStage = variant === 'stage' || variant === 'auth';

  // Opacity multiplier tuned for legibility on both dark and light surfaces
  const lineOpacity = isDark ? (isCompact ? 0.28 : 0.24) : isCompact ? 0.22 : 0.2;
  const glowOpacity = isDark ? (isCompact ? 0.34 : 0.36) : isCompact ? 0.24 : 0.28;
  const ambientLayer = effectsEnabled ? (
    <HomepageAmbientLayer themeId={themeId} isDark={isDark} variant={variant} />
  ) : null;

  if (themeId === 'love') {
    return (
      <div className="pointer-events-none absolute inset-0 overflow-hidden select-none" aria-hidden="true">
        {ambientLayer}
        {/* Warm rose silk aura */}
        <div
          className="absolute -top-12 -right-10 w-56 h-56 rounded-full blur-3xl animate-vibe-glow"
          style={{
            background: 'radial-gradient(circle, rgba(244,63,94,0.55) 0%, transparent 70%)',
            opacity: glowOpacity,
          }}
        />
        {isStage && (
          <div
            className="absolute -bottom-16 -left-12 w-72 h-72 rounded-full blur-3xl animate-vibe-glow"
            style={{
              background: 'radial-gradient(circle, rgba(251,113,133,0.45) 0%, transparent 70%)',
              opacity: glowOpacity,
              animationDelay: '1.6s',
            }}
          />
        )}

        {/* Delicate botanical rose vine & heart filigree */}
        <svg
          className="absolute top-0 right-0 w-44 h-32 sm:w-64 sm:h-44"
          viewBox="0 0 260 180"
          fill="none"
          style={{ opacity: lineOpacity + 0.14 }}
        >
          <path
            d="M260 10 C215 22, 185 52, 162 88 C144 116, 118 134, 82 140"
            stroke="#f43f5e"
            strokeWidth="1.25"
            strokeLinecap="round"
          />
          <path
            d="M210 38 C196 24, 180 28, 178 44 C194 46, 206 44, 210 38 Z"
            stroke="#fb7185"
            strokeWidth="1.1"
            fill="rgba(244,63,94,0.12)"
          />
          <path
            d="M168 80 C150 74, 144 88, 152 100 C164 96, 170 88, 168 80 Z"
            stroke="#fb7185"
            strokeWidth="1.1"
            fill="rgba(251,113,133,0.12)"
          />
          {/* Subtle fine-line origami hearts */}
          <path
            d="M224 88 C224 82, 215 80, 212 86 C209 80, 200 82, 200 88 C200 95, 212 103, 212 103 C212 103, 224 95, 224 88 Z"
            stroke="#f43f5e"
            strokeWidth="1.2"
            fill="rgba(244,63,94,0.16)"
            className="animate-vibe-float"
          />
          <path
            d="M138 36 C138 32, 132 30, 130 34 C128 30, 122 32, 122 36 C122 41, 130 46, 130 46 C130 46, 138 41, 138 36 Z"
            stroke="#fb7185"
            strokeWidth="1.1"
            fill="rgba(251,113,133,0.14)"
          />
        </svg>

        {/* Bottom-left rose petal ornament on large stage */}
        {isStage && (
          <svg
            className="absolute bottom-0 left-0 w-64 h-48"
            viewBox="0 0 260 200"
            fill="none"
            style={{ opacity: lineOpacity + 0.1 }}
          >
            <path
              d="M0 185 C45 162, 82 142, 122 108 C148 86, 174 78, 206 82"
              stroke="#fb7185"
              strokeWidth="1.2"
              strokeDasharray="3 5"
            />
            <circle cx="52" cy="148" r="22" stroke="#f43f5e" strokeWidth="0.9" strokeOpacity="0.45" />
            <circle cx="52" cy="148" r="34" stroke="#fb7185" strokeWidth="0.7" strokeOpacity="0.3" />
          </svg>
        )}

        {/* Gentle drifting mini hearts on stage */}
        {isStage && floatingHeartsEnabled && (
          <>
            {[16, 38, 66, 84].map((leftPct, idx) => (
              <svg
                key={idx}
                viewBox="0 0 24 24"
                className="absolute bottom-4 w-4 h-4 animate-vibe-bubble"
                style={{
                  left: `${leftPct}%`,
                  animationDelay: `${idx * 1.8}s`,
                  color: idx % 2 === 0 ? '#f43f5e' : '#fb7185',
                }}
                fill="currentColor"
              >
                <path d="M12 21s-7.5-4.35-9.5-8.5C.8 9 2.7 5.5 6.3 5.5c2 0 3.7 1.1 4.7 2.7 1-1.6 2.7-2.7 4.7-2.7 3.6 0 5.5 3.5 3.8 7-2 4.15-9.5 8.5-9.5 8.5z" />
              </svg>
            ))}
          </>
        )}
      </div>
    );
  }

  if (themeId === 'midnight') {
    return (
      <div className="pointer-events-none absolute inset-0 overflow-hidden select-none" aria-hidden="true">
        {ambientLayer}
        {/* Amethyst nebula glow */}
        <div
          className="absolute -top-14 right-4 w-60 h-60 rounded-full blur-3xl animate-vibe-glow"
          style={{
            background: 'radial-gradient(circle, rgba(139,92,246,0.5) 0%, transparent 70%)',
            opacity: glowOpacity,
          }}
        />
        {isStage && (
          <div
            className="absolute bottom-0 left-10 w-80 h-60 rounded-full blur-3xl"
            style={{
              background: 'radial-gradient(circle, rgba(99,102,241,0.34) 0%, transparent 72%)',
              opacity: glowOpacity,
            }}
          />
        )}

        {/* Crescent moon & constellation starfield */}
        <svg
          className="absolute top-0 right-0 w-56 h-36 sm:w-80 sm:h-52"
          viewBox="0 0 320 200"
          fill="none"
          style={{ opacity: isDark ? 0.55 : 0.35 }}
        >
          {/* Constellation connecting lines */}
          <polyline
            points="64,34 118,58 176,36 222,74 274,48"
            stroke="#c4b5fd"
            strokeWidth="0.9"
            strokeOpacity="0.45"
            strokeDasharray="2 4"
          />
          <polyline
            points="118,58 144,108 206,124 222,74"
            stroke="#a78bfa"
            strokeWidth="0.8"
            strokeOpacity="0.35"
          />
          {/* Twinkling star nodes */}
          {[
            [64, 34, 2.2],
            [118, 58, 2.8],
            [176, 36, 2],
            [222, 74, 2.6],
            [274, 48, 2],
            [144, 108, 1.8],
            [206, 124, 2.2],
          ].map(([cx, cy, r], i) => (
            <circle
              key={i}
              cx={cx}
              cy={cy}
              r={r}
              fill="#ddd6fe"
              className="animate-vibe-twinkle"
              style={{ animationDelay: `${i * 0.55}s`, transformOrigin: `${cx}px ${cy}px` }}
            />
          ))}
          {/* Crescent Moon */}
          <path
            d="M266 100 A22 22 0 1 1 244 78 A16 16 0 1 0 266 100 Z"
            fill="rgba(196,181,253,0.28)"
            stroke="#c4b5fd"
            strokeWidth="1.2"
            className="animate-vibe-float"
          />
        </svg>

        {/* Distant horizon stars on stage */}
        {isStage && (
          <svg
            className="absolute bottom-6 left-8 w-56 h-36"
            viewBox="0 0 220 140"
            fill="none"
            style={{ opacity: isDark ? 0.4 : 0.25 }}
          >
            <path d="M18 110 L96 72 L176 92" stroke="#8b5cf6" strokeWidth="0.9" strokeOpacity="0.5" />
            <circle cx="18" cy="110" r="2" fill="#c4b5fd" />
            <circle cx="96" cy="72" r="2.6" fill="#e9d5ff" className="animate-vibe-twinkle" />
            <circle cx="176" cy="92" r="1.8" fill="#c4b5fd" />
            <circle cx="136" cy="36" r="1.5" fill="#ddd6fe" />
          </svg>
        )}
      </div>
    );
  }

  if (themeId === 'ocean') {
    return (
      <div className="pointer-events-none absolute inset-0 overflow-hidden select-none" aria-hidden="true">
        {ambientLayer}
        {/* Sunlit turquoise caustic glow */}
        <div
          className="absolute -top-12 -right-8 w-64 h-52 rounded-full blur-3xl animate-vibe-glow"
          style={{
            background: 'radial-gradient(circle, rgba(6,182,212,0.48) 0%, transparent 72%)',
            opacity: glowOpacity,
          }}
        />
        {/* Layered undulating wave ribbons */}
        <svg
          className={`absolute inset-x-0 ${isCompact ? 'bottom-0 h-14' : 'bottom-0 h-32'} w-[108%] -left-[4%] animate-vibe-wave`}
          viewBox="0 0 600 120"
          preserveAspectRatio="none"
          fill="none"
          style={{ opacity: lineOpacity + 0.14 }}
        >
          <path
            d="M0 64 C80 28, 160 96, 260 60 C360 24, 450 88, 600 50 L600 120 L0 120 Z"
            fill="rgba(6,182,212,0.16)"
          />
          <path
            d="M0 78 C110 46, 210 108, 330 72 C440 38, 520 94, 600 68"
            stroke="#22d3ee"
            strokeWidth="1.4"
            strokeOpacity="0.6"
          />
          <path
            d="M0 94 C130 70, 230 116, 360 88 C470 64, 540 104, 600 84"
            stroke="#0891b2"
            strokeWidth="1.1"
            strokeOpacity="0.5"
          />
        </svg>

        {/* Rising translucent seafoam bubbles */}
        {[
          { left: '78%', size: 10, delay: '0s' },
          { left: '86%', size: 6, delay: '1.8s' },
          ...(isStage
            ? [
                { left: '16%', size: 12, delay: '0.8s' },
                { left: '24%', size: 7, delay: '3.1s' },
                { left: '70%', size: 8, delay: '4.4s' },
              ]
            : []),
        ].map((b, i) => (
          <span
            key={i}
            className="absolute bottom-6 rounded-full border border-cyan-400/50 bg-cyan-300/15 animate-vibe-bubble"
            style={{
              left: b.left,
              width: b.size,
              height: b.size,
              animationDelay: b.delay,
            }}
          />
        ))}
      </div>
    );
  }

  if (themeId === 'sunset') {
    return (
      <div className="pointer-events-none absolute inset-0 overflow-hidden select-none" aria-hidden="true">
        {ambientLayer}
        {/* Apricot-to-plum horizon glow */}
        <div
          className="absolute -top-10 right-6 w-56 h-56 rounded-full blur-3xl animate-vibe-glow"
          style={{
            background:
              'radial-gradient(circle, rgba(251,146,60,0.55) 0%, rgba(219,39,119,0.28) 52%, transparent 74%)',
            opacity: glowOpacity + 0.06,
          }}
        />
        {/* Rising/setting geometric horizon sun & layered clouds */}
        <svg
          className={`absolute right-0 ${isCompact ? 'top-0 w-48 h-28' : 'top-6 w-80 h-56'}`}
          viewBox="0 0 320 200"
          fill="none"
          style={{ opacity: lineOpacity + 0.2 }}
        >
          {/* Sun disc & warm halo rings */}
          <circle cx="242" cy="78" r="28" fill="url(#vibeSunsetSun)" />
          <circle cx="242" cy="78" r="42" stroke="#fb923c" strokeWidth="1" strokeOpacity="0.45" />
          <circle cx="242" cy="78" r="58" stroke="#f472b6" strokeWidth="0.8" strokeOpacity="0.3" strokeDasharray="4 6" />
          {/* Dusk cloud ribbons */}
          <path
            d="M138 112 C164 100, 192 104, 212 112 C236 102, 268 106, 294 114"
            stroke="#fb923c"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeOpacity="0.65"
          />
          <path
            d="M170 130 C200 122, 236 124, 286 130"
            stroke="#ec4899"
            strokeWidth="1.2"
            strokeLinecap="round"
            strokeOpacity="0.5"
          />
          {/* Minimalist silhouetted twilight birds */}
          <path d="M126 54 Q132 48 138 54 Q144 48 150 54" stroke="#f97316" strokeWidth="1.3" strokeLinecap="round" />
          <path d="M162 42 Q166 38 170 42 Q174 38 178 42" stroke="#ec4899" strokeWidth="1.1" strokeLinecap="round" />
          <defs>
            <linearGradient id="vibeSunsetSun" x1="242" y1="50" x2="242" y2="106" gradientUnits="userSpaceOnUse">
              <stop stopColor="#fb923c" stopOpacity="0.6" />
              <stop offset="1" stopColor="#db2777" stopOpacity="0.2" />
            </linearGradient>
          </defs>
        </svg>

        {isStage && (
          <svg
            className="absolute bottom-0 inset-x-0 w-full h-28"
            viewBox="0 0 800 120"
            preserveAspectRatio="none"
            fill="none"
            style={{ opacity: lineOpacity + 0.08 }}
          >
            <path d="M0 95 Q180 42 390 84 T800 64 L800 120 L0 120 Z" fill="rgba(219,39,119,0.14)" />
            <path d="M0 105 Q260 66 520 96 T800 84 L800 120 L0 120 Z" fill="rgba(249,115,22,0.14)" />
          </svg>
        )}
      </div>
    );
  }

  if (themeId === 'forest') {
    return (
      <div className="pointer-events-none absolute inset-0 overflow-hidden select-none" aria-hidden="true">
        {ambientLayer}
        {/* Canopy sunlight glow */}
        <div
          className="absolute -top-12 -right-8 w-56 h-56 rounded-full blur-3xl animate-vibe-glow"
          style={{
            background: 'radial-gradient(circle, rgba(34,197,94,0.42) 0%, transparent 72%)',
            opacity: glowOpacity,
          }}
        />
        {/* Botanical fern & eucalyptus sprig */}
        <svg
          className="absolute top-0 right-0 w-48 h-36 sm:w-64 sm:h-48"
          viewBox="0 0 260 190"
          fill="none"
          style={{ opacity: lineOpacity + 0.16 }}
        >
          <path
            d="M254 4 C216 32, 184 68, 146 118"
            stroke="#22c55e"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
          {[
            'M228 24 C214 14, 198 20, 196 34 C212 36, 224 32, 228 24 Z',
            'M202 48 C184 38, 168 46, 168 62 C186 64, 198 58, 202 48 Z',
            'M176 78 C158 72, 146 82, 148 96 C166 96, 174 88, 176 78 Z',
            'M224 38 C236 52, 232 68, 218 72 C214 58, 216 46, 224 38 Z',
            'M194 68 C206 84, 200 100, 184 102 C182 88, 186 76, 194 68 Z',
          ].map((d, i) => (
            <path key={i} d={d} stroke="#4ade80" strokeWidth="1.1" fill="rgba(34,197,94,0.14)" />
          ))}
        </svg>

        {isStage && (
          <svg
            className="absolute bottom-0 left-0 w-60 h-44"
            viewBox="0 0 240 180"
            fill="none"
            style={{ opacity: lineOpacity + 0.12 }}
          >
            <path d="M4 176 C44 136, 86 106, 140 84" stroke="#16a34a" strokeWidth="1.3" strokeLinecap="round" />
            <path d="M46 138 C36 120, 44 106, 60 108 C62 124, 56 134, 46 138 Z" stroke="#4ade80" strokeWidth="1" fill="rgba(34,197,94,0.14)" />
            <path d="M84 112 C78 94, 90 82, 104 88 C104 102, 96 110, 84 112 Z" stroke="#4ade80" strokeWidth="1" fill="rgba(34,197,94,0.14)" />
          </svg>
        )}

        {/* Warm woodland firefly motes */}
        {[
          { top: '26%', right: '26%', delay: '0s' },
          { top: '58%', right: '14%', delay: '2.1s' },
          ...(isStage
            ? [
                { top: '68%', left: '22%', delay: '1.2s' },
                { top: '34%', left: '18%', delay: '3.4s' },
              ]
            : []),
        ].map((pos, i) => (
          <span
            key={i}
            className="absolute w-1.5 h-1.5 rounded-full bg-emerald-300 shadow-[0_0_8px_rgba(74,222,128,0.8)] animate-vibe-firefly"
            style={{ ...pos, animationDelay: pos.delay }}
          />
        ))}
      </div>
    );
  }

  if (themeId === 'lavender') {
    return (
      <div className="pointer-events-none absolute inset-0 overflow-hidden select-none" aria-hidden="true">
        {ambientLayer}
        <div
          className="absolute -top-12 right-0 w-60 h-60 rounded-full blur-3xl animate-vibe-glow"
          style={{
            background: 'radial-gradient(circle, rgba(168,85,247,0.45) 0%, transparent 72%)',
            opacity: glowOpacity,
          }}
        />
        {/* Botanical lavender stems & four-petal blossom outlines */}
        <svg
          className="absolute top-0 right-0 w-52 h-36 sm:w-68 sm:h-48"
          viewBox="0 0 260 180"
          fill="none"
          style={{ opacity: lineOpacity + 0.16 }}
        >
          <path d="M214 148 Q224 92 238 28" stroke="#a855f7" strokeWidth="1.2" strokeLinecap="round" />
          <path d="M188 156 Q192 108 198 54" stroke="#c084fc" strokeWidth="1.1" strokeLinecap="round" />
          {[
            [234, 42],
            [230, 58],
            [226, 74],
            [222, 90],
            [196, 68],
            [194, 84],
            [192, 100],
          ].map(([cx, cy], i) => (
            <g key={i}>
              <ellipse cx={cx - 5} cy={cy} rx="4" ry="2.2" transform={`rotate(-28 ${cx - 5} ${cy})`} fill="rgba(192,132,252,0.28)" stroke="#c084fc" strokeWidth="0.9" />
              <ellipse cx={cx + 5} cy={cy + 3} rx="4" ry="2.2" transform={`rotate(28 ${cx + 5} ${cy + 3})`} fill="rgba(168,85,247,0.24)" stroke="#a855f7" strokeWidth="0.9" />
            </g>
          ))}
        </svg>

        {/* Soft layered twilight cloud silhouette */}
        {isStage && (
          <svg
            className="absolute bottom-0 inset-x-0 w-full h-24 animate-vibe-wave"
            viewBox="0 0 600 100"
            preserveAspectRatio="none"
            fill="none"
            style={{ opacity: lineOpacity + 0.08 }}
          >
            <path
              d="M0 78 C60 44, 120 44, 170 68 C220 34, 300 34, 355 66 C415 36, 510 38, 600 70 L600 100 L0 100 Z"
              fill="rgba(192,132,252,0.16)"
            />
          </svg>
        )}
      </div>
    );
  }

  if (themeId === 'minimal') {
    return (
      <div className="pointer-events-none absolute inset-0 overflow-hidden select-none" aria-hidden="true">
        {ambientLayer}
        {/* Crisp Swiss architectural dot matrix & hairline compass geometry */}
        <svg
          className="absolute top-0 right-0 w-52 h-36 sm:w-72 sm:h-48"
          viewBox="0 0 280 180"
          fill="none"
          style={{ opacity: isDark ? 0.22 : 0.16 }}
        >
          <circle cx="212" cy="76" r="48" stroke="currentColor" strokeWidth="0.9" />
          <circle cx="212" cy="76" r="24" stroke="currentColor" strokeWidth="0.7" strokeDasharray="3 4" />
          <line x1="146" y1="76" x2="278" y2="76" stroke="currentColor" strokeWidth="0.7" />
          <line x1="212" y1="12" x2="212" y2="140" stroke="currentColor" strokeWidth="0.7" />
          <rect x="188" y="52" width="48" height="48" stroke="currentColor" strokeWidth="0.7" strokeOpacity="0.6" />
        </svg>
        {isStage && (
          <svg
            className="absolute bottom-8 left-8 w-36 h-36"
            viewBox="0 0 140 140"
            fill="none"
            style={{ opacity: isDark ? 0.18 : 0.14 }}
          >
            <path d="M12 128 L12 88 M12 128 L52 128" stroke="currentColor" strokeWidth="1.2" />
            <circle cx="44" cy="96" r="26" stroke="currentColor" strokeWidth="0.8" />
          </svg>
        )}
      </div>
    );
  }

  if (themeId === 'cyberpunk') {
    return (
      <div className="pointer-events-none absolute inset-0 overflow-hidden select-none" aria-hidden="true">
        {ambientLayer}
        {/* Dual cobalt & ultraviolet holographic glow */}
        <div
          className="absolute -top-12 right-0 w-56 h-56 rounded-full blur-3xl animate-vibe-glow"
          style={{
            background: 'radial-gradient(circle, rgba(56,189,248,0.5) 0%, transparent 70%)',
            opacity: glowOpacity,
          }}
        />
        {isStage && (
          <div
            className="absolute bottom-0 left-0 w-72 h-56 rounded-full blur-3xl animate-vibe-glow"
            style={{
              background: 'radial-gradient(circle, rgba(168,85,247,0.45) 0%, transparent 72%)',
              opacity: glowOpacity,
              animationDelay: '1.5s',
            }}
          />
        )}

        {/* Crisp circuit-board traces & illuminated node pins */}
        <svg
          className="absolute top-0 right-0 w-56 h-32 sm:w-72 sm:h-44"
          viewBox="0 0 280 160"
          fill="none"
          style={{ opacity: lineOpacity + 0.2 }}
        >
          <polyline points="280,26 220,26 196,50 132,50" stroke="#38bdf8" strokeWidth="1.3" />
          <polyline points="280,68 232,68 208,92 162,92" stroke="#a855f7" strokeWidth="1.2" />
          <polyline points="244,26 244,12 192,12" stroke="#38bdf8" strokeWidth="0.9" strokeOpacity="0.6" />
          <circle cx="132" cy="50" r="3.5" fill="#38bdf8" className="animate-vibe-twinkle" />
          <circle cx="162" cy="92" r="3" fill="#a855f7" className="animate-vibe-twinkle" style={{ animationDelay: '1.1s' }} />
          <circle cx="192" cy="12" r="2.5" fill="#38bdf8" />
        </svg>

        {/* Perspective synth horizon grid on stage */}
        {isStage && (
          <svg
            className="absolute bottom-0 inset-x-0 w-full h-36"
            viewBox="0 0 800 140"
            preserveAspectRatio="none"
            fill="none"
            style={{ opacity: isDark ? 0.28 : 0.18 }}
          >
            <line x1="0" y1="24" x2="800" y2="24" stroke="#38bdf8" strokeWidth="1" />
            <line x1="0" y1="52" x2="800" y2="52" stroke="#a855f7" strokeWidth="0.8" />
            <line x1="0" y1="88" x2="800" y2="88" stroke="#38bdf8" strokeWidth="0.8" />
            <line x1="0" y1="126" x2="800" y2="126" stroke="#a855f7" strokeWidth="0.8" />
            {[100, 220, 340, 460, 580, 700].map((x, idx) => (
              <line
                key={idx}
                x1={400 + (x - 400) * 0.45}
                y1="24"
                x2={x}
                y2="140"
                stroke="#38bdf8"
                strokeWidth="0.7"
                strokeOpacity="0.65"
              />
            ))}
          </svg>
        )}
      </div>
    );
  }

  if (themeId === 'custom') {
    return (
      <div className="pointer-events-none absolute inset-0 overflow-hidden select-none" aria-hidden="true">
        {ambientLayer}
        <div
          className="absolute -top-12 -right-8 w-56 h-56 rounded-full blur-3xl animate-vibe-glow"
          style={{
            background: 'radial-gradient(circle, var(--vibe-accent) 0%, transparent 72%)',
            opacity: glowOpacity,
          }}
        />
        <svg
          className="absolute top-0 right-0 w-56 h-36 sm:w-72 sm:h-48"
          viewBox="0 0 280 180"
          fill="none"
          style={{ opacity: lineOpacity + 0.18 }}
        >
          <path
            d="M276 16 C220 12, 198 76, 140 82 C102 86, 86 118, 56 140"
            stroke="var(--vibe-accent)"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <path
            d="M276 48 C230 48, 206 106, 152 114"
            stroke="var(--vibe-bubble-me)"
            strokeWidth="1.2"
            strokeDasharray="4 6"
            strokeLinecap="round"
          />
          <circle cx="212" cy="54" r="16" stroke="var(--vibe-accent)" strokeWidth="1" fill="var(--vibe-accent-soft)" className="animate-vibe-float" />
          <circle cx="152" cy="114" r="5" fill="var(--vibe-accent)" />
        </svg>
      </div>
    );
  }

  // Default theme: Luminous orbital glass prism rings & soft cobalt aurora
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden select-none" aria-hidden="true">
      {ambientLayer}
      <div
        className="absolute -top-14 -right-10 w-60 h-60 rounded-full blur-3xl animate-vibe-glow"
        style={{
          background:
            'radial-gradient(circle, rgba(59,130,246,0.48) 0%, rgba(56,189,248,0.22) 50%, transparent 74%)',
          opacity: glowOpacity,
        }}
      />
      {isStage && (
        <div
          className="absolute -bottom-16 -left-14 w-72 h-72 rounded-full blur-3xl animate-vibe-glow"
          style={{
            background: 'radial-gradient(circle, rgba(37,99,235,0.34) 0%, transparent 72%)',
            opacity: glowOpacity,
            animationDelay: '1.8s',
          }}
        />
      )}
      <svg
        className="absolute top-0 right-0 w-52 h-36 sm:w-72 sm:h-48"
        viewBox="0 0 280 180"
        fill="none"
        style={{ opacity: lineOpacity + 0.14 }}
      >
        <circle cx="236" cy="48" r="68" stroke="#3b82f6" strokeWidth="1.1" />
        <circle cx="236" cy="48" r="46" stroke="#38bdf8" strokeWidth="0.9" strokeDasharray="4 6" />
        <circle cx="236" cy="48" r="24" stroke="#60a5fa" strokeWidth="0.9" fill="rgba(59,130,246,0.1)" />
        <circle cx="188" cy="96" r="4" fill="#38bdf8" className="animate-vibe-twinkle" />
        <circle cx="256" cy="114" r="2.8" fill="#60a5fa" className="animate-vibe-twinkle" style={{ animationDelay: '1.2s' }} />
      </svg>
      {isStage && (
        <svg
          className="absolute bottom-4 left-6 w-48 h-36"
          viewBox="0 0 200 140"
          fill="none"
          style={{ opacity: lineOpacity + 0.1 }}
        >
          <path d="M12 126 A84 84 0 0 1 96 42" stroke="#3b82f6" strokeWidth="1" strokeDasharray="3 5" />
          <path d="M12 126 A56 56 0 0 1 68 70" stroke="#38bdf8" strokeWidth="1" />
        </svg>
      )}
    </div>
  );
};

export const ThemeDecorations = React.memo(ThemeDecorationsInner);
