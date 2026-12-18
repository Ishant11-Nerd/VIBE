import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  RefreshCw,
  Settings,
  Volume2,
  VolumeX,
  Wifi,
} from 'lucide-react';
import { useVibe } from '../../context/VibeContext';
import { isTauriDesktopApp } from '../../lib/appVersion';
import {
  CALL_RING_TIMEOUT_MS,
  CallAudioLifecycleManager,
  cleanupFailedCallSession,
  createCallAudioLifecycleManager,
  formatCallDuration,
  getCallErrorPhase,
  mapCallMediaError,
  mapNonMicCallError,
  shouldInitCallSession,
  tagCallPhaseError,
} from '../../lib/callUtils';
import {
  closePendingNotificationChimes,
  playNotificationChime,
  triggerHaptic,
} from '../../lib/media';
import {
  isNativeAndroidApp,
  openAndroidAppSettings,
  requestAndroidCallMicPermission,
  setAndroidCallAudioRoute,
  setAndroidCallForegroundService,
  setAndroidCallKeepScreenOn,
  setAndroidCallSpeakerRoute,
} from '../../lib/nativeAuth';
import {
  dismissIncomingCallAlert,
  openWindowsMicPrivacySettings,
  resetWindowsWebviewMicPermission,
} from '../../lib/notifications';
import { getUserProfile } from '../../lib/vibeService';
import {
  answerIncomingCall,
  collectMicrophoneDiagnostics,
  endCallKeepalive,
  endCallSession,
  getCurrentIdToken,
  logSanitizedCallDiagnostic,
  releaseWindowsCallMicConsent,
  startOutgoingCall,
  WebRTCController,
} from '../../lib/webrtc';
import { CallSession } from '../../types/vibe';
import { Avatar } from '../common/Avatar';

