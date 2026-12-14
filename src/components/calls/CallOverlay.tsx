import React, { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Phone, PhoneOff, Video, VideoOff } from 'lucide-react';
import { useVibe } from '../../context/VibeContext';
import { playNotificationChime, triggerHaptic } from '../../lib/media';
import { dismissIncomingCallAlert } from '../../lib/notifications';
import { getUserProfile } from '../../lib/vibeService';
import {
  answerIncomingCall,
  endCallSession,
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
      .catch(() => {
        // Fallback cleanly to initials Avatar
      })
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

  // Subtle repeating ringtone + haptic pulse while ringing, cleanly stopped on accept/decline/unmount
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
    <div className="fixed top-4 right-4 left-4 sm:left-auto sm:w-[400px] z-50 rounded-3xl bg-slate-950/95 backdrop-blur-xl text-white p-4 shadow-2xl border border-white/15 flex items-center justify-between gap-3 pt-safe">
      <div className="flex items-center gap-3.5 min-w-0">
        <div className="relative shrink-0">
          <span
            className="pointer-events-none absolute -inset-1 rounded-full animate-ping opacity-30"
            style={{ backgroundColor: 'var(--vibe-accent)' }}
          />
          <div className={loading ? 'animate-pulse' : ''}>
            <Avatar src={photoURL} name={call.callerName} size="lg" />
          </div>
        </div>
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
            Incoming {call.kind === 'video' ? 'Video' : 'Voice'} Call
          </p>
          <p className="text-base font-bold truncate mt-0.5">{call.callerName}</p>
          <p className="text-xs text-slate-300 truncate">VIBE Encrypted Call</p>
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
  const [connState, setConnState] = useState<string>(
    config.mode === 'outgoing' ? 'Calling...' : 'Connecting...'
  );
  const [hasRemoteVideo, setHasRemoteVideo] = useState(false);
  const [muted, setMuted] = useState(false);
  const [camOff, setCamOff] = useState(config.kind === 'voice');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const { photoURL: resolvedPeerPhoto, loading: peerPhotoLoading } = useLivePeerPhoto(
    config.targetUid,
    config.peerPhotoURL
  );

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const controllerRef = useRef<WebRTCController | null>(null);
  const declineTimerRef = useRef<number | null>(null);

  const attachRemoteMedia = (stream: MediaStream) => {
    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = stream;
      void remoteVideoRef.current.play().catch(() => {});
      if (stream.getVideoTracks().some((t) => t.readyState === 'live')) {
        setHasRemoteVideo(true);
      }
    }
    if (remoteAudioRef.current) {
      remoteAudioRef.current.srcObject = stream;
      void remoteAudioRef.current.play().catch(() => {});
    }
  };

  useEffect(() => {
    dismissIncomingCallAlert(config.callId);
    let cancelled = false;
    const init = async () => {
      try {
        const ctrl =
          config.mode === 'outgoing'
            ? await startOutgoingCall({
                callId: config.callId,
                conversationId: config.conversationId,
                callerId: config.myUid,
                calleeId: config.targetUid,
                callerName: config.myName,
                callerPhotoURL: config.myPhotoURL,
                kind: config.kind,
                onRemoteStream: attachRemoteMedia,
                onConnectionState: (st) => {
                  if (st === 'connected') setConnState('Connected');
                  else if (st === 'connecting') setConnState('Connecting peer...');
                  else if (st === 'failed' || st === 'disconnected')
                    setConnState('Connection interrupted');
                },
                onStatusChange: (status) => {
                  if (status === 'declined') {
                    setConnState('Call declined');
                    declineTimerRef.current = window.setTimeout(onEnded, 1200);
                  } else if (status === 'ended') {
                    onEnded();
                  }
                },
              })
            : await answerIncomingCall({
                callId: config.callId,
                calleeId: config.myUid,
                kind: config.kind,
                offer: config.incomingOffer!,
                onRemoteStream: attachRemoteMedia,
                onConnectionState: (st) => {
                  if (st === 'connected') setConnState('Connected');
                  else if (st === 'connecting') setConnState('Connecting peer...');
                  else if (st === 'failed' || st === 'disconnected')
                    setConnState('Connection interrupted');
                },
                onStatusChange: (status) => {
                  if (status === 'ended') onEnded();
                },
              });

        if (cancelled) {
          ctrl.cleanup();
          return;
        }
        controllerRef.current = ctrl;
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = ctrl.localStream;
          void localVideoRef.current.play().catch(() => {});
        }
      } catch (err) {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Camera/microphone permission is required for WebRTC calls.'
        );
        setConnState('Unable to start call');
      }
    };

    void init();
    return () => {
      cancelled = true;
      if (declineTimerRef.current !== null) {
        window.clearTimeout(declineTimerRef.current);
      }
      controllerRef.current?.cleanup();
      dismissIncomingCallAlert(config.callId);
    };
  }, [config.callId]);

  const toggleMute = () => {
    const stream = controllerRef.current?.localStream;
    if (!stream) return;
    stream.getAudioTracks().forEach((t) => {
      t.enabled = muted;
    });
    setMuted(!muted);
  };

  const toggleCam = () => {
    const stream = controllerRef.current?.localStream;
    if (!stream) return;
    stream.getVideoTracks().forEach((t) => {
      t.enabled = camOff;
    });
    setCamOff(!camOff);
  };

  const handleHangup = async () => {
    controllerRef.current?.cleanup();
    dismissIncomingCallAlert(config.callId);
    await endCallSession(config.callId, 'ended');
    onEnded();
  };

  const showCallerAvatarStage = config.kind === 'voice' || !hasRemoteVideo;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950 text-white flex flex-col justify-between p-5 pt-safe pb-safe">
      {/* Dedicated audio sink ensures iOS Safari voice-call audio plays reliably */}
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

      <div className="relative z-10 text-center pt-4">
        <p className="text-xs font-medium text-slate-300">
          {config.kind === 'video' ? 'VIBE Video Call' : 'VIBE Voice Call'} · WebRTC P2P
        </p>
        <h2 className="mt-1 text-2xl font-bold font-display">{config.peerName}</h2>
        <p className="mt-1 text-sm text-sky-300">{connState}</p>
        {errorMsg && <p className="mt-2 text-xs text-rose-400 max-w-md mx-auto">{errorMsg}</p>}
      </div>

      {/* Media Stage */}
      <div className="relative flex-1 my-5 rounded-3xl overflow-hidden bg-slate-900 flex items-center justify-center">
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
              {connState !== 'Connected' && (
                <span
                  className="pointer-events-none absolute -inset-3 rounded-full animate-ping opacity-20"
                  style={{ backgroundColor: 'var(--vibe-accent)' }}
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
              <p className="text-sm font-semibold text-white">{config.peerName}</p>
              <p className="text-xs text-slate-400 mt-1">
                {config.kind === 'video'
                  ? 'Waiting for peer video stream...'
                  : 'Peer-to-peer encrypted audio via WebRTC'}
              </p>
            </div>
          </div>
        )}

        {config.kind === 'video' && (
          <video
            ref={localVideoRef}
            autoPlay
            muted
            playsInline
            className="absolute bottom-4 right-4 w-28 sm:w-40 aspect-[3/4] rounded-2xl object-cover ring-2 ring-white/20 bg-slate-800"
          />
        )}
      </div>

      {/* Controls */}
      <div className="relative z-10 flex items-center justify-center gap-4 pb-2">
        <button
          type="button"
          onClick={toggleMute}
          className={`w-14 h-14 rounded-full flex items-center justify-center active:scale-95 transition cursor-pointer ${
            muted ? 'bg-white text-slate-900' : 'bg-white/15 hover:bg-white/25 text-white'
          }`}
          aria-label={muted ? 'Unmute microphone' : 'Mute microphone'}
        >
          {muted ? <MicOff className="w-6 h-6" /> : <Mic className="w-6 h-6" />}
        </button>

        {config.kind === 'video' && (
          <button
            type="button"
            onClick={toggleCam}
            className={`w-14 h-14 rounded-full flex items-center justify-center active:scale-95 transition cursor-pointer ${
              camOff ? 'bg-white text-slate-900' : 'bg-white/15 hover:bg-white/25 text-white'
            }`}
            aria-label={camOff ? 'Turn camera on' : 'Turn camera off'}
          >
            {camOff ? <VideoOff className="w-6 h-6" /> : <Video className="w-6 h-6" />}
          </button>
        )}

        <button
          type="button"
          onClick={handleHangup}
          className="w-16 h-14 rounded-full bg-rose-600 hover:bg-rose-700 active:scale-95 flex items-center justify-center shadow-lg cursor-pointer"
          aria-label="End call"
        >
          <PhoneOff className="w-6 h-6" />
        </button>
      </div>
    </div>
  );
};

export type { ActiveCallConfig };
