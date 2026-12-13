import React, { useEffect, useState } from 'react';

export type VibeLogoId =
  | 'minimal-v'
  | 'monoline'
  | 'split-prism'
  | 'pulse-wave'
  | 'bubble-v'
  | 'orbit'
  | 'chevron'
  | 'soft-pill'
  | 'heart-min'
  | 'diamond'
  | 'crescent'
  | 'infinity'
  | 'grid-four'
  | 'horizon'
  | 'ink-mono';

export interface VibeLogoDefinition {
  id: VibeLogoId;
  name: string;
  tagline: string;
}

export const VIBE_LOGOS: VibeLogoDefinition[] = [
  { id: 'minimal-v', name: 'Pure V', tagline: 'Clean architectural mark' },
  { id: 'monoline', name: 'Monoline', tagline: 'Ultra-thin single stroke' },
  { id: 'split-prism', name: 'Split Prism', tagline: 'Geometric dual slash' },
  { id: 'pulse-wave', name: 'Pulse', tagline: 'Minimal vibe waveform' },
  { id: 'bubble-v', name: 'Bubble', tagline: 'Minimal chat outline' },
  { id: 'orbit', name: 'Orbit', tagline: 'Calm ring & point' },
  { id: 'chevron', name: 'Chevron', tagline: 'Layered double V' },
  { id: 'soft-pill', name: 'Capsule', tagline: 'Soft balanced dot & arc' },
  { id: 'heart-min', name: 'Pure Heart', tagline: 'Minimal line heart' },
  { id: 'diamond', name: 'Facet', tagline: 'Precision diamond frame' },
  { id: 'crescent', name: 'Nocturne', tagline: 'Minimalist moon & star' },
  { id: 'infinity', name: 'Loop', tagline: 'Continuous bond mark' },
  { id: 'grid-four', name: 'Bauhaus', tagline: 'Four-point Swiss grid' },
  { id: 'horizon', name: 'Horizon', tagline: 'Rising arc & line' },
  { id: 'ink-mono', name: 'Swiss Ink', tagline: 'High-contrast monochrome' },
];

const LOGO_STORAGE_KEY = 'vibe_app_logo_id';
const LOGO_CHANGE_EVENT = 'vibe-logo-changed';

export function getStoredLogoId(): VibeLogoId {
  try {
    const saved = localStorage.getItem(LOGO_STORAGE_KEY);
    if (saved && VIBE_LOGOS.some((l) => l.id === saved)) {
      return saved as VibeLogoId;
    }
  } catch {
    // ignore storage restriction
  }
  return 'minimal-v';
}

export function setStoredLogoId(id: VibeLogoId): void {
  try {
    localStorage.setItem(LOGO_STORAGE_KEY, id);
  } catch {
    // ignore storage restriction
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent<VibeLogoId>(LOGO_CHANGE_EVENT, { detail: id }));
  }
}

export function useVibeLogoId(): [VibeLogoId, (id: VibeLogoId) => void] {
  const [logoId, setLogoIdState] = useState<VibeLogoId>(() => getStoredLogoId());

  useEffect(() => {
    const onChange = (ev: Event) => {
      const next = (ev as CustomEvent<VibeLogoId>).detail;
      if (next && VIBE_LOGOS.some((l) => l.id === next)) {
        setLogoIdState(next);
      }
    };
    window.addEventListener(LOGO_CHANGE_EVENT, onChange as EventListener);
    return () => window.removeEventListener(LOGO_CHANGE_EVENT, onChange as EventListener);
  }, []);

  const updateLogo = (next: VibeLogoId) => {
    setLogoIdState(next);
    setStoredLogoId(next);
  };

  return [logoId, updateLogo];
}