interface ActiveCallConfig {
  mode: 'outgoing' | 'incoming';
  callId: string;
  conversationId: string;
  kind: 'voice';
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

const RING_TIMEOUT_MS = CALL_RING_TIMEOUT_MS;
const RECONNECT_FAIL_GRACE_MS = 10_000;

function useLivePeerPhoto(uid: string | undefined, initialPhotoURL?: string): {
  photoURL: string;
  loading: boolean;
} {
  const { profilesCache } = useVibe();
  const hasCachedProfile = uid
    ? Object.prototype.hasOwnProperty.call(profilesCache, uid)
    : false;
  const cachedPhoto = uid ? profilesCache[uid]?.photoURL : undefined;
  const [fetchedPhoto, setFetchedPhoto] = useState<string>('');
  const [loading, setLoading] = useState(false);

  const directPhoto = initialPhotoURL || cachedPhoto || fetchedPhoto;

  useEffect(() => {
    if (!uid || initialPhotoURL || hasCachedProfile) {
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
  }, [uid, initialPhotoURL, hasCachedProfile]);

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
      void closePendingNotificationChimes();
    };
  }, [call.id, settings?.soundEnabled, settings?.vibrationEnabled]);

  const handleAccept = () => {
    dismissIncomingCallAlert(call.id);
    void closePendingNotificationChimes();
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
            Incoming Voice Call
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
          <Phone className="w-5 h-5" />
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
  const [muted, setMuted] = useState(false);
  const [speakerOn, setSpeakerOn] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isPermissionError, setIsPermissionError] = useState(false);
  const [canResetWebViewMic, setCanResetWebViewMic] = useState(false);
  const [resettingWebViewMic, setResettingWebViewMic] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [sessionCallId, setSessionCallId] = useState(config.callId);

  const { photoURL: resolvedPeerPhoto, loading: peerPhotoLoading } = useLivePeerPhoto(
    config.targetUid,
    config.peerPhotoURL
  );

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
  const sessionCallIdRef = useRef(sessionCallId);
  const audioUnlockCleanupRef = useRef<(() => void) | null>(null);
  const configRef = useRef(config);
  const onEndedRef = useRef(onEnded);
  const initKeyRef = useRef<string | null>(null);
  const callAudioLifecycleRef = useRef<CallAudioLifecycleManager | null>(null);
  if (!callAudioLifecycleRef.current) {
    callAudioLifecycleRef.current = createCallAudioLifecycleManager({
      isNativeAndroid: isNativeAndroidApp,
      enterCallAudioRoute: (speaker) => setAndroidCallAudioRoute(speaker, true),
      setCallSpeakerRoute: (speaker) => setAndroidCallSpeakerRoute(speaker),
      exitCallAudioRoute: () => setAndroidCallAudioRoute(false, false),
      setForegroundService: (active, peerName) => setAndroidCallForegroundService(active, peerName),
    });
  }

  stageRef.current = stage;
  speakerRef.current = speakerOn;
  sessionCallIdRef.current = sessionCallId;
  configRef.current = config;
  onEndedRef.current = onEnded;

  useEffect(() => {
    setSessionCallId(config.callId);
  }, [config.callId]);

  const scheduleClose = useCallback((delayMs: number) => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
    }
    closeTimerRef.current = window.setTimeout(() => {
      if (!closedRef.current) {
        closedRef.current = true;
        onEndedRef.current();
      }
    }, delayMs);
  }, []);

  const attachRemoteMedia = useCallback((stream: MediaStream) => {
    if (audioUnlockCleanupRef.current) {
      audioUnlockCleanupRef.current();
      audioUnlockCleanupRef.current = null;
    }
    const audioEl = remoteAudioRef.current;
    if (!audioEl) return;

    audioEl.srcObject = stream;
    audioEl.muted = false;
    audioEl.volume = 1;

    const tryPlay = () => {
      const el = remoteAudioRef.current;
      if (!el) return;
      el.muted = false;
      el.volume = 1;
      void el.play().catch((err: unknown) => {
        const name =
          err && typeof err === 'object' && 'name' in err
            ? String((err as { name?: string }).name)
            : '';
        if (name === 'NotAllowedError' && !audioUnlockCleanupRef.current) {
          const resume = () => {
            audioUnlockCleanupRef.current?.();
            audioUnlockCleanupRef.current = null;
            const target = remoteAudioRef.current;
            if (target) {
              target.muted = false;
              target.volume = 1;
              void target.play().catch(() => {});
            }
          };
          window.addEventListener('pointerdown', resume, { once: true });
          window.addEventListener('keydown', resume, { once: true });
          audioUnlockCleanupRef.current = () => {
            window.removeEventListener('pointerdown', resume);
            window.removeEventListener('keydown', resume);
          };
        }
      });
    };

    stream.getAudioTracks().forEach((track) => {
      track.onunmute = () => tryPlay();
    });
    tryPlay();
  }, []);

  useEffect(() => {
    return () => {
      if (audioUnlockCleanupRef.current) {
        audioUnlockCleanupRef.current();
        audioUnlockCleanupRef.current = null;
      }
    };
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

  // Keep Android screen awake while call modal is open
  useEffect(() => {
    setAndroidCallKeepScreenOn(true);
    return () => {
      setAndroidCallKeepScreenOn(false);
    };
  }, []);

  // Safety teardown if call modal unmounts directly without a normal hangup/end event
  useEffect(() => {
    return () => {
      callAudioLifecycleRef.current?.deactivate();
      void releaseWindowsCallMicConsent();
    };
  }, []);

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
      endCallKeepalive(sessionCallIdRef.current, finalStatus, cachedTokenRef.current);
    };
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('beforeunload', onPageHide);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('beforeunload', onPageHide);
    };
  }, [config.mode]);

  useEffect(() => {
    const nextInitKey = `${sessionCallId}:${config.mode}:${attempt}`;
    if (!shouldInitCallSession(initKeyRef.current, nextInitKey)) {
      return;
    }
    initKeyRef.current = nextInitKey;

    const cfg = configRef.current;
    dismissIncomingCallAlert(sessionCallId);
    let cancelled = false;
    const abortController = new AbortController();
    let createdDoc = false;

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
          stageRef.current === 'missed' ||
          stageRef.current === 'error'
        ) {
          return;
        }
        setStage('reconnecting');
        if (iceRestartTimerRef.current === null && cfg.mode === 'outgoing') {
          iceRestartTimerRef.current = window.setTimeout(() => {
            void controllerRef.current?.restartIce();
          }, 2500);
        }
        if (reconnectFailTimerRef.current === null) {
          reconnectFailTimerRef.current = window.setTimeout(() => {
            if (!cancelled && stageRef.current === 'reconnecting') {
              clearTimers();
              const cleaned = cleanupFailedCallSession({
                controller: controllerRef.current,
                audioLifecycle: callAudioLifecycleRef.current!,
                releaseConsent: () => void releaseWindowsCallMicConsent(),
                reason: 'reconnect_timeout',
              });
              controllerRef.current = cleaned.nextController;
              logSanitizedCallDiagnostic({
                callId: sessionCallId,
                phase: 'webrtc_ice',
                err: new Error('ICE reconnection timed out'),
              });
              setIsPermissionError(false);
              setCanResetWebViewMic(false);
              setStage('error');
              setErrorMsg(cleaned.errorMessage);
            }
          }, RECONNECT_FAIL_GRACE_MS);
        }
        return;
      }

      if (connState === 'failed' || iceState === 'failed') {
        if (
          stageRef.current === 'ended' ||
          stageRef.current === 'declined' ||
          stageRef.current === 'missed' ||
          stageRef.current === 'error'
        ) {
          return;
        }
        clearTimers();
        const cleaned = cleanupFailedCallSession({
          controller: controllerRef.current,
          audioLifecycle: callAudioLifecycleRef.current!,
          releaseConsent: () => void releaseWindowsCallMicConsent(),
          reason: 'ice_failed',
        });
        controllerRef.current = cleaned.nextController;
        logSanitizedCallDiagnostic({
          callId: sessionCallId,
          phase: 'webrtc_ice',
          err: new Error(`ICE connection failed (${connState}/${iceState})`),
        });
        setIsPermissionError(false);
        setCanResetWebViewMic(false);
        setStage('error');
        setErrorMsg(cleaned.errorMessage);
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
        controllerRef.current = null;
        callAudioLifecycleRef.current?.deactivate();
        void releaseWindowsCallMicConsent();
        scheduleClose(1400);
      } else if (status === 'missed') {
        clearTimers();
        setStage('missed');
        controllerRef.current?.cleanup(true);
        controllerRef.current = null;
        callAudioLifecycleRef.current?.deactivate();
        void releaseWindowsCallMicConsent();
        scheduleClose(1400);
      } else if (status === 'ended') {
        clearTimers();
        setStage('ended');
        controllerRef.current?.cleanup(true);
        controllerRef.current = null;
        callAudioLifecycleRef.current?.deactivate();
        void releaseWindowsCallMicConsent();
        scheduleClose(600);
      }
    };

    const handleSignalingError = (err: unknown) => {
      if (cancelled) return;
      const st = stageRef.current;
      if (st === 'ended' || st === 'declined' || st === 'missed' || st === 'error') {
        return;
      }
      clearTimers();
      controllerRef.current?.cleanup(false);
      controllerRef.current = null;
      callAudioLifecycleRef.current?.deactivate();
      void releaseWindowsCallMicConsent();
      logSanitizedCallDiagnostic({ callId: sessionCallId, phase: 'signaling', err });
      const mapped = mapNonMicCallError(err, 'signaling');
      setErrorMsg(mapped.message);
      setIsPermissionError(false);
      setCanResetWebViewMic(false);
      setStage('error');
    };

    const handleLocalTrackEnded = () => {
      if (cancelled) return;
      const st = stageRef.current;
      if (st === 'ended' || st === 'declined' || st === 'missed' || st === 'error') {
        return;
      }
      clearTimers();
      controllerRef.current?.cleanup(false);
      controllerRef.current = null;
      callAudioLifecycleRef.current?.deactivate();
      void releaseWindowsCallMicConsent();
      logSanitizedCallDiagnostic({
        callId: sessionCallId,
        phase: 'mic_capture',
        err: new Error('Local microphone track ended unexpectedly'),
      });
      setIsPermissionError(false);
      setCanResetWebViewMic(false);
      setStage('error');
      setErrorMsg('Your microphone disconnected. Tap Retry to reconnect audio.');
    };

    const init = async () => {
      setErrorMsg(null);
      setIsPermissionError(false);
      setCanResetWebViewMic(false);
      setStage(cfg.mode === 'outgoing' ? 'initializing' : 'connecting');

      try {
        if (isNativeAndroidApp()) {
          const perm = await requestAndroidCallMicPermission();
          if (cancelled) return;
          if (!perm.granted) {
            throw tagCallPhaseError(
              Object.assign(
                new Error(
                  perm.permanentlyDenied
                    ? 'Microphone permission permanently denied.'
                    : 'Microphone permission is required for voice calls.'
                ),
                {
                  name: 'NotAllowedError',
                  code: perm.permanentlyDenied ? 'PERMANENTLY_DENIED' : 'DENIED',
                }
              ),
              'mic_permission'
            );
          }
        }

        if (cfg.mode === 'incoming' && !cfg.incomingOffer?.sdp) {
          throw tagCallPhaseError(
            new Error('This call has already ended or was cancelled.'),
            'signaling'
          );
        }

        // Activate Android foreground service & MODE_IN_COMMUNICATION once BEFORE getUserMedia()
        callAudioLifecycleRef.current?.activateBeforeCapture(speakerRef.current, cfg.peerName);

        const ctrl =
          cfg.mode === 'outgoing'
            ? await startOutgoingCall({
                callId: sessionCallId,
                conversationId: cfg.conversationId,
                callerId: cfg.myUid,
                calleeId: cfg.targetUid,
                callerName: cfg.myName,
                callerPhotoURL: cfg.myPhotoURL,
                calleeName: cfg.peerName,
                signal: abortController.signal,
                onRemoteStream: attachRemoteMedia,
                onConnectionState: handleConnectionState,
                onStatusChange: handleRemoteStatus,
                onLocalTrackEnded: handleLocalTrackEnded,
                onSignalingError: handleSignalingError,
              })
            : await answerIncomingCall({
                callId: sessionCallId,
                calleeId: cfg.myUid,
                offer: cfg.incomingOffer!,
                signal: abortController.signal,
                onRemoteStream: attachRemoteMedia,
                onConnectionState: handleConnectionState,
                onStatusChange: handleRemoteStatus,
                onLocalTrackEnded: handleLocalTrackEnded,
                onSignalingError: handleSignalingError,
              });

        if (cfg.mode === 'outgoing') {
          createdDoc = true;
        }

        if (cancelled) {
          ctrl.cleanup(false);
          callAudioLifecycleRef.current?.deactivate();
          void releaseWindowsCallMicConsent();
          if (createdDoc) {
            void endCallSession(sessionCallId, 'missed', true);
          }
          return;
        }
        controllerRef.current = ctrl;

        if (cfg.mode === 'outgoing') {
          setStage((prev) => (prev === 'initializing' ? 'ringing' : prev));
          ringTimeoutRef.current = window.setTimeout(() => {
            if (
              !cancelled &&
              (stageRef.current === 'ringing' || stageRef.current === 'initializing')
            ) {
              setStage('missed');
              ctrl.cleanup(true);
              controllerRef.current = null;
              callAudioLifecycleRef.current?.deactivate();
              void releaseWindowsCallMicConsent();
              void endCallSession(sessionCallId, 'missed', true);
              scheduleClose(1600);
            }
          }, RING_TIMEOUT_MS);
        }
      } catch (err) {
        callAudioLifecycleRef.current?.deactivate();
        void releaseWindowsCallMicConsent();
        if (
          cancelled ||
          (err &&
            typeof err === 'object' &&
            'name' in err &&
            (err as { name?: string }).name === 'AbortError')
        ) {
          return;
        }
        const phase = getCallErrorPhase(err);
        logSanitizedCallDiagnostic({ callId: sessionCallId, phase, err });
        if (phase === 'webrtc_setup' || phase === 'signaling') {
          if (cancelled) return;
          const mapped = mapNonMicCallError(err, phase);
          setErrorMsg(mapped.message);
          setIsPermissionError(false);
          setCanResetWebViewMic(false);
          setStage('error');
          return;
        }

        const platform = isNativeAndroidApp()
          ? 'android'
          : isTauriDesktopApp()
            ? 'windows'
            : 'web';
        const diag = await collectMicrophoneDiagnostics(platform, err);
        if (cancelled) return;
        const mapped = mapCallMediaError(err, platform, {
          windowsWebviewBlocked: diag.windowsWebviewBlocked,
          windowsOsMicAllowed: diag.windowsOsMicAllowed,
          isSecureContext: diag.isSecureContext,
        });
        setErrorMsg(mapped.message);
        setIsPermissionError(mapped.isPermissionError);
        setCanResetWebViewMic(Boolean(mapped.canResetWebViewMic));
        setStage('error');
      }
    };

    void init();
    return () => {
      if (initKeyRef.current === nextInitKey) {
        initKeyRef.current = null;
      }
      cancelled = true;
      abortController.abort();
      clearTimers();
      controllerRef.current?.cleanup(false);
      controllerRef.current = null;
      callAudioLifecycleRef.current?.deactivate();
      void releaseWindowsCallMicConsent();
      dismissIncomingCallAlert(sessionCallId);
    };
  }, [sessionCallId, config.mode, attempt]);

  const toggleMute = () => {
    const stream = controllerRef.current?.localStream;
    if (!stream) return;
    const nextMuted = !muted;
    stream.getAudioTracks().forEach((t) => {
      t.enabled = !nextMuted;
    });
    setMuted(nextMuted);
  };

  const toggleSpeaker = () => {
    const next = !speakerOn;
    setSpeakerOn(next);
    callAudioLifecycleRef.current?.updateSpeakerRoute(next);
  };

  const handleRetry = () => {
    controllerRef.current?.cleanup(false);
    controllerRef.current = null;
    callAudioLifecycleRef.current?.deactivate();
    void releaseWindowsCallMicConsent();
    if (config.mode === 'outgoing') {
      const oldCallId = sessionCallIdRef.current;
      void endCallSession(oldCallId, 'missed', true);
      setSessionCallId(`call_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
    }
    setAttempt((a) => a + 1);
  };

  const handleHangup = async () => {
    closedRef.current = true;
    const activeId = sessionCallIdRef.current;
    const finalStatus =
      config.mode === 'outgoing' && (stage === 'initializing' || stage === 'ringing')
        ? 'missed'
        : 'ended';
    controllerRef.current?.cleanup(true);
    controllerRef.current = null;
    dismissIncomingCallAlert(activeId);
    callAudioLifecycleRef.current?.deactivate();
    void releaseWindowsCallMicConsent();
    setAndroidCallKeepScreenOn(false);
    await endCallSession(activeId, finalStatus, true);
    onEndedRef.current();
  };

  const statusText = (() => {
    switch (stage) {
      case 'initializing':
        return 'Preparing audio...';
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

  return (
    <div className="fixed inset-0 z-50 bg-[#070a12] text-white flex flex-col justify-between p-5 pt-safe pb-safe select-none">
      {/* Dedicated audio sink ensures Android WebView, iOS Safari & Desktop play audio cleanly */}
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

      {/* Top Call Header */}
      <div className="relative z-10 text-center pt-3">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-sky-400">
          VIBE Voice Call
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
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={handleRetry}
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
              {isPermissionError && isTauriDesktopApp() && (
                <button
                  type="button"
                  onClick={() => void openWindowsMicPrivacySettings()}
                  className="h-8 px-3 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/30 text-sky-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Settings className="w-3.5 h-3.5" />
                  Open Mic Settings
                </button>
              )}
              {isPermissionError && isTauriDesktopApp() && canResetWebViewMic && (
                <button
                  type="button"
                  disabled={resettingWebViewMic}
                  onClick={async () => {
                    setResettingWebViewMic(true);
                    const ok = await resetWindowsWebviewMicPermission();
                    if (!ok) {
                      setResettingWebViewMic(false);
                    }
                  }}
                  className="h-8 px-3 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/35 text-amber-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${resettingWebViewMic ? 'animate-spin' : ''}`} />
                  {resettingWebViewMic ? 'Restarting...' : 'Reset WebView Mic'}
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Voice Call Stage */}
      <div className="relative flex-1 my-5 rounded-3xl overflow-hidden bg-slate-950 border border-white/10 flex items-center justify-center shadow-2xl">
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
              Encrypted WebRTC peer-to-peer audio
            </p>
          </div>
        </div>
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
