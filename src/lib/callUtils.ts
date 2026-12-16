export interface TurnEnvInput {
  turnUrls?: string;
  turnUsername?: string;
  turnCredential?: string;
}

export interface BuiltIceConfig {
  config: RTCConfiguration;
  hasTurn: boolean;
}

const DEFAULT_STUN_SERVERS: RTCIceServer[] = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

export function buildIceServers(env?: TurnEnvInput): BuiltIceConfig {
  const rawUrls =
    env?.turnUrls ??
    (typeof import.meta !== 'undefined' && import.meta.env
      ? (import.meta.env.VITE_TURN_URLS as string | undefined)
      : undefined) ??
    '';
  const username =
    env?.turnUsername ??
    (typeof import.meta !== 'undefined' && import.meta.env
      ? (import.meta.env.VITE_TURN_USERNAME as string | undefined)
      : undefined) ??
    '';
  const credential =
    env?.turnCredential ??
    (typeof import.meta !== 'undefined' && import.meta.env
      ? (import.meta.env.VITE_TURN_CREDENTIAL as string | undefined)
      : undefined) ??
    '';

  const parsedUrls = rawUrls
    .split(/[\s,;]+/)
    .map((u) => u.trim())
    .filter((u) => /^turns?:[a-zA-Z0-9.-]+(:\d+)?(\?transport=(udp|tcp))?$/i.test(u));

  const iceServers: RTCIceServer[] = [...DEFAULT_STUN_SERVERS];
  let hasTurn = false;

  if (parsedUrls.length > 0) {
    hasTurn = true;
    iceServers.push({
      urls: parsedUrls,
      ...(username.trim() ? { username: username.trim() } : {}),
      ...(credential.trim() ? { credential: credential.trim() } : {}),
    });
  }

  return {
    config: {
      iceServers,
      iceCandidatePoolSize: 4,
    },
    hasTurn,
  };
}

export interface SerializedIceCandidate {
  candidate: string;
  sdpMid: string | null;
  sdpMLineIndex: number | null;
  usernameFragment: string | null;
}

export function serializeIceCandidate(
  cand: RTCIceCandidateInit | RTCIceCandidate
): SerializedIceCandidate {
  return {
    candidate: String(cand.candidate || '').slice(0, 1450),
    sdpMid: cand.sdpMid ?? null,
    sdpMLineIndex: typeof cand.sdpMLineIndex === 'number' ? cand.sdpMLineIndex : null,
    usernameFragment: cand.usernameFragment ?? null,
  };
}

export function formatCallDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds || 0));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function mapCallMediaError(
  err: unknown,
  kind: 'voice' | 'video'
): { message: string; isPermissionError: boolean } {
  const name =
    err && typeof err === 'object' && 'name' in err ? String((err as { name?: string }).name) : '';
  const rawMsg = err instanceof Error ? err.message : String(err || '');
  const lower = rawMsg.toLowerCase();

  if (
    name === 'NotAllowedError' ||
    name === 'PermissionDeniedError' ||
    lower.includes('permission') ||
    lower.includes('not allowed')
  ) {
    return {
      message:
        kind === 'video'
          ? 'Camera and microphone access were denied. Allow access and tap Retry.'
          : 'Microphone access was denied. Allow microphone permission and tap Retry.',
      isPermissionError: true,
    };
  }

  if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || lower.includes('not found')) {
    return {
      message:
        kind === 'video'
          ? 'No camera or microphone was detected on this device.'
          : 'No microphone was detected on this device.',
      isPermissionError: false,
    };
  }

  if (name === 'NotReadableError' || name === 'TrackStartError' || lower.includes('in use')) {
    return {
      message: 'Your camera or microphone is currently busy in another app. Close it and retry.',
      isPermissionError: false,
    };
  }

  if (lower.includes('insufficient permissions') || lower.includes('blocked')) {
    return {
      message: 'Call could not start because messaging/calling is restricted for this contact.',
      isPermissionError: false,
    };
  }

  return {
    message: rawMsg || 'Could not establish call connection. Check your network and try again.',
    isPermissionError: false,
  };
}

export function isCallSessionFresh(
  createdAtMs: number | null | undefined,
  nowMs: number = Date.now(),
  maxAgeMs = 75_000
): boolean {
  if (!createdAtMs || !Number.isFinite(createdAtMs)) return true;
  const age = nowMs - createdAtMs;
  return age >= -15_000 && age <= maxAgeMs;
}
