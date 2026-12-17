import React, { useEffect, useState } from 'react';
import { Bookmark, Users } from 'lucide-react';
import { useResolvedMediaUrl } from '../../lib/media';

interface AvatarProps {
  src?: string;
  name: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  isOnline?: boolean;
  showOnlineDot?: boolean;
  kind?: 'user' | 'group' | 'self';
}

const SIZE_MAP = {
  xs: 'w-7 h-7 text-xs',
  sm: 'w-9 h-9 text-xs',
  md: 'w-11 h-11 text-sm',
  lg: 'w-14 h-14 text-base',
  xl: 'w-20 h-20 text-xl',
};

const COLOR_PAIRS = [
  'bg-blue-600 text-white',
  'bg-rose-600 text-white',
  'bg-emerald-600 text-white',
  'bg-violet-600 text-white',
  'bg-amber-600 text-white',
  'bg-cyan-600 text-white',
];

function getInitials(name: string): string {
  const clean = name.trim();
  if (!clean) return 'V';
  const parts = clean.split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function getColorClass(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  return COLOR_PAIRS[Math.abs(hash) % COLOR_PAIRS.length];
}

export const Avatar: React.FC<AvatarProps> = ({
  src,
  name,
  size = 'md',
  isOnline = false,
  showOnlineDot = false,
  kind = 'user',
}) => {
  const resolvedSrc = useResolvedMediaUrl(src);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [resolvedSrc]);

  return (
    <div className={`relative shrink-0 ${SIZE_MAP[size]}`}>
      {resolvedSrc && !imgFailed ? (
        <img
          src={resolvedSrc}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full rounded-full object-cover ring-1 ring-black/5 dark:ring-white/10"
        />
      ) : kind === 'self' ? (
        <div
          className="w-full h-full rounded-full flex items-center justify-center font-semibold"
          style={{
            backgroundColor: 'var(--vibe-accent-soft)',
            color: 'var(--vibe-accent)',
          }}
        >
          <Bookmark className="w-1/2 h-1/2" />
        </div>
      ) : kind === 'group' ? (
        <div
          className="w-full h-full rounded-full flex items-center justify-center font-semibold"
          style={{
            backgroundColor: 'var(--vibe-accent-soft)',
            color: 'var(--vibe-accent)',
          }}
        >
          <Users className="w-1/2 h-1/2" />
        </div>
      ) : (
        <div
          className={`w-full h-full rounded-full flex items-center justify-center font-semibold tracking-tight ${getColorClass(name)}`}
        >
          {getInitials(name)}
        </div>
      )}

      {showOnlineDot && isOnline && kind === 'user' && (
        <span
          title="Online"
          aria-label="Online"
          className="block absolute bottom-0 right-0 z-10 w-3 h-3 rounded-full ring-2 ring-[var(--vibe-surface)] pointer-events-none"
          style={{ backgroundColor: 'var(--vibe-online, #22c55e)' }}
        />
      )}
    </div>
  );
};
