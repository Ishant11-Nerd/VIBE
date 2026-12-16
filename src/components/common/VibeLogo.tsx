import React, { useEffect, useId, useState } from 'react';
import { useResolvedMediaUrl } from '../../lib/media';
import { resolveColorMode, ThemePalette } from '../../lib/themes';
import { ColorMode, ThemeId } from '../../types/vibe';
import { THEME_DECOR_META, ThemeDecorations } from '../themes/ThemeDecorations';

export type VibeLogoId =
  | 'chevron-classic'
  | 'chevron-neon'
  | 'chevron-gold'
  | 'chevron-glass'
  | 'chevron-sunset'
  | 'chevron-emerald'
  | 'chevron-rose'
  | 'chevron-ocean'
  | 'chevron-swiss'
  | 'chevron-aurora'
  | 'chevron-retro'
  | 'chevron-blueprint'
  | 'chevron-clay'
  | 'chevron-prism'
  | 'chevron-ink';

export interface VibeLogoDefinition {
  id: VibeLogoId;
  name: string;
  tagline: string;
}

export const VIBE_LOGOS: VibeLogoDefinition[] = [
  { id: 'chevron-neon', name: 'Cyber Neon', tagline: 'Glowing cyan & magenta' },
  { id: 'chevron-classic', name: 'Obsidian Mint', tagline: 'Obsidian & vivid emerald' },
  { id: 'chevron-gold', name: 'Luxe Gold', tagline: 'Onyx & brushed champagne' },
  { id: 'chevron-glass', name: 'Frosted Glass', tagline: 'Translucent indigo prism' },
  { id: 'chevron-sunset', name: 'Sunset Glow', tagline: 'Warm coral & amber dusk' },
  { id: 'chevron-emerald', name: 'Forest Mint', tagline: 'Deep botanical spring' },
  { id: 'chevron-rose', name: 'Velvet Rose', tagline: 'Midnight wine & blush' },
  { id: 'chevron-ocean', name: 'Deep Ocean', tagline: 'Abyssal cobalt & aqua' },
  { id: 'chevron-swiss', name: 'Swiss Mono', tagline: 'Gallery white & ink' },
  { id: 'chevron-aurora', name: 'Aurora', tagline: 'Northern lights gradient' },
  { id: 'chevron-retro', name: 'Synth Retro', tagline: 'Scanline plum & neon' },
  { id: 'chevron-blueprint', name: 'Blueprint', tagline: 'Architectural drafting' },
  { id: 'chevron-clay', name: 'Soft Clay', tagline: 'Warm sand & terracotta' },
  { id: 'chevron-prism', name: '3D Prism', tagline: 'Sculpted faceted bevel' },
  { id: 'chevron-ink', name: 'Ink Brush', tagline: 'Calligraphic sumi paper' },
];

const LOGO_STORAGE_KEY = 'vibe_app_logo_id';
const LOGO_CHANGE_EVENT = 'vibe-logo-changed';

interface AndroidIconBridge {
  setAppLauncherIcon?: (logoId: string) => boolean;
  getAppLauncherIcon?: () => string;
}

function getAndroidIconBridge(): AndroidIconBridge | null {
  if (typeof window === 'undefined') return null;
  const bridge = (window as unknown as { VibeAndroidBridge?: AndroidIconBridge }).VibeAndroidBridge;
  if (bridge && typeof bridge.setAppLauncherIcon === 'function') {
    return bridge;
  }
  return null;
}

export function isNativeLauncherIconSupported(): boolean {
  return getAndroidIconBridge() !== null;
}

function isValidLogoId(value: string | null | undefined): value is VibeLogoId {
  return Boolean(value && VIBE_LOGOS.some((l) => l.id === value));
}

export function getStoredLogoId(): VibeLogoId {
  const androidBridge = getAndroidIconBridge();
  if (androidBridge && typeof androidBridge.getAppLauncherIcon === 'function') {
    try {
      const nativeId = androidBridge.getAppLauncherIcon();
      if (isValidLogoId(nativeId)) return nativeId;
    } catch {
      // Fallback to localStorage
    }
  }
  try {
    const saved = localStorage.getItem(LOGO_STORAGE_KEY);
    if (isValidLogoId(saved)) {
      return saved;
    }
  } catch {
    // ignore storage restriction
  }
  return 'chevron-neon';
}

