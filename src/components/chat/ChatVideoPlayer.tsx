import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  Film,
  Loader2,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { formatDuration } from '../../lib/dateUtils';

interface ChatVideoPlayerProps {
  src: string;
  fileName?: string;
}

type FullscreenDoc = Document & {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
};

type FullscreenEl = HTMLDivElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
};

export const ChatVideoPlayer: React.FC<ChatVideoPlayerProps> = ({ src, fileName }) => {
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const fullVideoRef = useRef<HTMLVideoElement | null>(null);
  const fullStageRef = useRef<HTMLDivElement | null>(null);
  const hideControlsTimerRef = useRef<number | null>(null);
  const lastClosedAtRef = useRef<number>(0);
  const wasOpenRef = useRef<boolean>(false);
  const nativeFullscreenActiveRef = useRef<boolean>(false);
  const exitingNativeOnlyRef = useRef<boolean>(false);

  const [previewReady, setPreviewReady] = useState(false);
  const [previewError, setPreviewError] = useState(false);
  const [aspectRatio, setAspectRatio] = useState<number>(16 / 9);
  const [duration, setDuration] = useState(0);

  // Fullscreen modal player state
  const [fullscreenOpen, setFullscreenOpen] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [playError, setPlayError] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [fullDuration, setFullDuration] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [isNativeFullscreen, setIsNativeFullscreen] = useState(false);

  const scheduleControlsHide = useCallback(() => {
    if (hideControlsTimerRef.current) {
      window.clearTimeout(hideControlsTimerRef.current);
    }
    setControlsVisible(true);
    hideControlsTimerRef.current = window.setTimeout(() => {
      setControlsVisible(false);
    }, 3000);
  }, []);

  useEffect(() => {
    return () => {
      if (hideControlsTimerRef.current) {
        window.clearTimeout(hideControlsTimerRef.current);
      }
    };
  }, []);

  const exitDocumentFullscreen = useCallback(() => {
    const doc = document as FullscreenDoc;
    try {
      if (doc.fullscreenElement && typeof doc.exitFullscreen === 'function') {
        void doc.exitFullscreen().catch(() => {});
      } else if (doc.webkitFullscreenElement && typeof doc.webkitExitFullscreen === 'function') {
        void Promise.resolve(doc.webkitExitFullscreen()).catch(() => {});
      }
    } catch {
      // ignore
    }
  }, []);

  const closeFullscreen = useCallback(
    (e?: React.SyntheticEvent | Event) => {
      if (e) {
        if ('preventDefault' in e && typeof e.preventDefault === 'function') e.preventDefault();
        if ('stopPropagation' in e && typeof e.stopPropagation === 'function') e.stopPropagation();
      }

      lastClosedAtRef.current = Date.now();
      nativeFullscreenActiveRef.current = false;
      exitingNativeOnlyRef.current = false;

      if (hideControlsTimerRef.current) {
        window.clearTimeout(hideControlsTimerRef.current);
        hideControlsTimerRef.current = null;
      }

      const v = fullVideoRef.current;
      if (v) {
        try {
          v.pause();
        } catch {
          // ignore
        }
      }

      exitDocumentFullscreen();
      setIsPlaying(false);
      setIsBuffering(false);
      setIsNativeFullscreen(false);
      setControlsVisible(true);
      setFullscreenOpen(false);
    },
    [exitDocumentFullscreen]
  );

  useEffect(() => {
    if (!fullscreenOpen) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeFullscreen();
      } else if (e.key === ' ') {
        e.preventDefault();
        const v = fullVideoRef.current;
        if (!v) return;
        if (v.paused) {
          void v.play().catch(() => {});
        } else {
          v.pause();
        }
        scheduleControlsHide();
      }
    };

    const onBack = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
      closeFullscreen();
    };

    const onFullscreenChange = () => {
      const doc = document as FullscreenDoc;
      const fsActive = Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
      setIsNativeFullscreen(fsActive);

      if (fsActive) {
        nativeFullscreenActiveRef.current = true;
      } else if (nativeFullscreenActiveRef.current) {
        nativeFullscreenActiveRef.current = false;
        if (exitingNativeOnlyRef.current) {
          exitingNativeOnlyRef.current = false;
          scheduleControlsHide();
        } else {
          // Exiting browser/OS native fullscreen via Esc or back gesture closes the player cleanly
          closeFullscreen();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('vibe-chat-back', onBack, true);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    document.addEventListener('webkitfullscreenchange', onFullscreenChange);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('vibe-chat-back', onBack, true);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', onFullscreenChange);
    };
  }, [fullscreenOpen, closeFullscreen, scheduleControlsHide]);

  const openAndPlay = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (previewError || fullscreenOpen) return;
    // Prevent synthetic touch-through / double-tap from immediately reopening right after closing
    if (Date.now() - lastClosedAtRef.current < 450) return;

    setPlayError(null);
    setCurrentTime(0);
    setIsBuffering(true);
    setControlsVisible(true);
    setFullscreenOpen(true);
    scheduleControlsHide();
  };

  // Auto-start playback strictly on open transition (false -> true)
  useEffect(() => {
    const justOpened = fullscreenOpen && !wasOpenRef.current;
    wasOpenRef.current = fullscreenOpen;
    if (!justOpened) return;

    const v = fullVideoRef.current;
    if (!v) return;
    v.muted = isMuted;
    v.volume = volume;
    const playPromise = v.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        setIsBuffering(false);
        setIsPlaying(false);
        setControlsVisible(true);
      });
    }
  }, [fullscreenOpen, isMuted, volume]);

  const togglePlayPause = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    const v = fullVideoRef.current;
    if (!v) return;
    scheduleControlsHide();
    if (v.paused) {
      setIsBuffering(true);
      void v.play().catch(() => {
        setIsBuffering(false);
        setPlayError('Unable to start playback on this device.');
      });
    } else {
      v.pause();
    }
  };

  const toggleMute = (e: React.MouseEvent) => {
    e.stopPropagation();
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    if (fullVideoRef.current) {
      fullVideoRef.current.muted = nextMuted;
    }
    scheduleControlsHide();
  };

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    e.stopPropagation();
    const next = Number.parseFloat(e.target.value);
    setVolume(next);
    const muted = next <= 0.01;
    setIsMuted(muted);
    if (fullVideoRef.current) {
      fullVideoRef.current.volume = next;
      fullVideoRef.current.muted = muted;
    }
    scheduleControlsHide();
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    e.stopPropagation();
    const nextTime = Number.parseFloat(e.target.value);
    setCurrentTime(nextTime);
    if (fullVideoRef.current && Number.isFinite(nextTime)) {
      fullVideoRef.current.currentTime = nextTime;
    }
    scheduleControlsHide();
  };

  const toggleNativeFullscreen = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const el = fullStageRef.current as FullscreenEl | null;
    const doc = document as FullscreenDoc;
    if (!el) return;
    try {
      if (doc.fullscreenElement || doc.webkitFullscreenElement) {
        exitingNativeOnlyRef.current = true;
        exitDocumentFullscreen();
      } else if (typeof el.requestFullscreen === 'function') {
        nativeFullscreenActiveRef.current = true;
        await el.requestFullscreen();
      } else if (typeof el.webkitRequestFullscreen === 'function') {
        nativeFullscreenActiveRef.current = true;
        await Promise.resolve(el.webkitRequestFullscreen());
      }
    } catch {
      nativeFullscreenActiveRef.current = false;
      exitingNativeOnlyRef.current = false;
    }
    scheduleControlsHide();
  };

  const progressPct =
    fullDuration > 0 ? Math.min(100, Math.max(0, (currentTime / fullDuration) * 100)) : 0;

  const modalNode =
    fullscreenOpen && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={fullStageRef}
            role="dialog"
            aria-modal="true"
            aria-label="Video player"
            onClick={(e) => {
              e.stopPropagation();
              if (controlsVisible) {
                setControlsVisible(false);
              } else {
                scheduleControlsHide();
              }
            }}
            onTouchStart={(e) => e.stopPropagation()}
            onTouchEnd={(e) => e.stopPropagation()}
            onMouseMove={() => scheduleControlsHide()}
            className="fixed inset-0 z-[75] bg-black text-white flex flex-col select-none"
          >
            {/* Top Bar — Close button stays clickable at all times */}
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative z-20 pt-safe px-3 sm:px-5 py-3 flex items-center justify-between gap-3 bg-gradient-to-b from-black/85 via-black/40 to-transparent pointer-events-none"
            >
              <div
                className={`min-w-0 flex items-center gap-2.5 transition-opacity duration-200 ${
                  controlsVisible || !isPlaying || playError ? 'opacity-100' : 'opacity-0'
                }`}
              >
                <Film className="w-4 h-4 text-white/75 shrink-0" />
                <p className="text-xs sm:text-sm font-semibold text-white/95 truncate max-w-[200px] sm:max-w-md">
                  {fileName || 'Video'}
                </p>
              </div>
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={closeFullscreen}
                className="pointer-events-auto w-10 h-10 rounded-full bg-black/55 hover:bg-white/25 border border-white/15 backdrop-blur-md flex items-center justify-center transition cursor-pointer shrink-0"
                aria-label="Close video player"
                title="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Center Video Stage */}
            <div className="relative flex-1 min-h-0 flex items-center justify-center overflow-hidden px-1 sm:px-4">
              {playError ? (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="flex flex-col items-center text-center p-6 rounded-3xl bg-white/10 border border-white/15 max-w-xs gap-3"
                >
                  <AlertCircle className="w-10 h-10 text-rose-400" />
                  <div>
                    <p className="text-sm font-bold">Playback error</p>
                    <p className="text-xs text-white/70 mt-1">{playError}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setPlayError(null);
                        setIsBuffering(true);
                        fullVideoRef.current?.load();
                        void fullVideoRef.current?.play().catch(() => {});
                      }}
                      className="px-4 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Retry
                    </button>
                    <button
                      type="button"
                      onClick={closeFullscreen}
                      className="px-4 py-2 rounded-xl bg-white text-black text-xs font-semibold cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                </div>
              ) : (
                <video
                  ref={fullVideoRef}
                  src={src}
                  playsInline
                  disablePictureInPicture
                  disableRemotePlayback
                  preload="auto"
                  onClick={(e) => {
                    e.stopPropagation();
                    togglePlayPause(e);
                  }}
                  onLoadedMetadata={(e) => {
                    const v = e.currentTarget;
                    if (Number.isFinite(v.duration) && v.duration > 0) {
                      setFullDuration(v.duration);
                    }
                  }}
                  onCanPlay={() => setIsBuffering(false)}
                  onWaiting={() => setIsBuffering(true)}
                  onPlaying={() => {
                    setIsBuffering(false);
                    setIsPlaying(true);
                    scheduleControlsHide();
                  }}
                  onPlay={() => setIsPlaying(true)}
                  onPause={() => {
                    setIsPlaying(false);
                    setControlsVisible(true);
                  }}
                  onEnded={() => {
                    setIsPlaying(false);
                    setControlsVisible(true);
                  }}
                  onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                  onError={() => {
                    setIsBuffering(false);
                    setIsPlaying(false);
                    setPlayError('This video format is unsupported or the media failed to load.');
                  }}
                  className="max-w-full max-h-full w-auto h-auto object-contain rounded-lg"
                />
              )}

              {isBuffering && !playError && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <div className="w-14 h-14 rounded-full bg-black/60 backdrop-blur-md flex items-center justify-center">
                    <Loader2 className="w-7 h-7 text-white animate-spin" />
                  </div>
                </div>
              )}

              {!isPlaying && !isBuffering && !playError && (
                <button
                  type="button"
                  onClick={togglePlayPause}
                  className="absolute w-16 h-16 rounded-full bg-black/65 hover:bg-black/80 border border-white/25 backdrop-blur-md flex items-center justify-center transition active:scale-95 cursor-pointer"
                  aria-label="Play video"
                >
                  <Play className="w-7 h-7 text-white fill-current ml-0.5" />
                </button>
              )}
            </div>

            {/* Dark VIBE Custom Control Dock */}
            {!playError && (
              <div
                onClick={(e) => e.stopPropagation()}
                className={`relative z-20 pb-safe px-3 sm:px-6 pt-6 pb-4 bg-gradient-to-t from-black/90 via-black/65 to-transparent transition-opacity duration-200 ${
                  controlsVisible || !isPlaying ? 'opacity-100' : 'opacity-0 pointer-events-none'
                }`}
              >
                <div className="max-w-3xl mx-auto space-y-2.5 bg-zinc-900/80 border border-white/10 backdrop-blur-md rounded-2xl px-3.5 py-2.5">
                  {/* Interactive Scrubber */}
                  <div className="flex items-center gap-2.5">
                    <span className="text-[11px] font-semibold text-white/85 tabular-nums w-10 text-right shrink-0">
                      {formatDuration(currentTime)}
                    </span>
                    <div className="relative flex-1 flex items-center h-5">
                      <div className="w-full h-1.5 rounded-full bg-white/20 overflow-hidden pointer-events-none">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${progressPct}%`,
                            backgroundColor: 'var(--vibe-accent, #3b82f6)',
                          }}
                        />
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={fullDuration || 1}
                        step={0.05}
                        value={Math.min(currentTime, fullDuration || 1)}
                        onChange={handleSeek}
                        aria-label="Seek video"
                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                      />
                    </div>
                    <span className="text-[11px] font-semibold text-white/70 tabular-nums w-10 shrink-0">
                      {formatDuration(fullDuration || duration)}
                    </span>
                  </div>

                  {/* Transport & Volume Controls */}
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={togglePlayPause}
                        className="w-10 h-10 rounded-xl bg-white/12 hover:bg-white/20 flex items-center justify-center transition cursor-pointer"
                        aria-label={isPlaying ? 'Pause' : 'Play'}
                      >
                        {isPlaying ? (
                          <Pause className="w-4 h-4 fill-current" />
                        ) : (
                          <Play className="w-4 h-4 fill-current ml-0.5" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={toggleMute}
                        className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center transition cursor-pointer"
                        aria-label={isMuted ? 'Unmute' : 'Mute'}
                      >
                        {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                      </button>

                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={isMuted ? 0 : volume}
                        onChange={handleVolumeChange}
                        aria-label="Volume"
                        className="hidden sm:block w-20 accent-blue-500 cursor-pointer"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={toggleNativeFullscreen}
                      className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center transition cursor-pointer"
                      aria-label={isNativeFullscreen ? 'Exit system fullscreen' : 'Expand fullscreen'}
                      title={isNativeFullscreen ? 'Exit system fullscreen' : 'Fullscreen'}
                    >
                      {isNativeFullscreen ? (
                        <Minimize2 className="w-4 h-4" />
                      ) : (
                        <Maximize2 className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>,
          document.body
        )
      : null;

  return (
    <>
      {/* Compact Dark VIBE Inline Video Card */}
      <div
        onClick={openAndPlay}
        className="relative mb-1.5 w-64 sm:w-72 max-w-full rounded-xl overflow-hidden bg-slate-950 border border-white/10 shadow-sm cursor-pointer group"
        style={{
          aspectRatio: `${Math.min(2.2, Math.max(0.55, aspectRatio))}`,
          maxHeight: '288px',
        }}
      >
        {!previewError ? (
          <video
            ref={previewVideoRef}
            src={src}
            preload="metadata"
            muted
            playsInline
            controls={false}
            disablePictureInPicture
            disableRemotePlayback
            onLoadedMetadata={(e) => {
              const v = e.currentTarget;
              if (v.videoWidth > 0 && v.videoHeight > 0) {
                setAspectRatio(v.videoWidth / v.videoHeight);
              }
              if (Number.isFinite(v.duration) && v.duration > 0) {
                setDuration(v.duration);
              }
              setPreviewReady(true);
            }}
            onLoadedData={() => setPreviewReady(true)}
            onError={() => {
              setPreviewReady(true);
              setPreviewError(true);
            }}
            className="w-full h-full object-contain bg-black pointer-events-none"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 p-4 text-center bg-slate-950 text-slate-300">
            <Film className="w-7 h-7 text-slate-500" />
            <p className="text-xs font-semibold">Video unavailable</p>
            <p className="text-[11px] text-slate-400">
              Format not supported or failed to load
            </p>
          </div>
        )}

        {/* Loading indicator prior to preview frame */}
        {!previewReady && !previewError && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-950/75">
            <Loader2 className="w-6 h-6 text-white/80 animate-spin" />
          </div>
        )}

        {/* Sleek Dark Play Overlay & Duration Pill */}
        {!previewError && (
          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-black/20 flex items-center justify-center">
            <div
              className="w-12 h-12 rounded-full flex items-center justify-center shadow-lg transition-transform group-hover:scale-105 group-active:scale-95 bg-black/65 border border-white/25 backdrop-blur-md text-white"
              aria-label="Play video in fullscreen"
            >
              <Play className="w-5 h-5 fill-current ml-0.5" />
            </div>

            {duration > 0 && (
              <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded-md bg-black/75 text-[11px] font-semibold text-white tabular-nums backdrop-blur-xs">
                {formatDuration(duration)}
              </span>
            )}
            <span className="absolute bottom-2 right-2 w-7 h-7 rounded-md bg-black/65 text-white/90 flex items-center justify-center backdrop-blur-xs">
              <Maximize2 className="w-3.5 h-3.5" />
            </span>
          </div>
        )}
      </div>

      {modalNode}
    </>
  );
};
