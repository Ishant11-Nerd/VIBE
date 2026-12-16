import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Loader2, Move, RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react';

interface AvatarCropModalProps {
  file: File;
  onCancel: () => void;
  onConfirm: (croppedBlob: Blob) => Promise<void> | void;
}

const CROP_VIEW_SIZE = 256;
const OUTPUT_SIZE = 512;

export const AvatarCropModal: React.FC<AvatarCropModalProps> = ({
  file,
  onCancel,
  onConfirm,
}) => {
  const [imageUrl, setImageUrl] = useState<string>('');
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const imgRef = useRef<HTMLImageElement | null>(null);
  const dragRef = useRef<{
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);

  useEffect(() => {
    const url = URL.createObjectURL(file);
    setImageUrl(url);
    setNaturalSize(null);
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    setErrorMsg(null);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [file]);

  // Base scale that ensures image completely covers the square/circle viewport at zoom = 1
  const baseScale = naturalSize
    ? Math.max(CROP_VIEW_SIZE / naturalSize.w, CROP_VIEW_SIZE / naturalSize.h)
    : 1;
  const totalScale = baseScale * zoom;

  const clampOffset = useCallback(
    (nextX: number, nextY: number, nextZoom: number) => {
      if (!naturalSize) return { x: 0, y: 0 };
      const effScale = Math.max(CROP_VIEW_SIZE / naturalSize.w, CROP_VIEW_SIZE / naturalSize.h) * nextZoom;
      const renderedW = naturalSize.w * effScale;
      const renderedH = naturalSize.h * effScale;
      const maxX = Math.max(0, (renderedW - CROP_VIEW_SIZE) / 2);
      const maxY = Math.max(0, (renderedH - CROP_VIEW_SIZE) / 2);
      return {
        x: Math.max(-maxX, Math.min(maxX, nextX)),
        y: Math.max(-maxY, Math.min(maxY, nextY)),
      };
    },
    [naturalSize]
  );

  const handleZoomChange = (nextZoom: number) => {
    const clamped = Math.max(1, Math.min(3, Number(nextZoom.toFixed(2))));
    setZoom(clamped);
    setOffset((prev) => clampOffset(prev.x, prev.y, clamped));
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) {
        e.preventDefault();
        onCancel();
      }
    };
    const onBack = (e: Event) => {
      if (!saving) {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('vibe-settings-back', onBack);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('vibe-settings-back', onBack);
    };
  }, [onCancel, saving]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!naturalSize || saving) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      originX: offset.x,
      originY: offset.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current || !naturalSize) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    setOffset(clampOffset(dragRef.current.originX + dx, dragRef.current.originY + dy, zoom));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      dragRef.current = null;
    }
  };

  const handleConfirmCrop = async () => {
    const img = imgRef.current;
    if (!img || !naturalSize || saving) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = OUTPUT_SIZE;
      canvas.height = OUTPUT_SIZE;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas is unavailable on this device.');

      const ratio = OUTPUT_SIZE / CROP_VIEW_SIZE;
      const drawW = naturalSize.w * totalScale * ratio;
      const drawH = naturalSize.h * totalScale * ratio;
      const drawX = (OUTPUT_SIZE - drawW) / 2 + offset.x * ratio;
      const drawY = (OUTPUT_SIZE - drawH) / 2 + offset.y * ratio;

      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
      ctx.drawImage(img, drawX, drawY, drawW, drawH);

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (result) => {
            if (result) resolve(result);
            else reject(new Error('Could not export cropped photo.'));
          },
          'image/jpeg',
          0.9
        );
      });

      await onConfirm(blob);
    } catch (err) {
      setErrorMsg(err instanceof Error && err.message ? err.message : 'Could not save cropped photo.');
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Crop profile photo"
      onClick={() => !saving && onCancel()}
      className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-3xl bg-[var(--vibe-surface)] border border-[var(--vibe-border)] p-5 shadow-2xl space-y-4 text-[var(--vibe-text)]"
      >
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold font-display">Adjust Profile Photo</h3>
            <p className="text-xs text-[var(--vibe-text-muted)]">
              Drag to reposition and zoom to frame your face.
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={saving}
            className="w-9 h-9 rounded-xl hover:bg-[var(--vibe-surface-elevated)] flex items-center justify-center cursor-pointer disabled:opacity-40"
            aria-label="Cancel"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Circular Crop Viewport */}
        <div className="flex flex-col items-center">
          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onWheel={(e) => {
              e.preventDefault();
              handleZoomChange(zoom + (e.deltaY < 0 ? 0.12 : -0.12));
            }}
            className="relative overflow-hidden rounded-2xl bg-slate-950 border border-[var(--vibe-border)] flex items-center justify-center cursor-grab active:cursor-grabbing select-none"
            style={{
              width: `${CROP_VIEW_SIZE}px`,
              height: `${CROP_VIEW_SIZE}px`,
              touchAction: 'none',
            }}
          >
            {imageUrl && (
              <img
                ref={imgRef}
                src={imageUrl}
                alt="Profile crop preview"
                draggable={false}
                onLoad={(e) => {
                  const el = e.currentTarget;
                  if (el.naturalWidth > 0 && el.naturalHeight > 0) {
                    setNaturalSize({ w: el.naturalWidth, h: el.naturalHeight });
                    setZoom(1);
                    setOffset({ x: 0, y: 0 });
                  } else {
                    setErrorMsg('Could not decode this image file.');
                  }
                }}
                onError={() => setErrorMsg('This image could not be loaded.')}
                className="max-w-none pointer-events-none select-none"
                style={{
                  width: naturalSize ? `${naturalSize.w * totalScale}px` : 'auto',
                  height: naturalSize ? `${naturalSize.h * totalScale}px` : 'auto',
                  transform: `translate3d(${offset.x}px, ${offset.y}px, 0)`,
                }}
              />
            )}

            {/* Circular cutout shadow mask */}
            <div
              className="pointer-events-none absolute inset-0 rounded-full ring-2 ring-white/85"
              style={{ boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.56)' }}
            />

            {!naturalSize && !errorMsg && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/50">
                <Loader2 className="w-6 h-6 text-white animate-spin" />
              </div>
            )}
          </div>

          <div className="mt-2 flex items-center gap-1.5 text-[11px] text-[var(--vibe-text-muted)]">
            <Move className="w-3.5 h-3.5" />
            <span>Drag inside circle to reposition</span>
          </div>
        </div>

        {/* Zoom Controls */}
        <div className="flex items-center gap-2.5 px-1">
          <button
            type="button"
            onClick={() => handleZoomChange(zoom - 0.2)}
            disabled={!naturalSize || zoom <= 1 || saving}
            className="w-8 h-8 rounded-lg bg-[var(--vibe-app-bg)] border border-[var(--vibe-border)] flex items-center justify-center disabled:opacity-40 cursor-pointer"
            aria-label="Zoom out"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <input
            type="range"
            min={1}
            max={3}
            step={0.02}
            value={zoom}
            disabled={!naturalSize || saving}
            onChange={(e) => handleZoomChange(Number.parseFloat(e.target.value))}
            aria-label="Zoom level"
            className="flex-1 accent-[var(--vibe-accent)] cursor-pointer"
          />
          <button
            type="button"
            onClick={() => handleZoomChange(zoom + 0.2)}
            disabled={!naturalSize || zoom >= 3 || saving}
            className="w-8 h-8 rounded-lg bg-[var(--vibe-app-bg)] border border-[var(--vibe-border)] flex items-center justify-center disabled:opacity-40 cursor-pointer"
            aria-label="Zoom in"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setZoom(1);
              setOffset({ x: 0, y: 0 });
            }}
            disabled={!naturalSize || (zoom === 1 && offset.x === 0 && offset.y === 0) || saving}
            className="w-8 h-8 rounded-lg bg-[var(--vibe-app-bg)] border border-[var(--vibe-border)] flex items-center justify-center disabled:opacity-40 cursor-pointer"
            title="Reset position"
            aria-label="Reset crop"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>

        {errorMsg && <p className="text-xs text-rose-500 font-medium text-center">{errorMsg}</p>}

        {/* Actions */}
        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onCancel}
            disabled={saving}
            className="h-10 px-4 rounded-xl border border-[var(--vibe-border)] bg-[var(--vibe-app-bg)] text-xs font-semibold cursor-pointer disabled:opacity-40"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void handleConfirmCrop()}
            disabled={!naturalSize || !!errorMsg || saving}
            className="h-10 px-4 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
            style={{ backgroundColor: 'var(--vibe-accent)', color: 'var(--vibe-accent-text)' }}
          >
            {saving ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Saving...</span>
              </>
            ) : (
              <>
                <Check className="w-3.5 h-3.5" />
                <span>Use Photo</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