function buildFaviconSvgString(logoId: VibeLogoId): string {
  const palette: Record<VibeLogoId, { bg: string; top: string; bot: string }> = {
    'chevron-classic': { bg: '#18181B', top: '#FFFFFF', bot: '#22C55E' },
    'chevron-neon': { bg: '#070B19', top: '#22D3EE', bot: '#EC4899' },
    'chevron-gold': { bg: '#0A0A0C', top: '#F5D061', bot: '#D97706' },
    'chevron-glass': { bg: '#4C1D95', top: '#FFFFFF', bot: '#BAE6FD' },
    'chevron-sunset': { bg: '#EA580C', top: '#FFFFFF', bot: '#FEF3C7' },
    'chevron-emerald': { bg: '#052E16', top: '#ECFDF5', bot: '#34D399' },
    'chevron-rose': { bg: '#270A19', top: '#FFF1F2', bot: '#FB7185' },
    'chevron-ocean': { bg: '#0C4A6E', top: '#FFFFFF', bot: '#38BDF8' },
    'chevron-swiss': { bg: '#FFFFFF', top: '#0F172A', bot: '#64748B' },
    'chevron-aurora': { bg: '#0F172A', top: '#5EEAD4', bot: '#C084FC' },
    'chevron-retro': { bg: '#1E0B36', top: '#FDE047', bot: '#EC4899' },
    'chevron-blueprint': { bg: '#1E3A8A', top: '#FFFFFF', bot: '#7DD3FC' },
    'chevron-clay': { bg: '#F5EFE6', top: '#1E293B', bot: '#EA580C' },
    'chevron-prism': { bg: '#0F172A', top: '#F8FAFC', bot: '#38BDF8' },
    'chevron-ink': { bg: '#FAF7F2', top: '#111827', bot: '#2563EB' },
  };
  const c = palette[logoId] || palette['chevron-neon'];
  if (logoId === 'chevron-neon') {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" fill="none"><rect width="512" height="512" rx="136" fill="#070B19"/><path d="M150 162 L256 286 L362 162" stroke="#22D3EE" stroke-width="34" stroke-linecap="round" stroke-linejoin="round"/><path d="M150 162 L256 286 L362 162" stroke="#CFFAFE" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"/><path d="M178 258 L256 350 L334 258" stroke="#EC4899" stroke-width="30" stroke-linecap="round" stroke-linejoin="round"/><path d="M178 258 L256 350 L334 258" stroke="#FBCFE8" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" fill="none"><rect width="512" height="512" rx="136" fill="${c.bg}"/><path d="M150 162 L256 286 L362 162" stroke="${c.top}" stroke-width="32" stroke-linecap="round" stroke-linejoin="round"/><path d="M178 258 L256 350 L334 258" stroke="${c.bot}" stroke-width="28" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

export function applyLogoToDocument(id: VibeLogoId): void {
  if (typeof document === 'undefined') return;
  try {
    const svgDataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(buildFaviconSvgString(id))}`;
    let iconLink = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (!iconLink) {
      iconLink = document.createElement('link');
      iconLink.rel = 'icon';
      document.head.appendChild(iconLink);
    }
    iconLink.type = 'image/svg+xml';
    iconLink.href = svgDataUrl;
  } catch {
    // Ignore DOM head update failures
  }
}

export function setStoredLogoId(id: VibeLogoId): { nativeUpdated: boolean } {
  try {
    localStorage.setItem(LOGO_STORAGE_KEY, id);
  } catch {
    // ignore storage restriction
  }

  applyLogoToDocument(id);

  let nativeUpdated = false;
  const androidBridge = getAndroidIconBridge();
  if (androidBridge && typeof androidBridge.setAppLauncherIcon === 'function') {
    try {
      nativeUpdated = Boolean(androidBridge.setAppLauncherIcon(id));
    } catch {
      nativeUpdated = false;
    }
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent<VibeLogoId>(LOGO_CHANGE_EVENT, { detail: id }));
  }
  return { nativeUpdated };
}

export function useVibeLogoId(): [VibeLogoId, (id: VibeLogoId) => { nativeUpdated: boolean }] {
  const [logoId, setLogoIdState] = useState<VibeLogoId>(() => getStoredLogoId());

  useEffect(() => {
    applyLogoToDocument(logoId);
  }, [logoId]);

  useEffect(() => {
    const onChange = (ev: Event) => {
      const next = (ev as CustomEvent<VibeLogoId>).detail;
      if (isValidLogoId(next)) {
        setLogoIdState(next);
      }
    };
    window.addEventListener(LOGO_CHANGE_EVENT, onChange as EventListener);
    return () => window.removeEventListener(LOGO_CHANGE_EVENT, onChange as EventListener);
  }, []);

  const updateLogo = (next: VibeLogoId) => {
    setLogoIdState(next);
    return setStoredLogoId(next);
  };

  return [logoId, updateLogo];
}

function renderChevronArtwork(logoId: VibeLogoId, uid: string): React.ReactNode {
  switch (logoId) {
    case 'chevron-classic':
      return (
        <>
          <rect width="512" height="512" rx="136" fill="#18181B" />
          <rect
            x="14"
            y="14"
            width="484"
            height="484"
            rx="124"
            stroke="rgba(255,255,255,0.1)"
            strokeWidth="10"
          />
          <path
            d="M150 162 L256 286 L362 162"
            stroke="#FFFFFF"
            strokeWidth="32"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M178 258 L256 350 L334 258"
            stroke="#22C55E"
            strokeWidth="28"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      );

    case 'chevron-neon':
      return (
        <>
          <defs>
            <filter id={`${uid}-glow`} x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur stdDeviation="12" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>
          <rect width="512" height="512" rx="136" fill="#070B19" />
          <path
            d="M150 162 L256 286 L362 162"
            stroke="#22D3EE"
            strokeWidth="30"
            strokeLinecap="round"
            strokeLinejoin="round"
            filter={`url(#${uid}-glow)`}
          />
          <path
            d="M150 162 L256 286 L362 162"
            stroke="#CFFAFE"
            strokeWidth="14"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M178 258 L256 350 L334 258"
            stroke="#EC4899"
            strokeWidth="26"
            strokeLinecap="round"
            strokeLinejoin="round"
            filter={`url(#${uid}-glow)`}
          />
          <path
            d="M178 258 L256 350 L334 258"
            stroke="#FBCFE8"
            strokeWidth="12"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      );

    case 'chevron-gold':
      return (
        <>
          <defs>
            <linearGradient id={`${uid}-gold1`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FEF08A" />
              <stop offset="50%" stopColor="#F5D061" />
              <stop offset="100%" stopColor="#CA8A04" />
            </linearGradient>
            <linearGradient id={`${uid}-gold2`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#F59E0B" />
              <stop offset="100%" stopColor="#B45309" />
            </linearGradient>
          </defs>
          <rect width="512" height="512" rx="136" fill="#0A0A0C" />
          <rect
            x="42"
            y="42"
            width="428"
            height="428"
            rx="102"
            stroke="rgba(245,208,97,0.3)"
            strokeWidth="8"
          />
          <path
            d="M150 162 L256 286 L362 162"
            stroke={`url(#${uid}-gold1)`}
            strokeWidth="32"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M178 258 L256 350 L334 258"
            stroke={`url(#${uid}-gold2)`}
            strokeWidth="28"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      );

    case 'chevron-glass':
      return (
        <>
          <defs>
            <linearGradient id={`${uid}-glassbg`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#312E81" />
              <stop offset="100%" stopColor="#7C3AED" />
            </linearGradient>
          </defs>
          <rect width="512" height="512" rx="136" fill={`url(#${uid}-glassbg)`} />
          <rect
            x="64"
            y="64"
            width="384"
            height="384"
            rx="94"
            fill="rgba(255,255,255,0.14)"
            stroke="rgba(255,255,255,0.36)"
            strokeWidth="8"
          />
          <path
            d="M150 162 L256 286 L362 162"
            stroke="#FFFFFF"
            strokeWidth="31"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M178 258 L256 350 L334 258"
            stroke="#BAE6FD"
            strokeWidth="27"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      );

    case 'chevron-sunset':
      return (
        <>
          <defs>
            <linearGradient id={`${uid}-sunset`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#E11D48" />
              <stop offset="55%" stopColor="#F97316" />
              <stop offset="100%" stopColor="#FACC15" />
            </linearGradient>
          </defs>
          <rect width="512" height="512" rx="136" fill={`url(#${uid}-sunset)`} />
          <path
            d="M150 162 L256 286 L362 162"
            stroke="#FFFFFF"
            strokeWidth="33"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M178 258 L256 350 L334 258"
            stroke="rgba(255,255,255,0.72)"
            strokeWidth="28"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      );

    case 'chevron-emerald':
      return (
        <>
          <defs>
            <linearGradient id={`${uid}-em`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#052E16" />
              <stop offset="100%" stopColor="#065F46" />
            </linearGradient>
          </defs>
          <rect width="512" height="512" rx="136" fill={`url(#${uid}-em)`} />
          <path
            d="M150 162 L256 286 L362 162"
            stroke="#ECFDF5"
            strokeWidth="32"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M178 258 L256 350 L334 258"
            stroke="#34D399"
            strokeWidth="28"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      );

    case 'chevron-rose':
      return (
        <>
          <defs>
            <linearGradient id={`${uid}-rose`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#270A19" />
              <stop offset="100%" stopColor="#4C0519" />
            </linearGradient>
          </defs>
          <rect width="512" height="512" rx="136" fill={`url(#${uid}-rose)`} />
          <path
            d="M150 162 L256 286 L362 162"
            stroke="#FFF1F2"
            strokeWidth="32"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M178 258 L256 350 L334 258"
            stroke="#FB7185"
            strokeWidth="28"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      );

    case 'chevron-ocean':
      return (
        <>
          <defs>
            <linearGradient id={`${uid}-ocean`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#0C4A6E" />
              <stop offset="100%" stopColor="#0B1120" />
            </linearGradient>
          </defs>
          <rect width="512" height="512" rx="136" fill={`url(#${uid}-ocean)`} />
          <path
            d="M150 162 L256 286 L362 162"
            stroke="#FFFFFF"
            strokeWidth="32"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M178 258 L256 350 L334 258"
            stroke="#38BDF8"
            strokeWidth="28"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      );

    case 'chevron-swiss':
      return (
        <>
          <rect width="512" height="512" rx="136" fill="#FFFFFF" />
          <rect
            x="22"
            y="22"
            width="468"
            height="468"
            rx="116"
            stroke="#CBD5E1"
            strokeWidth="12"
          />
          <path
            d="M150 162 L256 286 L362 162"
            stroke="#0F172A"
            strokeWidth="33"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M178 258 L256 350 L334 258"
            stroke="#64748B"
            strokeWidth="28"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      );

    case 'chevron-aurora':
      return (
        <>
          <defs>
            <linearGradient id={`${uid}-abg`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#090D24" />
              <stop offset="100%" stopColor="#1E1B4B" />
            </linearGradient>
            <linearGradient id={`${uid}-a1`} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#2DD4BF" />
              <stop offset="100%" stopColor="#818CF8" />
            </linearGradient>
            <linearGradient id={`${uid}-a2`} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#A855F7" />
              <stop offset="100%" stopColor="#F472B6" />
            </linearGradient>
          </defs>
          <rect width="512" height="512" rx="136" fill={`url(#${uid}-abg)`} />
          <path
            d="M150 162 L256 286 L362 162"
            stroke={`url(#${uid}-a1)`}
            strokeWidth="32"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M178 258 L256 350 L334 258"
            stroke={`url(#${uid}-a2)`}
            strokeWidth="28"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      );

    case 'chevron-retro':
      return (
        <>
          <defs>
            <linearGradient id={`${uid}-retro`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1E0B36" />
              <stop offset="100%" stopColor="#3B0764" />
            </linearGradient>
          </defs>
          <rect width="512" height="512" rx="136" fill={`url(#${uid}-retro)`} />
          {[96, 152, 208, 264, 320, 376, 432].map((y) => (
            <line
              key={y}
              x1="40"
              y1={y}
              x2="472"
              y2={y}
              stroke="rgba(255,255,255,0.08)"
              strokeWidth="4"
            />
          ))}
          <path
            d="M150 162 L256 286 L362 162"
            stroke="#FDE047"
            strokeWidth="32"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M178 258 L256 350 L334 258"
            stroke="#EC4899"
            strokeWidth="28"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      );

    case 'chevron-blueprint':
      return (
        <>
          <rect width="512" height="512" rx="136" fill="#1E3A8A" />
          {[128, 256, 384].map((p) => (
            <React.Fragment key={p}>
              <line x1={p} y1="24" x2={p} y2="488" stroke="rgba(255,255,255,0.14)" strokeWidth="3" />
              <line x1="24" y1={p} x2="488" y2={p} stroke="rgba(255,255,255,0.14)" strokeWidth="3" />
            </React.Fragment>
          ))}
          <rect
            x="64"
            y="64"
            width="384"
            height="384"
            rx="16"
            stroke="rgba(125,211,252,0.5)"
            strokeWidth="6"
          />
          <path
            d="M150 162 L256 286 L362 162"
            stroke="#FFFFFF"
            strokeWidth="28"
            strokeLinecap="square"
            strokeLinejoin="miter"
          />
          <path
            d="M178 258 L256 350 L334 258"
            stroke="#7DD3FC"
            strokeWidth="24"
            strokeLinecap="square"
            strokeLinejoin="miter"
          />
        </>
      );

    case 'chevron-clay':
      return (
        <>
          <rect width="512" height="512" rx="136" fill="#F5EFE6" />
          <path
            d="M150 162 L256 286 L362 162"
            stroke="#1E293B"
            strokeWidth="34"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M178 258 L256 350 L334 258"
            stroke="#EA580C"
            strokeWidth="29"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      );

    case 'chevron-prism':
      return (
        <>
          <rect width="512" height="512" rx="136" fill="#0F172A" />
          <polygon points="138,152 176,152 256,252 256,296" fill="#F8FAFC" />
          <polygon points="374,152 336,152 256,252 256,296" fill="#94A3B8" />
          <polygon points="166,249 200,249 256,320 256,362" fill="#38BDF8" />
          <polygon points="346,249 312,249 256,320 256,362" fill="#0284C7" />
        </>
      );

    case 'chevron-ink':
      return (
        <>
          <rect width="512" height="512" rx="136" fill="#FAF7F2" />
          <polygon points="137,156 173,148 256,262 339,148 375,156 256,304" fill="#111827" />
          <polygon points="170,256 198,248 256,324 314,248 342,256 256,364" fill="#2563EB" />
          <circle cx="256" cy="130" r="15" fill="#DC2626" />
        </>
      );
  }
}

export const VibeMark: React.FC<{
  size?: number;
  className?: string;
  logoId?: VibeLogoId;
}> = ({ size = 36, className = '', logoId }) => {
  const [activeLogoId] = useVibeLogoId();
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const resolvedId = logoId || activeLogoId;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 512 512"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 ${className}`}
      aria-hidden="true"
    >
      {renderChevronArtwork(resolvedId, uid)}
    </svg>
  );
};

interface SplashScreenProps {
  themeId?: ThemeId;
  mode?: ColorMode;
  palette?: ThemePalette;
  floatingHeartsEnabled?: boolean;
}

const SPLASH_LOGO_MOTION: Record<ThemeId, string> = {
  default: 'animate-splash-default',
  love: 'animate-splash-love',
  midnight: 'animate-splash-midnight',
  ocean: 'animate-splash-ocean',
  sunset: 'animate-splash-sunset',
  forest: 'animate-splash-forest',
  lavender: 'animate-splash-lavender',
  minimal: 'animate-splash-minimal',
  cyberpunk: 'animate-splash-cyber',
  custom: 'animate-splash-default',
};

const renderThemeEmblemAura = (themeId: ThemeId, mode: ColorMode, accentSecondary: string) => {
  const isDark = resolveColorMode(mode) === 'dark';

  switch (themeId) {
    case 'love':
      return (
        <>
          <div
            className="pointer-events-none absolute inset-[-22px] rounded-full border border-rose-400/40 animate-splash-ring"
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute inset-[-22px] rounded-full border border-pink-300/35 animate-splash-ring"
            style={{ animationDelay: '0.45s' }}
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute -inset-7 rounded-full blur-2xl opacity-50 animate-vibe-glow"
            style={{
              background:
                'radial-gradient(circle, rgba(244,63,94,0.55) 0%, rgba(251,113,133,0.18) 55%, transparent 75%)',
            }}
            aria-hidden="true"
          />
          <svg
            className="pointer-events-none absolute -top-5 -right-5 w-5 h-5 text-rose-400/80 animate-vibe-float"
            viewBox="0 0 24 24"
            fill="currentColor"
            aria-hidden="true"
          >
            <path d="M12 20.5s-7.2-4.6-9.1-9.1C1.4 7.8 4.1 4.5 7.4 4.5c2 0 3.7 1.1 4.6 2.7.9-1.6 2.6-2.7 4.6-2.7 3.3 0 6 3.3 4.5 6.9-1.9 4.5-9.1 9.1-9.1 9.1z" />
          </svg>
          <svg
            className="pointer-events-none absolute -bottom-4 -left-5 w-3.5 h-3.5 text-pink-400/75 animate-vibe-float"
            style={{ animationDelay: '1.2s' }}
            viewBox="0 0 24 24"
            fill="currentColor"
            aria-hidden="true"
          >
            <path d="M12 20.5s-7.2-4.6-9.1-9.1C1.4 7.8 4.1 4.5 7.4 4.5c2 0 3.7 1.1 4.6 2.7.9-1.6 2.6-2.7 4.6-2.7 3.3 0 6 3.3 4.5 6.9-1.9 4.5-9.1 9.1-9.1 9.1z" />
          </svg>
        </>
      );

    case 'midnight':
      return (
        <>
          <div
            className="pointer-events-none absolute -inset-8 rounded-full blur-2xl opacity-45 animate-vibe-glow"
            style={{
              background:
                'radial-gradient(circle, rgba(139,92,246,0.5) 0%, rgba(76,29,149,0.2) 55%, transparent 75%)',
            }}
            aria-hidden="true"
          />
          <svg
            className="pointer-events-none absolute -inset-6 w-[calc(100%+48px)] h-[calc(100%+48px)] animate-splash-orbit"
            viewBox="0 0 140 140"
            fill="none"
            aria-hidden="true"
          >
            <circle
              cx="70"
              cy="70"
              r="58"
              stroke={isDark ? 'rgba(196,181,253,0.34)' : 'rgba(109,40,217,0.26)'}
              strokeWidth="1"
              strokeDasharray="3 6"
            />
            <circle cx="70" cy="12" r="2.5" fill="#c4b5fd" />
            <circle cx="122" cy="96" r="1.8" fill="#a78bfa" />
          </svg>
          <span className="pointer-events-none absolute -top-5 left-2 w-1.5 h-1.5 rounded-full bg-violet-300 animate-vibe-twinkle" />
          <span
            className="pointer-events-none absolute -bottom-3 -right-4 w-1.5 h-1.5 rounded-full bg-indigo-300 animate-vibe-twinkle"
            style={{ animationDelay: '0.9s' }}
          />
        </>
      );

    case 'ocean':
      return (
        <>
          <div
            className="pointer-events-none absolute inset-[-20px] rounded-full border border-cyan-400/45 animate-splash-ring"
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute inset-[-20px] rounded-full border border-teal-300/35 animate-splash-ring"
            style={{ animationDelay: '0.55s' }}
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute -inset-7 rounded-full blur-2xl opacity-45 animate-vibe-glow"
            style={{
              background:
                'radial-gradient(circle, rgba(34,211,238,0.48) 0%, rgba(14,165,233,0.18) 55%, transparent 75%)',
            }}
            aria-hidden="true"
          />
          <span className="pointer-events-none absolute -bottom-5 left-3 w-2 h-2 rounded-full border border-cyan-300/70 animate-vibe-bubble" />
          <span
            className="pointer-events-none absolute -bottom-4 right-2 w-1.5 h-1.5 rounded-full bg-teal-300/60 animate-vibe-bubble"
            style={{ animationDelay: '1.1s' }}
          />
        </>
      );

    case 'sunset':
      return (
        <>
          <div
            className="pointer-events-none absolute -inset-9 rounded-full blur-2xl opacity-55 animate-vibe-glow"
            style={{
              background:
                'radial-gradient(circle, rgba(251,146,60,0.58) 0%, rgba(236,72,153,0.28) 52%, transparent 75%)',
            }}
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute -inset-4 rounded-full p-[1.5px] opacity-80 animate-splash-orbit"
            style={{
              background: 'conic-gradient(from 180deg, #fb923c, #ec4899, #a855f7, #fb923c)',
              WebkitMask: 'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
              WebkitMaskComposite: 'xor',
              maskComposite: 'exclude',
            }}
            aria-hidden="true"
          />
        </>
      );

    case 'forest':
      return (
        <>
          <div
            className="pointer-events-none absolute -inset-8 rounded-full blur-2xl opacity-45 animate-vibe-glow"
            style={{
              background:
                'radial-gradient(circle, rgba(74,222,128,0.44) 0%, rgba(21,128,61,0.18) 58%, transparent 76%)',
            }}
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute -inset-3.5 rounded-[28px] border border-emerald-400/30 animate-vibe-float"
            aria-hidden="true"
          />
          <span className="pointer-events-none absolute -top-4 -left-4 w-2 h-2 rounded-full bg-emerald-300 shadow-[0_0_10px_#4ade80] animate-vibe-firefly" />
          <span
            className="pointer-events-none absolute -bottom-3 -right-5 w-1.5 h-1.5 rounded-full bg-lime-300 shadow-[0_0_8px_#a3e635] animate-vibe-firefly"
            style={{ animationDelay: '1.3s' }}
          />
        </>
      );

    case 'lavender':
      return (
        <>
          <div
            className="pointer-events-none absolute -inset-9 rounded-full blur-2xl opacity-50 animate-vibe-glow"
            style={{
              background:
                'radial-gradient(circle, rgba(192,132,252,0.52) 0%, rgba(232,121,249,0.2) 56%, transparent 76%)',
            }}
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute -inset-4 rounded-full border border-purple-300/35 animate-splash-ring"
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute -inset-3 rounded-[26px] border border-fuchsia-300/25 rotate-6 animate-vibe-float"
            aria-hidden="true"
          />
        </>
      );

    case 'minimal':
      return (
        <>
          <svg
            className="pointer-events-none absolute -inset-6 w-[calc(100%+48px)] h-[calc(100%+48px)]"
            viewBox="0 0 140 140"
            fill="none"
            aria-hidden="true"
          >
            <rect
              x="16"
              y="16"
              width="108"
              height="108"
              rx="28"
              stroke="var(--vibe-border)"
              strokeWidth="1"
            />
            <line x1="70" y1="4" x2="70" y2="16" stroke="var(--vibe-text-muted)" strokeWidth="1" opacity="0.45" />
            <line x1="70" y1="124" x2="70" y2="136" stroke="var(--vibe-text-muted)" strokeWidth="1" opacity="0.45" />
            <line x1="4" y1="70" x2="16" y2="70" stroke="var(--vibe-text-muted)" strokeWidth="1" opacity="0.45" />
            <line x1="124" y1="70" x2="136" y2="70" stroke="var(--vibe-text-muted)" strokeWidth="1" opacity="0.45" />
          </svg>
        </>
      );

    case 'cyberpunk':
      return (
        <>
          <div
            className="pointer-events-none absolute -inset-8 rounded-full blur-2xl opacity-55 animate-vibe-glow"
            style={{
              background:
                'radial-gradient(circle, rgba(56,189,248,0.52) 0%, rgba(168,85,247,0.34) 55%, transparent 76%)',
            }}
            aria-hidden="true"
          />
          <svg
            className="pointer-events-none absolute -inset-5 w-[calc(100%+40px)] h-[calc(100%+40px)]"
            viewBox="0 0 132 132"
            fill="none"
            aria-hidden="true"
          >
            <path d="M14 34 V14 H34" stroke="#38bdf8" strokeWidth="2.5" strokeLinecap="square" />
            <path d="M98 14 H118 V34" stroke="#a855f7" strokeWidth="2.5" strokeLinecap="square" />
            <path d="M118 98 V118 H98" stroke="#38bdf8" strokeWidth="2.5" strokeLinecap="square" />
            <path d="M34 118 H14 V98" stroke="#a855f7" strokeWidth="2.5" strokeLinecap="square" />
          </svg>
          <div className="pointer-events-none absolute inset-0 z-20 rounded-[22px] overflow-hidden" aria-hidden="true">
            <div
              className="w-full h-1/2 animate-splash-cyber-scan"
              style={{
                background:
                  'linear-gradient(180deg, transparent 0%, rgba(56,189,248,0.42) 50%, transparent 100%)',
              }}
            />
          </div>
        </>
      );

    case 'custom':
      return (
        <>
          <div
            className="pointer-events-none absolute -inset-8 rounded-full blur-2xl opacity-45 animate-vibe-glow"
            style={{
              background:
                'radial-gradient(circle, var(--vibe-accent) 0%, var(--vibe-bubble-me) 50%, transparent 75%)',
            }}
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute inset-[-18px] rounded-full border animate-splash-ring"
            style={{ borderColor: 'var(--vibe-accent)', opacity: 0.4 }}
            aria-hidden="true"
          />
          <svg
            className="pointer-events-none absolute -inset-5 w-[calc(100%+40px)] h-[calc(100%+40px)] animate-splash-orbit"
            viewBox="0 0 132 132"
            fill="none"
            aria-hidden="true"
          >
            <circle
              cx="66"
              cy="66"
              r="56"
              stroke="var(--vibe-accent)"
              strokeOpacity="0.32"
              strokeWidth="1.2"
              strokeDasharray="10 8"
            />
          </svg>
        </>
      );

    case 'default':
    default:
      return (
        <>
          <div
            className="pointer-events-none absolute -inset-8 rounded-full blur-2xl opacity-40 animate-vibe-glow"
            style={{
              background: `radial-gradient(circle, var(--vibe-accent) 0%, ${accentSecondary}33 55%, transparent 76%)`,
            }}
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute inset-[-18px] rounded-full border border-sky-400/35 animate-splash-ring"
            aria-hidden="true"
          />
          <svg
            className="pointer-events-none absolute -inset-6 w-[calc(100%+48px)] h-[calc(100%+48px)] animate-splash-orbit"
            viewBox="0 0 140 140"
            fill="none"
            aria-hidden="true"
          >
            <circle
              cx="70"
              cy="70"
              r="58"
              stroke="var(--vibe-accent)"
              strokeOpacity="0.3"
              strokeWidth="1.2"
              strokeDasharray="6 8"
            />
            <circle cx="70" cy="12" r="2.8" fill={accentSecondary} />
          </svg>
        </>
      );
  }
};

export const SplashScreen: React.FC<SplashScreenProps> = ({
  themeId = 'default',
  mode = 'dark',
  palette,
  floatingHeartsEnabled = true,
}) => {
  const meta = THEME_DECOR_META[themeId] || THEME_DECOR_META.default;
  const logoMotion = SPLASH_LOGO_MOTION[themeId] || 'animate-splash-default';
  const isGradientTitle =
    themeId === 'love' ||
    themeId === 'sunset' ||
    themeId === 'ocean' ||
    themeId === 'cyberpunk' ||
    themeId === 'custom';

  const resolvedSplashWallpaper = useResolvedMediaUrl(palette?.wallpaper || '');

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[var(--vibe-app-bg)] text-[var(--vibe-text)] overflow-hidden"
      style={{
        backgroundImage: palette?.gradientBg,
      }}
    >
      {/* Active theme subtle wallpaper */}
      {resolvedSplashWallpaper && (
        <div
          className="pointer-events-none absolute inset-0 bg-cover bg-center"
          style={{
            backgroundImage: `url(${resolvedSplashWallpaper})`,
            opacity: Math.min((palette?.wallpaperOpacity || 0.25) * 0.75, 0.3),
          }}
          aria-hidden="true"
        />
      )}

      {/* Full ambient theme artwork (vines/hearts, constellations, ocean waves, horizon sun, ferns, grid, etc.) */}
      <ThemeDecorations
        themeId={themeId}
        mode={mode}
        variant="stage"
        floatingHeartsEnabled={floatingHeartsEnabled}
      />

      {/* Center logo & themed identity */}
      <div className="relative z-10 flex flex-col items-center gap-5 px-6">
        <div className={`relative flex items-center justify-center ${logoMotion}`}>
          {renderThemeEmblemAura(themeId, mode, meta.accentSecondary)}
          <div
            className="relative z-10 rounded-[22px] p-[2px]"
            style={{
              background:
                themeId === 'minimal'
                  ? 'var(--vibe-border)'
                  : meta.storyGradient,
              boxShadow:
                themeId === 'minimal'
                  ? '0 10px 28px rgba(15, 23, 42, 0.14)'
                  : '0 18px 42px -8px color-mix(in srgb, var(--vibe-accent) 45%, transparent)',
            }}
          >
            <div className="rounded-[20px] overflow-hidden bg-[var(--vibe-surface)]">
              <VibeMark size={72} />
            </div>
          </div>
        </div>

        <div className="text-center max-w-xs animate-splash-text">
          <h1
            className={`text-2xl font-extrabold font-display ${
              themeId === 'minimal'
                ? 'tracking-[0.26em]'
                : themeId === 'cyberpunk'
                  ? 'tracking-[0.2em]'
                  : 'tracking-tight'
            }`}
            style={
              isGradientTitle
                ? {
                    backgroundImage: meta.storyGradient,
                    WebkitBackgroundClip: 'text',
                    WebkitTextFillColor: 'transparent',
                  }
                : undefined
            }
          >
            VIBE
          </h1>
          <p className="text-xs text-[var(--vibe-text-muted)] mt-1.5 leading-relaxed">
            {meta.homeQuote}
          </p>

          {/* Subtle theme-colored loading shimmer bar */}
          <div className="mt-4 mx-auto h-[3px] w-24 rounded-full overflow-hidden bg-[var(--vibe-border)]">
            <div
              className="h-full w-full rounded-full animate-splash-progress"
              style={{ background: meta.storyGradient }}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
