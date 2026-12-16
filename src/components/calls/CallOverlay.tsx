import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  RefreshCw,
  Settings,
  SwitchCamera,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  Wifi,
} from 'lucide-react';
import { useVibe } from '../../context/VibeContext';
import { formatCallDuration, mapCallMediaError } from '../../lib/callUtils';
import { playNotificationChime, triggerHaptic } from '../../lib/media';
import {
  ensureAndroidCallMediaPermissions,
  isNativeAndroidApp,
  openAndroidAppSettings,
  setAndroidCallAudioRoute,
  setAndroidCallKeepScreenOn,
} from '../../lib/nativeAuth';
import { dismissIncomingCallAlert } from '../../lib/notifications';
import { getUserProfile } from '../../lib/vibeService';
import {
  answerIncomingCall,
  endCallKeepalive,
  endCallSession,
  getCurrentIdToken,
  startOutgoingCall,
  WebRTCController,
} from '../../lib/webrtc';
import { CallSession } from '../../types/vibe';
import { Avatar } from '../common/Avatar';

interface ActiveCallConfig {
  mode: 'outgoing' | 'incoming';
  callId: string;
  conversationId: string;
  kind: 'voice' | 'video';
  peerName: string;
  peerPhotoURL?: string;
  myUid: string;
  myName: string;
  myPhotoURL: string;
  targetUid: string;
  incomingOffer?: { type: RTCSdpType; sdp: string };
}

type CallUiStage =
  | 'initializing'
  | 'ringing'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'declined'
  | 'missed'
  | 'ended'
  | 'error';

const RING_TIMEOUT_MS = 45_000;
const RECONNECT_FAIL_GRACE_MS = 10_000;

