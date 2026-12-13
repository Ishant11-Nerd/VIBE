import React from 'react';

export const VibeMark: React.FC<{ size?: number; className?: string }> = ({
  size = 36,
  className = '',
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 512 512"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={`shrink-0 ${className}`}
    aria-hidden="true"
  >
    <defs>
      <linearGradient id="vibeMarkGrad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="var(--vibe-accent, #2563EB)" />
        <stop offset="100%" stopColor="#EC4899" />
      </linearGradient>
    </defs>
    <rect width="512" height="512" rx="124" fill="url(#vibeMarkGrad)" />
    <path
      d="M142 174 L228 344 C240 366 272 366 284 344 L370 174"
      stroke="#FFFFFF"
      strokeWidth="44"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <circle cx="256" cy="148" r="24" fill="#FFFFFF" fillOpacity="0.95" />
  </svg>
);

export const SplashScreen: React.FC = () => (
  <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[var(--vibe-app-bg)] text-[var(--vibe-text)] overflow-hidden">
    <div
      className="pointer-events-none absolute w-80 h-80 rounded-full blur-3xl opacity-30 animate-vibe-glow"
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
