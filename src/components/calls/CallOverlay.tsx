import React, { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Phone, PhoneOff, Video, VideoOff } from 'lucide-react';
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

export const IncomingCallBanner: React.FC<{
  call: CallSession;
  onAccept: () => void;
  onDecline: () => void;
}> = ({ call, onAccept, onDecline }) => (
  <div className="fixed top-4 right-4 left-4 sm:left-auto sm:w-96 z-50 rounded-3xl bg-slate-900 text-white p-4 shadow-2xl border border-white/10 flex items-center justify-between gap-3">
    <div className="flex items-center gap-3 min-w-0">
      <Avatar src={call.callerPhotoURL} name={call.callerName} size="md" />
      <div className="min-w-0">
        <p className="text-sm font-bold truncate">{call.callerName}</p>
        <p className="text-xs text-slate-300">
          Incoming {call.kind === 'video' ? 'Video' : 'Voice'} Call...
        </p>
      </div>
    </div>
    <div className="flex items-center gap-2 shrink-0">
      <button
        onClick={onDecline}
        className="w-11 h-11 rounded-full bg-rose-600 hover:bg-rose-700 flex items-center justify-center cursor-pointer"
        aria-label="Decline call"
      >
        <PhoneOff className="w-5 h-5" />
      </button>
      <button
        onClick={onAccept}
        className="w-11 h-11 rounded-full bg-emerald-500 hover:bg-emerald-600 flex items-center justify-center cursor-pointer"
        aria-label="Accept call"
      >
        {call.kind === 'video' ? <Video className="w-5 h-5" /> : <Phone className="w-5 h-5" />}
      </button>
    </div>
  </div>
);

export const ActiveCallModal: React.FC<{
  config: ActiveCallConfig;
  onEnded: () => void;
}> = ({ config, onEnded }) => {
  const [connState, setConnState] = useState<string>(
    config.mode === 'outgoing' ? 'Calling...' : 'Connecting...'
  );
  const [muted, setMuted] = useState(false);
  const [camOff, setCamOff] = useState(config.kind === 'voice');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const controllerRef = useRef<WebRTCController | null>(null);

  const attachRemoteMedia = (stream: MediaStream) => {
    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = stream;
      void remoteVideoRef.current.play().catch(() => {});
    }
    if (remoteAudioRef.current) {
      remoteAudioRef.current.srcObject = stream;
      void remoteAudioRef.current.play().catch(() => {});
    }
  };

  useEffect(() => {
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
                    setTimeout(onEnded, 1200);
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
      controllerRef.current?.cleanup();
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
    await endCallSession(config.callId, 'ended');
    onEnded();
  };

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
          className={`w-full h-full object-cover ${config.kind === 'voice' ? 'hidden' : ''}`}
        />
        {config.kind === 'voice' && (
          <div className="flex flex-col items-center gap-4">
            <Avatar src={config.peerPhotoURL} name={config.peerName} size="xl" />
            <p className="text-xs text-slate-400">
              Peer-to-peer encrypted audio via WebRTC
            </p>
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