function useLivePeerPhoto(uid: string | undefined, initialPhotoURL?: string): {
  photoURL: string;
  loading: boolean;
} {
  const { profilesCache } = useVibe();
  const cachedPhoto = uid ? profilesCache[uid]?.photoURL : undefined;
  const [fetchedPhoto, setFetchedPhoto] = useState<string>('');
  const [loading, setLoading] = useState(false);

  const directPhoto = initialPhotoURL || cachedPhoto || fetchedPhoto;

  useEffect(() => {
    if (!uid || initialPhotoURL || cachedPhoto) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    void getUserProfile(uid)
      .then((profile) => {
        if (!cancelled && profile?.photoURL) {
          setFetchedPhoto(profile.photoURL);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [uid, initialPhotoURL, cachedPhoto]);

  return { photoURL: directPhoto, loading };
}

export const IncomingCallBanner: React.FC<{
  call: CallSession;
  onAccept: () => void;
  onDecline: () => void;
}> = ({ call, onAccept, onDecline }) => {
  const { settings } = useVibe();
  const { photoURL, loading } = useLivePeerPhoto(call.callerId, call.callerPhotoURL);

  useEffect(() => {
    const ring = () => {
      if (settings?.soundEnabled !== false) {
        playNotificationChime('call');
      }
      if (settings?.vibrationEnabled !== false) {
        triggerHaptic([140, 90, 140]);
      }
    };
    const interval = window.setInterval(ring, 3200);
    return () => {
      window.clearInterval(interval);
    };
  }, [call.id, settings?.soundEnabled, settings?.vibrationEnabled]);

  const handleAccept = () => {
    dismissIncomingCallAlert(call.id);
    onAccept();
  };

  const handleDecline = () => {
    dismissIncomingCallAlert(call.id);
    onDecline();
  };

  return (
    <div className="fixed top-4 right-4 left-4 sm:left-auto sm:w-[410px] z-50 rounded-3xl bg-[#0b0f19]/95 backdrop-blur-xl text-white p-4 shadow-[0_20px_60px_rgba(0,0,0,0.65)] border border-white/15 flex items-center justify-between gap-3 pt-safe">
      <div className="flex items-center gap-3.5 min-w-0">
        <div className="relative shrink-0">
          <span
            className="pointer-events-none absolute -inset-1 rounded-full animate-ping opacity-35"
            style={{ background: 'linear-gradient(135deg, #3b82f6, #ef4444)' }}
          />
          <div className={loading ? 'animate-pulse' : ''}>
            <Avatar src={photoURL} name={call.callerName} size="lg" />
          </div>
        </div>
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-sky-400">
            Incoming {call.kind === 'video' ? 'Video' : 'Voice'} Call
          </p>
          <p className="text-base font-bold truncate mt-0.5">{call.callerName}</p>
          <p className="text-xs text-slate-300 truncate">VIBE Peer-to-Peer</p>
        </div>
      </div>
      <div className="flex items-center gap-2.5 shrink-0">
        <button
          type="button"
          onClick={handleDecline}
          className="w-12 h-12 rounded-full bg-rose-600 hover:bg-rose-700 active:scale-95 transition flex items-center justify-center cursor-pointer shadow-lg"
          aria-label="Decline call"
        >
          <PhoneOff className="w-5 h-5" />
        </button>
        <button
          type="button"
          onClick={handleAccept}
          className="w-12 h-12 rounded-full bg-emerald-500 hover:bg-emerald-600 active:scale-95 transition flex items-center justify-center cursor-pointer shadow-lg"
          aria-label="Accept call"
        >
          {call.kind === 'video' ? <Video className="w-5 h-5" /> : <Phone className="w-5 h-5" />}
        </button>
      </div>
    </div>
  );
};

export const ActiveCallModal: React.FC<{
  config: ActiveCallConfig;
  onEnded: () => void;
}> = ({ config, onEnded }) => {
  const [stage, setStage] = useState<CallUiStage>(
    config.mode === 'outgoing' ? 'initializing' : 'connecting'
  );
  const [hasRemoteVideo, setHasRemoteVideo] = useState(false);
  const [muted, setMuted] = useState(false);
  const [camOff, setCamOff] = useState(config.kind === 'voice');
  const [speakerOn, setSpeakerOn] = useState(config.kind === 'video');
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [switchingCam, setSwitchingCam] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isPermissionError, setIsPermissionError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const { photoURL: resolvedPeerPhoto, loading: peerPhotoLoading } = useLivePeerPhoto(
    config.targetUid,
    config.peerPhotoURL
  );

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const controllerRef = useRef<WebRTCController | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const ringTimeoutRef = useRef<number | null>(null);
  const reconnectFailTimerRef = useRef<number | null>(null);
  const iceRestartTimerRef = useRef<number | null>(null);
  const stageRef = useRef<CallUiStage>(stage);
  const speakerRef = useRef<boolean>(speakerOn);
  const cachedTokenRef = useRef<string | null>(null);
  const closedRef = useRef(false);

  stageRef.current = stage;
  speakerRef.current = speakerOn;

  const scheduleClose = useCallback(
    (delayMs: number) => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
      }
      closeTimerRef.current = window.setTimeout(() => {
        if (!closedRef.current) {
          closedRef.current = true;
          onEnded();
        }
      }, delayMs);
    },
    [onEnded]
  );

  const attachRemoteMedia = useCallback((stream: MediaStream) => {
    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = stream;
      void remoteVideoRef.current.play().catch(() => {});
    }
    if (remoteAudioRef.current) {
      remoteAudioRef.current.srcObject = stream;
      remoteAudioRef.current.muted = false;
      void remoteAudioRef.current.play().catch(() => {});
    }
  }, []);

  // Keep auth token cached for unload keepalive cleanup
  useEffect(() => {
    void getCurrentIdToken().then((tok) => {
      cachedTokenRef.current = tok;
    });
  }, []);

  // Call duration timer runs whenever peer connection is connected
  useEffect(() => {
    if (stage !== 'connected') return;
    const timer = window.setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [stage]);

  // Sync Android AudioManager route + KeepScreenOn while call modal is open
  useEffect(() => {
    setAndroidCallKeepScreenOn(true);
    setAndroidCallAudioRoute(speakerOn, true);
    return () => {
      setAndroidCallAudioRoute(false, false);
      setAndroidCallKeepScreenOn(false);
    };
  }, [speakerOn]);

  // Ensure window/app close doesn't leave peer stuck in calling/ringing state
  useEffect(() => {
    const onPageHide = () => {
      if (closedRef.current) return;
      const st = stageRef.current;
      if (st === 'ended' || st === 'declined' || st === 'missed') return;
      const finalStatus =
        config.mode === 'outgoing' && (st === 'initializing' || st === 'ringing')
          ? 'missed'
          : 'ended';
      endCallKeepalive(config.callId, finalStatus, cachedTokenRef.current);
    };
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('beforeunload', onPageHide);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('beforeunload', onPageHide);
    };
  }, [config.callId, config.mode]);

  useEffect(() => {
    dismissIncomingCallAlert(config.callId);
    let cancelled = false;

    const clearTimers = () => {
      if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
      if (ringTimeoutRef.current !== null) window.clearTimeout(ringTimeoutRef.current);
      if (reconnectFailTimerRef.current !== null) window.clearTimeout(reconnectFailTimerRef.current);
      if (iceRestartTimerRef.current !== null) window.clearTimeout(iceRestartTimerRef.current);
      closeTimerRef.current = null;
      ringTimeoutRef.current = null;
      reconnectFailTimerRef.current = null;
      iceRestartTimerRef.current = null;
    };

    const handleConnectionState = (
      connState: RTCPeerConnectionState,
      iceState: RTCIceConnectionState
    ) => {
      if (cancelled) return;
      if (connState === 'connected' || iceState === 'connected' || iceState === 'completed') {
        if (reconnectFailTimerRef.current !== null) {
          window.clearTimeout(reconnectFailTimerRef.current);
          reconnectFailTimerRef.current = null;
        }
        if (iceRestartTimerRef.current !== null) {
          window.clearTimeout(iceRestartTimerRef.current);
          iceRestartTimerRef.current = null;
        }
        if (ringTimeoutRef.current !== null) {
          window.clearTimeout(ringTimeoutRef.current);
          ringTimeoutRef.current = null;
        }
        setErrorMsg(null);
        setStage('connected');
        return;
      }

      if (connState === 'connecting' || iceState === 'checking') {
        if (stageRef.current !== 'connected') {
          setStage('connecting');
        }
        return;
      }

      if (connState === 'disconnected' || iceState === 'disconnected') {
        if (
          stageRef.current === 'ended' ||
          stageRef.current === 'declined' ||
          stageRef.current === 'missed'
        ) {
          return;
        }
        setStage('reconnecting');
        if (iceRestartTimerRef.current === null && config.mode === 'outgoing') {
          iceRestartTimerRef.current = window.setTimeout(() => {
            void controllerRef.current?.restartIce();
          }, 2500);
        }
        if (reconnectFailTimerRef.current === null) {
          reconnectFailTimerRef.current = window.setTimeout(() => {
            if (!cancelled && stageRef.current === 'reconnecting') {
              setStage('error');
              setErrorMsg(
                controllerRef.current?.hasTurn
                  ? 'Connection lost due to network interruption.'
                  : 'Connection dropped across different networks. A TURN relay server may be required for this network.'
              );
            }
          }, RECONNECT_FAIL_GRACE_MS);
        }
        return;
      }

      if (connState === 'failed' || iceState === 'failed') {
        if (
          stageRef.current === 'ended' ||
          stageRef.current === 'declined' ||
          stageRef.current === 'missed'
        ) {
          return;
        }
        setStage('error');
        setErrorMsg(
          controllerRef.current?.hasTurn
            ? 'Peer connection failed. Check your internet connection and tap Retry.'
            : 'Direct connection failed across firewalls/mobile networks. Configure a TURN server in environment settings for relay support.'
        );
      }
    };

    const handleRemoteStatus = (status: string) => {
      if (cancelled) return;
      if (status === 'ringing') {
        if (stageRef.current === 'initializing') setStage('ringing');
      } else if (status === 'active') {
        if (ringTimeoutRef.current !== null) {
          window.clearTimeout(ringTimeoutRef.current);
          ringTimeoutRef.current = null;
        }
        if (stageRef.current !== 'connected' && stageRef.current !== 'reconnecting') {
          setStage('connecting');
        }
      } else if (status === 'declined') {
        clearTimers();
        setStage('declined');
        controllerRef.current?.cleanup(true);
        scheduleClose(1400);
      } else if (status === 'missed') {
        clearTimers();
        setStage('missed');
        controllerRef.current?.cleanup(true);
        scheduleClose(1400);
      } else if (status === 'ended') {
        clearTimers();
        setStage('ended');
        controllerRef.current?.cleanup(true);
        scheduleClose(600);
      }
    };

    const init = async () => {
      setErrorMsg(null);
      setIsPermissionError(false);
      setStage(config.mode === 'outgoing' ? 'initializing' : 'connecting');

      try {
        if (isNativeAndroidApp()) {
          const granted = await ensureAndroidCallMediaPermissions(config.kind === 'video');
          if (!granted) {
            throw Object.assign(
              new Error(
                config.kind === 'video'
                  ? 'Camera and microphone permissions are required for video calls.'
                  : 'Microphone permission is required for voice calls.'
              ),
              { name: 'NotAllowedError' }
            );
          }
        }

        const ctrl =
          config.mode === 'outgoing'
            ? await startOutgoingCall({
                callId: config.callId,
                conversationId: config.conversationId,
                callerId: config.myUid,
                calleeId: config.targetUid,
                callerName: config.myName,
                callerPhotoURL: config.myPhotoURL,
                calleeName: config.peerName,
                kind: config.kind,
                onRemoteStream: attachRemoteMedia,
                onRemoteVideoState: setHasRemoteVideo,
                onConnectionState: handleConnectionState,
                onStatusChange: handleRemoteStatus,
              })
            : await answerIncomingCall({
                callId: config.callId,
                calleeId: config.myUid,
                kind: config.kind,
                offer: config.incomingOffer!,
                onRemoteStream: attachRemoteMedia,
                onRemoteVideoState: setHasRemoteVideo,
                onConnectionState: handleConnectionState,
                onStatusChange: handleRemoteStatus,
              });

        if (cancelled) {
          ctrl.cleanup(false);
          return;
        }
        controllerRef.current = ctrl;
        setFacingMode(ctrl.facingMode);
        setAndroidCallAudioRoute(speakerRef.current, true);

        if (localVideoRef.current) {
          localVideoRef.current.srcObject = ctrl.localStream;
          void localVideoRef.current.play().catch(() => {});
        }

        if (config.mode === 'outgoing') {
          setStage((prev) => (prev === 'initializing' ? 'ringing' : prev));
          ringTimeoutRef.current = window.setTimeout(() => {
            if (
              !cancelled &&
              (stageRef.current === 'ringing' || stageRef.current === 'initializing')
            ) {
              setStage('missed');
              ctrl.cleanup(true);
              void endCallSession(config.callId, 'missed', true);
              scheduleClose(1600);
            }
          }, RING_TIMEOUT_MS);
        }
      } catch (err) {
        if (cancelled) return;
        const mapped = mapCallMediaError(err, config.kind);
        setErrorMsg(mapped.message);
        setIsPermissionError(mapped.isPermissionError);
        setStage('error');
      }
    };

    void init();
    return () => {
      cancelled = true;
      clearTimers();
      controllerRef.current?.cleanup(false);
      controllerRef.current = null;
      dismissIncomingCallAlert(config.callId);
    };
  }, [config.callId, attempt, attachRemoteMedia, scheduleClose]);

  const toggleMute = () => {
    const stream = controllerRef.current?.localStream;
    if (!stream) return;
    const nextMuted = !muted;
    stream.getAudioTracks().forEach((t) => {
      t.enabled = !nextMuted;
    });
    setMuted(nextMuted);
  };

  const toggleCam = () => {
    const stream = controllerRef.current?.localStream;
    if (!stream) return;
    const nextCamOff = !camOff;
    stream.getVideoTracks().forEach((t) => {
      t.enabled = !nextCamOff;
    });
    setCamOff(nextCamOff);
  };

  const toggleSpeaker = () => {
    const next = !speakerOn;
    setSpeakerOn(next);
    setAndroidCallAudioRoute(next, true);
  };

  const handleSwitchCamera = async () => {
    const ctrl = controllerRef.current;
    if (!ctrl || switchingCam) return;
    setSwitchingCam(true);
    try {
      const nextFacing = await ctrl.switchCamera();
      if (nextFacing) {
        setFacingMode(nextFacing);
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = ctrl.localStream;
          void localVideoRef.current.play().catch(() => {});
        }
      }
    } finally {
      setSwitchingCam(false);
    }
  };

  const handleHangup = async () => {
    closedRef.current = true;
    const finalStatus =
      config.mode === 'outgoing' && (stage === 'initializing' || stage === 'ringing')
        ? 'missed'
        : 'ended';
    controllerRef.current?.cleanup(true);
    dismissIncomingCallAlert(config.callId);
    setAndroidCallAudioRoute(false, false);
    setAndroidCallKeepScreenOn(false);
    await endCallSession(config.callId, finalStatus, true);
    onEnded();
  };

  const statusText = (() => {
    switch (stage) {
      case 'initializing':
        return 'Preparing media...';
      case 'ringing':
        return 'Ringing...';
      case 'connecting':
        return 'Connecting...';
      case 'connected':
        return formatCallDuration(elapsedSeconds);
      case 'reconnecting':
        return 'Reconnecting...';
      case 'declined':
        return 'Call declined';
      case 'missed':
        return 'No answer · Missed';
      case 'ended':
        return 'Call ended';
      case 'error':
        return 'Call could not connect';
    }
  })();

  const showCallerAvatarStage = config.kind === 'voice' || !hasRemoteVideo;

  return (
    <div className="fixed inset-0 z-50 bg-[#070a12] text-white flex flex-col justify-between p-5 pt-safe pb-safe select-none">
      {/* Dedicated audio sink ensures Android WebView, iOS Safari & Desktop play audio cleanly */}
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

      {/* Top Call Header */}
      <div className="relative z-10 text-center pt-3">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-sky-400">
          {config.kind === 'video' ? 'VIBE Video Call' : 'VIBE Voice Call'}
        </p>
        <h2 className="mt-1 text-2xl font-bold font-display">{config.peerName}</h2>
        <div className="mt-1.5 inline-flex items-center justify-center gap-2">
          {stage === 'reconnecting' && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/35 text-amber-300 text-xs font-semibold">
              <Wifi className="w-3.5 h-3.5 animate-pulse" />
              Reconnecting...
            </span>
          )}
          {stage !== 'reconnecting' && (
            <span
              className={`text-sm font-medium tabular-nums ${
                stage === 'connected'
                  ? 'text-emerald-400'
                  : stage === 'error' || stage === 'declined' || stage === 'missed'
                    ? 'text-rose-400'
                    : 'text-sky-300'
              }`}
            >
              {statusText}
            </span>
          )}
        </div>

        {errorMsg && (
          <div className="mt-3 max-w-md mx-auto rounded-2xl bg-rose-500/10 border border-rose-500/30 p-3 text-center space-y-2.5">
            <p className="text-xs text-rose-200 leading-relaxed">{errorMsg}</p>
            <div className="flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => setAttempt((a) => a + 1)}
                className="h-8 px-3 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Retry
              </button>
              {isPermissionError && isNativeAndroidApp() && (
                <button
                  type="button"
                  onClick={() => openAndroidAppSettings()}
                  className="h-8 px-3 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/30 text-sky-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Settings className="w-3.5 h-3.5" />
                  Open App Settings
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Media Stage */}
      <div className="relative flex-1 my-5 rounded-3xl overflow-hidden bg-slate-950 border border-white/10 flex items-center justify-center shadow-2xl">
        <video
          ref={remoteVideoRef}
          autoPlay
          playsInline
          onPlaying={() => setHasRemoteVideo(true)}
          className={`w-full h-full object-cover ${
            config.kind === 'voice' || !hasRemoteVideo ? 'hidden' : ''
          }`}
        />

        {showCallerAvatarStage && (
          <div className="flex flex-col items-center gap-5 px-6 text-center">
            <div className="relative">
              {(stage === 'ringing' || stage === 'connecting' || stage === 'reconnecting') && (
                <span
                  className="pointer-events-none absolute -inset-4 rounded-full animate-ping opacity-25"
                  style={{ background: 'linear-gradient(135deg, #3b82f6, #ef4444)' }}
                />
              )}
              <div
                className={`p-1.5 rounded-full ring-2 ring-white/20 shadow-2xl ${
                  peerPhotoLoading ? 'animate-pulse' : ''
                }`}
              >
                <Avatar src={resolvedPeerPhoto} name={config.peerName} size="xl" />
              </div>
            </div>
            <div>
              <p className="text-base font-semibold text-white">{config.peerName}</p>
              <p className="text-xs text-slate-400 mt-1">
                {config.kind === 'video'
                  ? stage === 'connected'
                    ? 'Camera paused by participant'
                    : 'Connecting video stream...'
                  : 'Encrypted WebRTC peer-to-peer audio'}
              </p>
            </div>
          </div>
        )}

        {config.kind === 'video' && (
          <div className="absolute bottom-4 right-4 w-28 sm:w-40 aspect-[3/4] rounded-2xl overflow-hidden ring-2 ring-white/25 bg-slate-900 shadow-xl">
            <video
              ref={localVideoRef}
              autoPlay
              muted
              playsInline
              className={`w-full h-full object-cover ${facingMode === 'user' ? '-scale-x-100' : ''} ${
                camOff ? 'opacity-20' : 'opacity-100'
              }`}
            />
            {camOff && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/50">
                <VideoOff className="w-5 h-5 text-white/80" />
              </div>
            )}
          </div>
        )}
      </div>

      {/* Controls */}
      <div className="relative z-10 flex items-center justify-center gap-3.5 pb-2">
        <button
          type="button"
          onClick={toggleMute}
          className={`w-13 h-13 sm:w-14 sm:h-14 rounded-full flex items-center justify-center active:scale-95 transition cursor-pointer ${
            muted ? 'bg-white text-slate-900' : 'bg-white/12 hover:bg-white/22 text-white border border-white/10'
          }`}
          aria-label={muted ? 'Unmute microphone' : 'Mute microphone'}
          title={muted ? 'Unmute' : 'Mute'}
        >
          {muted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
        </button>

        <button
          type="button"
          onClick={toggleSpeaker}
          className={`w-13 h-13 sm:w-14 sm:h-14 rounded-full flex items-center justify-center active:scale-95 transition cursor-pointer ${
            speakerOn
              ? 'bg-sky-500 text-white shadow-[0_0_20px_rgba(59,130,246,0.45)]'
              : 'bg-white/12 hover:bg-white/22 text-white border border-white/10'
          }`}
          aria-label={speakerOn ? 'Turn speakerphone off' : 'Turn speakerphone on'}
          title={speakerOn ? 'Speaker On' : 'Earpiece / Default Audio'}
        >
          {speakerOn ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
        </button>

        {config.kind === 'video' && (
          <>
            <button
              type="button"
              onClick={toggleCam}
              className={`w-13 h-13 sm:w-14 sm:h-14 rounded-full flex items-center justify-center active:scale-95 transition cursor-pointer ${
                camOff
                  ? 'bg-white text-slate-900'
                  : 'bg-white/12 hover:bg-white/22 text-white border border-white/10'
              }`}
              aria-label={camOff ? 'Turn camera on' : 'Turn camera off'}
              title={camOff ? 'Camera On' : 'Camera Off'}
            >
              {camOff ? <VideoOff className="w-5 h-5" /> : <Video className="w-5 h-5" />}
            </button>

            <button
              type="button"
              onClick={() => void handleSwitchCamera()}
              disabled={switchingCam || camOff}
              className="w-13 h-13 sm:w-14 sm:h-14 rounded-full bg-white/12 hover:bg-white/22 disabled:opacity-45 text-white border border-white/10 flex items-center justify-center active:scale-95 transition cursor-pointer"
              aria-label="Switch camera"
              title="Switch camera"
            >
              <SwitchCamera className="w-5 h-5" />
            </button>
          </>
        )}

        <button
          type="button"
          onClick={() => void handleHangup()}
          className="w-16 h-14 rounded-full bg-rose-600 hover:bg-rose-700 active:scale-95 flex items-center justify-center shadow-[0_8px_25px_rgba(225,29,72,0.45)] cursor-pointer"
          aria-label="End call"
          title="End call"
        >
          <PhoneOff className="w-6 h-6" />
        </button>
      </div>
    </div>
  );
};

export type { ActiveCallConfig };
