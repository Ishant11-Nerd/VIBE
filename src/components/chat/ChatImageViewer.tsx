import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Download,
  ImageOff,
  Loader2,
  RotateCcw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

interface ChatImageViewerProps {
  src: string;
  alt?: string;
  fileName?: string;
  onClose: () => void;
}

const MIN_SCALE = 1;
const MAX_SCALE = 4;
const DOUBLE_TAP_SCALE = 2.5;

export const ChatImageViewer: React.FC<ChatImageViewerProps> = ({
  src,
  alt = 'Shared photo',
  fileName,
  onClose,
}) => {
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [retryToken, setRetryToken] = useState(0);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  // Touch & pointer gesture refs (pinch, pan, double-tap)
  const panStartRef = useRef<{
    clientX: number;
    clientY: number;
    originX: number;
    originY: number;
  } | null>(null);
  const pinchStartRef = useRef<{
    distance: number;
    scale: number;
    originX: number;
    originY: number;
    midX: number;
    midY: number;
  } | null>(null);
  const lastTapRef = useRef<{ time: number; x: number; y: number } | null>(null);
  const movedDuringTouchRef = useRef(false);

  useEffect(() => {
    setLoading(true);
    setLoadError(false);
    setScale(1);
    setOffset({ x: 0, y: 0 });
  }, [src, retryToken]);

  const clampOffset = useCallback(
    (nextX: number, nextY: number, nextScale: number) => {
      if (nextScale <= 1) return { x: 0, y: 0 };
      const stage = stageRef.current;
      const img = imgRef.current;
      if (!stage || !img) return { x: nextX, y: nextY };
      const stageRect = stage.getBoundingClientRect();
      const baseW = img.clientWidth || stageRect.width;
      const baseH = img.clientHeight || stageRect.height;
      const maxX = Math.max(0, (baseW * nextScale - stageRect.width) / 2 + 24);
      const maxY = Math.max(0, (baseH * nextScale - stageRect.height) / 2 + 24);
      return {
        x: Math.max(-maxX, Math.min(maxX, nextX)),
        y: Math.max(-maxY, Math.min(maxY, nextY)),
      };
    },
    []
  );

  const applyZoomAtPoint = useCallback(
    (targetScale: number, clientX?: number, clientY?: number) => {
      const clampedScale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, Number(targetScale.toFixed(2))));
      if (clampedScale <= 1.02) {
        setScale(1);
        setOffset({ x: 0, y: 0 });
        return;
      }

      const stage = stageRef.current;
      if (stage && clientX !== undefined && clientY !== undefined) {
        const rect = stage.getBoundingClientRect();
        const cx = clientX - (rect.left + rect.width / 2);
        const cy = clientY - (rect.top + rect.height / 2);
        const ratio = clampedScale / scale;
        const nextX = cx - (cx - offset.x) * ratio;
        const nextY = cy - (cy - offset.y) * ratio;
        setScale(clampedScale);
        setOffset(clampOffset(nextX, nextY, clampedScale));
        return;
      }

      setScale(clampedScale);
      setOffset((prev) => clampOffset(prev.x, prev.y, clampedScale));
    },
    [clampOffset, offset.x, offset.y, scale]
  );

  // Close cleanly on Escape or Android hardware back
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        applyZoomAtPoint(scale + 0.5);
      } else if (e.key === '-') {
        e.preventDefault();
        applyZoomAtPoint(scale - 0.5);
      } else if (e.key === '0') {
        e.preventDefault();
        applyZoomAtPoint(1);
      }
    };
    const onAndroidChatBack = (e: Event) => {
      e.preventDefault();
      onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('vibe-chat-back', onAndroidChatBack, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('vibe-chat-back', onAndroidChatBack, true);
    };
  }, [onClose, scale, applyZoomAtPoint]);

  const getTouchDistance = (t1: React.Touch, t2: React.Touch) =>
    Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (loading || loadError) return;
    if (e.touches.length === 2) {
      e.preventDefault();
      const [t1, t2] = [e.touches[0], e.touches[1]];
      pinchStartRef.current = {
        distance: Math.max(1, getTouchDistance(t1, t2)),
        scale,
        originX: offset.x,
        originY: offset.y,
        midX: (t1.clientX + t2.clientX) / 2,
        midY: (t1.clientY + t2.clientY) / 2,
      };
      panStartRef.current = null;
      movedDuringTouchRef.current = true;
      return;
    }

    if (e.touches.length === 1) {
      const t = e.touches[0];
      movedDuringTouchRef.current = false;
      pinchStartRef.current = null;
      panStartRef.current = {
        clientX: t.clientX,
        clientY: t.clientY,
        originX: offset.x,
        originY: offset.y,
      };
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2 && pinchStartRef.current) {
      e.preventDefault();
      const [t1, t2] = [e.touches[0], e.touches[1]];
      const dist = getTouchDistance(t1, t2);
      const start = pinchStartRef.current;
      const nextScale = Math.max(
        MIN_SCALE,
        Math.min(MAX_SCALE, start.scale * (dist / start.distance))
      );

      const stage = stageRef.current;
      if (stage) {
        const rect = stage.getBoundingClientRect();
        const cx = start.midX - (rect.left + rect.width / 2);
        const cy = start.midY - (rect.top + rect.height / 2);
        const ratio = nextScale / start.scale;
        const curMidX = (t1.clientX + t2.clientX) / 2;
        const curMidY = (t1.clientY + t2.clientY) / 2;
        const nextX = cx - (cx - start.originX) * ratio + (curMidX - start.midX);
        const nextY = cy - (cy - start.originY) * ratio + (curMidY - start.midY);
        setScale(nextScale);
        setOffset(clampOffset(nextX, nextY, nextScale));
      } else {
        setScale(nextScale);
      }
      return;
    }

    if (e.touches.length === 1 && panStartRef.current) {
      const t = e.touches[0];
      const dx = t.clientX - panStartRef.current.clientX;
      const dy = t.clientY - panStartRef.current.clientY;
      if (Math.hypot(dx, dy) > 6) {
        movedDuringTouchRef.current = true;
      }
      if (scale > 1.02) {
        e.preventDefault();
        setOffset(
          clampOffset(panStartRef.current.originX + dx, panStartRef.current.originY + dy, scale)
        );
      }
    }
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length < 2) {
      pinchStartRef.current = null;
    }
    if (e.touches.length === 0) {
      const wasTap = !movedDuringTouchRef.current && e.changedTouches.length === 1;
      panStartRef.current = null;

      if (wasTap && !loading && !loadError) {
        const t = e.changedTouches[0];
        const now = Date.now();
        const prevTap = lastTapRef.current;
        if (
          prevTap &&
          now - prevTap.time < 300 &&
          Math.hypot(t.clientX - prevTap.x, t.clientY - prevTap.y) < 36
        ) {
          lastTapRef.current = null;
          if (scale > 1.05) {
            applyZoomAtPoint(1);
          } else {
            applyZoomAtPoint(DOUBLE_TAP_SCALE, t.clientX, t.clientY);
          }
        } else {
          lastTapRef.current = { time: now, x: t.clientX, y: t.clientY };
        }
      }
    }
  };

  // Mouse drag-to-pan & double-click zoom on desktop
  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (scale <= 1.02 || e.button !== 0) return;
    e.preventDefault();
    panStartRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      originX: offset.x,
      originY: offset.y,
    };
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!panStartRef.current || scale <= 1.02) return;
    const dx = e.clientX - panStartRef.current.clientX;
    const dy = e.clientY - panStartRef.current.clientY;
    setOffset(
      clampOffset(panStartRef.current.originX + dx, panStartRef.current.originY + dy, scale)
    );
  };

  const handleMouseUp = () => {
    panStartRef.current = null;
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (loading || loadError) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.35 : -0.35;
    applyZoomAtPoint(scale + delta, e.clientX, e.clientY);
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (loading || loadError) return;
    if (scale > 1.05) {
      applyZoomAtPoint(1);
    } else {
      applyZoomAtPoint(DOUBLE_TAP_SCALE, e.clientX, e.clientY);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Image viewer"
      onClick={(e) => {
        e.stopPropagation();
        if (scale <= 1.02 && e.target === e.currentTarget) {
          onClose();
        }
      }}
      className="fixed inset-0 z-[70] bg-black/95 text-white flex flex-col select-none"
    >
      {/* Top Toolbar */}
      <div className="relative z-20 pt-safe px-3 sm:px-5 py-3 flex items-center justify-between gap-3 bg-gradient-to-b from-black/80 via-black/45 to-transparent">
        <div className="min-w-0 flex items-center gap-2">
          <p className="text-xs sm:text-sm font-semibold text-white/90 truncate max-w-[180px] sm:max-w-xs">
            {fileName || alt || 'Photo'}
          </p>
          {scale > 1.02 && (
            <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-white/15 text-white/90 tabular-nums shrink-0">
              {scale.toFixed(1)}x
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => applyZoomAtPoint(scale - 0.5)}
            disabled={loading || loadError || scale <= MIN_SCALE}
            className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-35 flex items-center justify-center transition cursor-pointer"
            title="Zoom out"
            aria-label="Zoom out"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => applyZoomAtPoint(scale + 0.5)}
            disabled={loading || loadError || scale >= MAX_SCALE}
            className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-35 flex items-center justify-center transition cursor-pointer"
            title="Zoom in"
            aria-label="Zoom in"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          {scale > 1.02 && (
            <button
              type="button"
              onClick={() => applyZoomAtPoint(1)}
              className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition cursor-pointer"
              title="Reset zoom"
              aria-label="Reset zoom"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          )}
          {src && !loadError && (
            <a
              href={src}
              download={fileName || 'vibe-photo.jpg'}
              target={src.startsWith('data:') ? undefined : '_blank'}
              rel={src.startsWith('data:') ? undefined : 'noreferrer'}
              onClick={(e) => e.stopPropagation()}
              className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition"
              title="Save photo"
              aria-label="Save photo"
            >
              <Download className="w-4 h-4" />
            </a>
          )}
          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center transition cursor-pointer"
            title="Close image viewer"
            aria-label="Close image viewer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Main Zoomable Image Canvas */}
      <div
        ref={stageRef}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        onWheel={handleWheel}
        onDoubleClick={handleDoubleClick}
        onClick={(e) => {
          if (e.target === stageRef.current && scale <= 1.02 && !movedDuringTouchRef.current) {
            onClose();
          }
        }}
        className={`relative flex-1 min-h-0 flex items-center justify-center overflow-hidden p-2 sm:p-6 ${
          scale > 1.02 ? 'cursor-grab active:cursor-grabbing' : 'cursor-zoom-in'
        }`}
        style={{ touchAction: 'none' }}
      >
        {loading && !loadError && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 pointer-events-none">
            <Loader2 className="w-8 h-8 animate-spin text-white/80" />
            <span className="text-xs font-medium text-white/70">Loading photo...</span>
          </div>
        )}

        {loadError ? (
          <div className="flex flex-col items-center justify-center text-center px-6 py-8 rounded-3xl bg-white/8 border border-white/15 max-w-xs gap-3">
            <ImageOff className="w-10 h-10 text-white/60" />
            <div>
              <p className="text-sm font-semibold text-white">Photo unavailable</p>
              <p className="text-xs text-white/65 mt-1">
                This image could not be loaded or is no longer available.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setRetryToken((t) => t + 1)}
                className="px-4 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-semibold cursor-pointer"
              >
                Retry
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-white text-black text-xs font-semibold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        ) : (
          <img
            key={`${src}-${retryToken}`}
            ref={imgRef}
            src={src}
            alt={alt}
            referrerPolicy="no-referrer"
            draggable={false}
            onLoad={() => {
              setLoading(false);
              setLoadError(false);
            }}
            onError={() => {
              setLoading(false);
              setLoadError(true);
            }}
            className="max-w-full max-h-full object-contain select-none transition-transform duration-100 ease-out"
            style={{
              opacity: loading ? 0 : 1,
              transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})`,
              transformOrigin: 'center center',
            }}
          />
        )}
      </div>

      {/* Subtle Bottom Hint */}
      {!loading && !loadError && (
        <div className="pb-safe px-4 py-2 text-center pointer-events-none">
          <p className="text-[11px] text-white/55">
            {scale > 1.02
              ? 'Drag to pan · Double-tap or pinch to reset'
              : 'Pinch or double-tap to zoom · Tap outside to close'}
          </p>
        </div>
      )}
    </div>
  );
};
