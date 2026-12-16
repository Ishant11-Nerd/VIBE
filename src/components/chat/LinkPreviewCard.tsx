import React, { useEffect, useState } from 'react';
import { ExternalLink, Globe, Instagram, Play, Youtube } from 'lucide-react';
import {
  fetchSafeYouTubeMeta,
  openExternalLink,
  ParsedExternalLink,
  SafeYouTubeMeta,
} from '../../lib/links';

export const LinkPreviewCard: React.FC<{
  link: ParsedExternalLink;
  isMine?: boolean;
  compact?: boolean;
}> = ({ link, isMine = false, compact = false }) => {
  const [ytMeta, setYtMeta] = useState<SafeYouTubeMeta | null>(null);
  const [thumbFailed, setThumbFailed] = useState(false);

  useEffect(() => {
    setThumbFailed(false);
    setYtMeta(null);
    if (link.provider !== 'youtube' || !link.videoId || compact) return;
    let cancelled = false;
    void fetchSafeYouTubeMeta(link.videoId).then((meta) => {
      if (!cancelled && meta) {
        setYtMeta(meta);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [link.provider, link.videoId, compact]);

  const handleOpen = (e: React.MouseEvent) => {
    e.stopPropagation();
    void openExternalLink(link.url);
  };

  const containerSurface = isMine
    ? 'bg-black/22 border-white/18 text-current hover:bg-black/30'
    : 'bg-[var(--vibe-surface)]/88 border-[var(--vibe-border)] text-[var(--vibe-text)] hover:bg-[var(--vibe-surface-elevated)]';

  if (link.provider === 'youtube') {
    const showThumb = Boolean(link.thumbnailUrl) && !thumbFailed && !compact;
    return (
      <button
        type="button"
        onClick={handleOpen}
        className={`mt-2 w-full max-w-[300px] rounded-2xl border overflow-hidden text-left transition active:scale-[0.985] cursor-pointer block ${containerSurface}`}
        aria-label={`Open YouTube link: ${ytMeta?.title || link.url}`}
      >
        {showThumb && (
          <div className="relative aspect-video w-full bg-slate-950 overflow-hidden">
            <img
              src={link.thumbnailUrl}
              alt={ytMeta?.title ? `YouTube video thumbnail: ${ytMeta.title}` : 'YouTube video preview'}
              referrerPolicy="no-referrer"
              loading="lazy"
              onError={() => setThumbFailed(true)}
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/15 flex items-center justify-center">
              <span className="w-11 h-11 rounded-full bg-rose-600/95 text-white flex items-center justify-center shadow-lg">
                <Play className="w-5 h-5 fill-current ml-0.5" />
              </span>
            </div>
            <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-black/75 text-white text-[10px] font-bold inline-flex items-center gap-1">
              <Youtube className="w-3 h-3 text-rose-400" />
              {link.badge}
            </span>
          </div>
        )}

        <div className="px-3 py-2.5 flex items-center justify-between gap-2.5">
          <div className="min-w-0">
            {!showThumb && (
              <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-rose-400 mb-0.5">
                <Youtube className="w-3.5 h-3.5 shrink-0" />
                <span>{link.badge}</span>
              </div>
            )}
            <p className="text-xs font-semibold leading-snug line-clamp-2">
              {ytMeta?.title || 'Watch on YouTube'}
            </p>
            <p className="text-[11px] opacity-75 truncate mt-0.5">
              {ytMeta?.authorName ? `${ytMeta.authorName} · youtube.com` : `${link.domain}${link.pathSummary}`}
            </p>
          </div>
          <ExternalLink className="w-4 h-4 shrink-0 opacity-75" />
        </div>
      </button>
    );
  }

  if (link.provider === 'instagram') {
    return (
      <button
        type="button"
        onClick={handleOpen}
        className={`mt-2 w-full max-w-[300px] rounded-2xl border overflow-hidden text-left transition active:scale-[0.985] cursor-pointer block ${containerSurface}`}
        aria-label={`Open Instagram link: ${link.url}`}
      >
        <div
          className="h-1 w-full"
          style={{ background: 'linear-gradient(90deg, #f59e0b, #ec4899, #8b5cf6)' }}
        />
        <div className="px-3 py-2.5 flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-amber-500 via-pink-500 to-violet-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <Instagram className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold truncate">{link.badge}</p>
              <p className="text-[11px] opacity-75 truncate">
                {link.domain}
                {link.pathSummary !== '/' ? link.pathSummary : ''}
              </p>
            </div>
          </div>
          <ExternalLink className="w-4 h-4 shrink-0 opacity-75" />
        </div>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleOpen}
      className={`mt-2 w-full max-w-[300px] rounded-2xl border px-3 py-2.5 text-left transition active:scale-[0.985] cursor-pointer flex items-center justify-between gap-2.5 ${containerSurface}`}
      aria-label={`Open website link: ${link.url}`}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="w-8 h-8 rounded-xl bg-sky-500/15 text-sky-400 flex items-center justify-center shrink-0">
          <Globe className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          <p className="text-xs font-semibold truncate">{link.domain}</p>
          <p className="text-[11px] opacity-75 truncate">
            {link.pathSummary !== '/' ? link.pathSummary : link.url}
          </p>
        </div>
      </div>
      <ExternalLink className="w-4 h-4 shrink-0 opacity-75" />
    </button>
  );
};