function renderLogoArtwork(logoId: VibeLogoId): React.ReactNode {
  switch (logoId) {
    case 'minimal-v':
      return (
        <>
          <rect width="512" height="512" rx="136" fill="#0F172A" />
          <rect
            x="14"
            y="14"
            width="484"
            height="484"
            rx="124"
            stroke="rgba(255,255,255,0.12)"
            strokeWidth="12"
          />
          <path
            d="M156 176 L256 352 L356 176"
            stroke="#FFFFFF"
            strokeWidth="36"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="256" cy="158" r="14" fill="var(--vibe-accent, #3B82F6)" />
        </>
      );

    case 'monoline':
      return (
        <>
          <rect width="512" height="512" rx="136" fill="#111827" />
          <circle cx="256" cy="256" r="184" stroke="rgba(255,255,255,0.16)" strokeWidth="14" />
          <path
            d="M168 184 L256 344 L344 184"
            stroke="#FFFFFF"
            strokeWidth="22"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      );

    case 'split-prism':
      return (
        <>
          <rect width="512" height="512" rx="136" fill="var(--vibe-accent, #2563EB)" />
          <path
            d="M150 156 L228 356"
            stroke="#FFFFFF"
            strokeWidth="44"
            strokeLinecap="round"
          />
          <path
            d="M362 156 L290 338"
            stroke="rgba(255,255,255,0.58)"
            strokeWidth="44"
            strokeLinecap="round"
          />
        </>
      );

    case 'pulse-wave':
      return (
        <>
          <rect width="512" height="512" rx="136" fill="#090D16" />
          <path
            d="M96 266 H166 L210 176 L264 338 L314 218 L350 266 H416"
            stroke="#FFFFFF"
            strokeWidth="28"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="416" cy="266" r="16" fill="var(--vibe-accent, #38BDF8)" />
        </>
      );

    case 'bubble-v':
      return (
        <>
          <rect width="512" height="512" rx="136" fill="var(--vibe-accent, #2563EB)" />
          <path
            d="M132 192 C132 156 160 128 196 128 H316 C352 128 380 156 380 192 V276 C380 312 352 340 316 340 H232 L166 384 V340 C145 332 132 308 132 276 Z"
            stroke="#FFFFFF"
            strokeWidth="26"
            strokeLinejoin="round"
          />
          <path
            d="M210 212 L256 274 L302 212"
            stroke="#FFFFFF"
            strokeWidth="26"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      );

    case 'orbit':
      return (
        <>
          <rect width="512" height="512" rx="136" fill="#0B1120" />
          <circle cx="256" cy="256" r="134" stroke="#FFFFFF" strokeWidth="20" strokeOpacity="0.92" />
          <circle cx="256" cy="256" r="46" fill="var(--vibe-accent, #38BDF8)" />
          <circle cx="352" cy="162" r="22" fill="#FFFFFF" />
        </>
      );

    case 'chevron':
      return (
        <>
          <rect width="512" height="512" rx="136" fill="#18181B" />
          <path
            d="M150 162 L256 286 L362 162"
            stroke="#FFFFFF"
            strokeWidth="30"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M178 258 L256 350 L334 258"
            stroke="var(--vibe-accent, #60A5FA)"
            strokeWidth="26"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      );

    case 'soft-pill':
      return (
        <>
          <rect width="512" height="512" rx="256" fill="#0F172A" />
          <rect
            x="104"
            y="186"
            width="304"
            height="140"
            rx="70"
            stroke="#FFFFFF"
            strokeWidth="24"
          />
          <circle cx="192" cy="256" r="24" fill="var(--vibe-accent, #38BDF8)" />
          <line x1="250" y1="256" x2="342" y2="256" stroke="#FFFFFF" strokeWidth="24" strokeLinecap="round" />
        </>
      );

    case 'heart-min':
      return (
        <>
          <rect width="512" height="512" rx="136" fill="#190E16" />
          <path
            d="M256 364 C256 364 134 288 134 204 C134 162 166 134 204 134 C228 134 246 146 256 164 C266 146 284 134 308 134 C346 134 378 162 378 204 C378 288 256 364 256 364 Z"
            stroke="#FB7185"
            strokeWidth="28"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      );

    case 'diamond':
      return (
        <>
          <rect width="512" height="512" rx="136" fill="#0C1222" />
          <polygon
            points="256,96 416,256 256,416 96,256"
            stroke="#FFFFFF"
            strokeWidth="22"
            strokeLinejoin="round"
          />
          <path
            d="M202 214 L256 306 L310 214"
            stroke="var(--vibe-accent, #38BDF8)"
            strokeWidth="26"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      );

    case 'crescent':
      return (
        <>
          <rect width="512" height="512" rx="136" fill="#0A0F1D" />
          <path
            d="M312 132 C240 132 182 190 182 262 C182 334 240 392 312 392 C338 392 362 384 382 370 C356 378 326 374 300 356 C248 320 242 246 280 198 C294 180 314 166 338 160 C330 142 322 132 312 132 Z"
            fill="#FFFFFF"
          />
          <circle cx="344" cy="184" r="18" fill="var(--vibe-accent, #38BDF8)" />
        </>
      );

    case 'infinity':
      return (
        <>
          <rect width="512" height="512" rx="136" fill="#101827" />
          <path
            d="M180 312 C142 312 114 286 114 256 C114 226 142 200 180 200 C226 200 286 312 332 312 C370 312 398 286 398 256 C398 226 370 200 332 200 C286 200 226 312 180 312 Z"
            stroke="#FFFFFF"
            strokeWidth="28"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      );

    case 'grid-four':
      return (
        <>
          <rect width="512" height="512" rx="136" fill="#0F172A" />
          <rect x="136" y="136" width="100" height="100" rx="26" fill="#FFFFFF" />
          <rect x="276" y="136" width="100" height="100" rx="50" fill="var(--vibe-accent, #3B82F6)" />
          <rect x="136" y="276" width="100" height="100" rx="50" fill="rgba(255,255,255,0.38)" />
          <rect x="276" y="276" width="100" height="100" rx="26" fill="#FFFFFF" />
        </>
      );

    case 'horizon':
      return (
        <>
          <rect width="512" height="512" rx="136" fill="#111827" />
          <path
            d="M148 300 A108 108 0 0 1 364 300"
            stroke="var(--vibe-accent, #38BDF8)"
            strokeWidth="28"
            strokeLinecap="round"
          />
          <line x1="112" y1="322" x2="400" y2="322" stroke="#FFFFFF" strokeWidth="24" strokeLinecap="round" />
          <circle cx="256" cy="248" r="22" fill="#FFFFFF" />
        </>
      );

    case 'ink-mono':
      return (
        <>
          <rect width="512" height="512" rx="136" fill="#FFFFFF" />
          <rect
            x="12"
            y="12"
            width="488"
            height="488"
            rx="126"
            stroke="#0F172A"
            strokeWidth="20"
          />
          <path
            d="M154 166 L256 358 L358 166"
            stroke="#0F172A"
            strokeWidth="44"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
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
      {renderLogoArtwork(resolvedId)}
    </svg>
  );
};

export const SplashScreen: React.FC = () => (
  <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[var(--vibe-app-bg)] text-[var(--vibe-text)] overflow-hidden">
    <div
      className="pointer-events-none absolute w-80 h-80 rounded-full blur-3xl opacity-25 animate-vibe-glow"
      style={{
        background: 'radial-gradient(circle, var(--vibe-accent) 0%, transparent 70%)',
      }}
    />
    <div className="relative z-10 flex flex-col items-center gap-4 animate-heart-burst">
      <VibeMark size={68} className="shadow-xl rounded-[18px]" />
      <div className="text-center">
        <h1 className="text-2xl font-extrabold tracking-tight font-display">VIBE</h1>
        <p className="text-xs text-[var(--vibe-text-muted)] mt-1">
          Personal messaging, crafted for closeness
        </p>
      </div>
    </div>
  </div>
);
