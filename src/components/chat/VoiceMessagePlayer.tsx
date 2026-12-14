import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Pause, Play } from 'lucide-react';
import { formatDuration } from '../../lib/dateUtils';

interface VoiceMessagePlayerProps {
  src: string;
  durationSec?: number;
  messageId: string;
  isMine: boolean;
}

const SPEED_OPTIONS = [1, 1.5, 2] as const;
const BAR_COUNT = 24;

function buildWaveformBars(seedStr: string): number[] {
  let hash = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    hash ^= seedStr.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const bars: number[] = [];
  for (let i = 0; i < BAR_COUNT; i++) {
    hash ^= (i + 1) * 2654435761;
    hash = Math.imul(hash, 1597334677);
    const norm = ((hash >>> 0) % 100) / 100;
    // Organic arch + voice cadence
    const envelope = Math.sin((i / (BAR_COUNT - 1)) * Math.PI) * 0.45 + 0.55;
    const heightPct = Math.round(Math.max(22, Math.min(100, (norm * 0.7 + 0.3) * envelope * 100)));
    bars.push(heightPct);
  }
  return bars;
}

export const VoiceMessagePlayer: React.FC<VoiceMessagePlayerProps> = ({
  src,
  durationSec = 0,
  messageId,
  isMine,
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);

  const [playing, setPlaying] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [totalDuration, setTotalDuration] = useState(durationSec > 0 ? durationSec : 0);
  const [speedIdx, setSpeedIdx] = useState(0);
  const [audioError, setAudioError] = useState(false);

  const bars = useMemo(() => buildWaveformBars(messageId || src), [messageId, src]);
  const playbackRate = SPEED_OPTIONS[speedIdx];

  // Pause this player if another voice message starts playing
  useEffect(() => {
    const onOtherVoicePlay = (e: Event) => {
      const detail = (e as CustomEvent<string>).detail;
      if (detail && detail !== messageId && audioRef.current && !audioRef.current.paused) {
        audioRef.current.pause();
        setPlaying(false);
      }
    };
    window.addEventListener('vibe-voice-play', onOtherVoicePlay);
    return () => {
      window.removeEventListener('vibe-voice-play', onOtherVoicePlay);
      if (audioRef.current) {
        audioRef.current.pause();
      }
    };
  }, [messageId]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  const togglePlay = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const audio = audioRef.current;
    if (!audio) return;
    setAudioError(false);

    if (playing) {
      audio.pause();
      setPlaying(false);
      return;
    }

    try {
      setBuffering(true);
      window.dispatchEvent(new CustomEvent('vibe-voice-play', { detail: messageId }));
      audio.playbackRate = playbackRate;
      await audio.play();
      setPlaying(true);
    } catch {
      setAudioError(true);
      setPlaying(false);
    } finally {
      setBuffering(false);
    }
  };

  const handleScrub = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const audio = audioRef.current;
    const track = trackRef.current;
    if (!audio || !track) return;
    const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : totalDuration;
    if (dur <= 0) return;
    const rect = track.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const nextTime = ratio * dur;
    audio.currentTime = nextTime;
    setCurrentTime(nextTime);
  };

  const cycleSpeed = (e: React.MouseEvent) => {
    e.stopPropagation();
    setSpeedIdx((prev) => (prev + 1) % SPEED_OPTIONS.length);
  };

  const effectiveDuration = totalDuration > 0 ? totalDuration : durationSec;
  const progress =
    effectiveDuration > 0 ? Math.max(0, Math.min(1, currentTime / effectiveDuration)) : 0;

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="flex items-center gap-2.5 min-w-[228px] max-w-[270px] rounded-xl px-2.5 py-2 mb-1 select-none"
      style={{ backgroundColor: 'var(--vibe-voice-bg)' }}
      role="group"
      aria-label="Voice message player"
    >
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) {
            setTotalDuration(d);
          }
        }}
        onTimeUpdate={(e) => {
          setCurrentTime(e.currentTarget.currentTime);
        }}
        onEnded={() => {
          setPlaying(false);
          setCurrentTime(0);
        }}
        onPause={() => setPlaying(false)}
        onPlaying={() => {
          setPlaying(true);
          setBuffering(false);
        }}
        onWaiting={() => setBuffering(true)}
        onError={() => {
          setAudioError(true);
          setPlaying(false);
          setBuffering(false);
        }}
      />

      {/* Play / Pause Button */}
      <button
        type="button"
        onClick={(e) => void togglePlay(e)}
        className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition active:scale-95 cursor-pointer"
        style={{
          backgroundColor: isMine ? 'rgba(255,255,255,0.22)' : 'var(--vibe-accent-soft)',
          color: isMine ? 'currentColor' : 'var(--vibe-voice-wave)',
        }}
        aria-label={playing ? 'Pause voice message' : 'Play voice message'}
      >
        {buffering ? (
          <Loader2 className="w-4 h-4 animate-spin" />
        ) : playing ? (
          <Pause className="w-4 h-4 fill-current" />
        ) : (
          <Play className="w-4 h-4 fill-current ml-0.5" />
        )}
      </button>

      {/* Waveform + Timestamps */}
      <div className="flex-1 min-w-0 flex flex-col gap-1">
        <div
          ref={trackRef}
          onClick={handleScrub}
          role="slider"
          aria-label="Seek voice message"
          aria-valuemin={0}
          aria-valuemax={Math.round(effectiveDuration)}
          aria-valuenow={Math.round(currentTime)}
          tabIndex={0}
          className="h-7 flex items-center gap-[2.5px] cursor-pointer"
        >
          {bars.map((heightPct, idx) => {
            const barPos = (idx + 0.5) / bars.length;
            const filled = barPos <= progress;
            return (
              <span
                key={idx}
                className="flex-1 rounded-full transition-opacity duration-150"
                style={{
                  height: `${heightPct}%`,
                  backgroundColor: isMine ? 'currentColor' : 'var(--vibe-voice-wave)',
                  opacity: filled ? 0.96 : 0.3,
                }}
              />
            );
          })}
        </div>

        <div className="flex items-center justify-between vibe-voice-label tabular-nums opacity-85 leading-none">
          <span>
            {audioError
              ? 'Playback error'
              : playing || currentTime > 0
                ? formatDuration(currentTime)
                : formatDuration(effectiveDuration)}
          </span>
          {!audioError && (playing || currentTime > 0) && effectiveDuration > 0 && (
            <span>{formatDuration(effectiveDuration)}</span>
          )}
        </div>
      </div>

      {/* Speed Toggle */}
      <button
        type="button"
        onClick={cycleSpeed}
        className="px-2 py-1 rounded-lg vibe-voice-label font-bold tabular-nums shrink-0 transition active:scale-95 cursor-pointer"
        style={{
          backgroundColor: isMine ? 'rgba(255,255,255,0.18)' : 'var(--vibe-surface-elevated)',
          color: 'currentColor',
        }}
        title="Playback speed"
        aria-label={`Playback speed ${playbackRate}x`}
      >
        {playbackRate}x
      </button>
    </div>
  );
};
