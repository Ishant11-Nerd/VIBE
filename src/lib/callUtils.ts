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
    .filter((u) => /^(?:turns?|stun):[a-zA-Z0-9.-]+(:\d+)?(\?transport=(udp|tcp))?$/i.test(u));

  const turnUrls = parsedUrls.filter((u) => /^turns?:/i.test(u));
  const extraStunUrls = parsedUrls.filter((u) => /^stun:/i.test(u));

  const iceServers: RTCIceServer[] = [
    ...DEFAULT_STUN_SERVERS,
    ...(extraStunUrls.length > 0 ? [{ urls: extraStunUrls }] : []),
  ];
  let hasTurn = false;

  if (turnUrls.length > 0) {
    hasTurn = true;
    iceServers.push({
      urls: turnUrls,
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

export async function detectMissingMicrophone(): Promise<boolean> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.enumerateDevices !== 'function'
  ) {
    return false;
  }
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    if (!Array.isArray(devices) || devices.length === 0) {
      return false;
    }
    return !devices.some((d) => d.kind === 'audioinput');
  } catch {
    return false;
  }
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

export type CallRuntimePlatform = 'android' | 'windows' | 'web';

export type CallMediaErrorCategory =
  | 'NotAllowedError'
  | 'NotFoundError'
  | 'NotReadableError'
  | 'OverconstrainedError'
  | 'SecurityError'
  | 'InvalidStateError'
  | 'CallStateError'
  | 'UnknownError';

export interface MicrophoneDiagnostics {
  platform: CallRuntimePlatform;
  isSecureContext: boolean;
  origin: string;
  userAgent: string;
  hasMediaDevices: boolean;
  hasGetUserMedia: boolean;
  permissionsApiState: 'granted' | 'denied' | 'prompt' | 'unsupported' | 'error';
  audioInputCount: number | null;
  requestedConstraints: string;
  errorName?: string;
  errorMessage?: string;
  androidPermissionStatus?: string;
  androidHasMicHardware?: boolean;
  androidSdkInt?: number;
  androidAudioMode?: number;
  windowsOsMicAllowed?: boolean;
  windowsOsPrivacyStatus?: string;
  windowsOsDenySource?: string | null;
  windowsWebviewSetting?: string;
  windowsWebviewBlocked?: boolean;
  trackCount?: number;
  liveTrackCount?: number;
  trackLabels?: string[];
  streamStoppedCleanly?: boolean;
}

export interface CallErrorMappingContext {
  windowsWebviewBlocked?: boolean;
  windowsOsMicAllowed?: boolean;
  isSecureContext?: boolean;
}

export interface CallErrorMappingResult {
  message: string;
  isPermissionError: boolean;
  isPermanentlyDenied?: boolean;
  canResetWebViewMic?: boolean;
  errorCategory: CallMediaErrorCategory;
}

export type CallFailurePhase =
  | 'mic_permission'
  | 'mic_capture'
  | 'webrtc_setup'
  | 'signaling'
  | 'unknown';

export interface CallPhaseTaggedError extends Error {
  callPhase?: CallFailurePhase;
  cause?: unknown;
}

export function tagCallPhaseError(err: unknown, phase: CallFailurePhase): CallPhaseTaggedError {
  if (err && typeof err === 'object' && 'callPhase' in err && (err as CallPhaseTaggedError).callPhase) {
    return err as CallPhaseTaggedError;
  }
  const base = err instanceof Error ? err : new Error(String(err || 'Unknown call error'));
  try {
    (base as CallPhaseTaggedError).callPhase = phase;
    return base as CallPhaseTaggedError;
  } catch {
    const wrapped: CallPhaseTaggedError = new Error(base.message || 'Unknown call error');
    wrapped.name = base.name;
    wrapped.callPhase = phase;
    wrapped.cause = err;
    return wrapped;
  }
}

export function getCallErrorPhase(err: unknown): CallFailurePhase {
  if (err && typeof err === 'object' && 'callPhase' in err) {
    const phase = (err as { callPhase?: string }).callPhase;
    if (
      phase === 'mic_permission' ||
      phase === 'mic_capture' ||
      phase === 'webrtc_setup' ||
      phase === 'signaling'
    ) {
      return phase;
    }
  }
  return 'unknown';
}

export function sanitizeCallAvatarUrl(rawUrl: unknown, maxLen = 1000): string {
  if (typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > maxLen) return '';
  if (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://localhost') ||
    /^vibe-media:\/\/[a-zA-Z0-9_-]+$/.test(trimmed) ||
    trimmed.startsWith('data:image/')
  ) {
    return trimmed;
  }
  return '';
}

interface ParsedFirestoreErr {
  error?: string;
  operationType?: string;
  path?: string | null;
  authInfo?: {
    userId?: string | null;
    emailVerified?: boolean | null;
  };
}

function parseFirestoreErrorPayload(rawMsg: string): ParsedFirestoreErr | null {
  const trimmed = rawMsg.trim();
  if (!trimmed.startsWith('{') || !trimmed.includes('"operationType"')) {
    return null;
  }
  try {
    const parsed = JSON.parse(trimmed) as ParsedFirestoreErr;
    if (parsed && typeof parsed === 'object' && typeof parsed.error === 'string') {
      return parsed;
    }
  } catch {
    // Ignore non-JSON messages
  }
  return null;
}

export function mapNonMicCallError(
  err: unknown,
  phase: CallFailurePhase = 'unknown'
): CallErrorMappingResult {
  const name =
    err && typeof err === 'object' && 'name' in err ? String((err as { name?: string }).name) : '';
  const code =
    err && typeof err === 'object' && 'code' in err ? String((err as { code?: string }).code) : '';
  const rawMsg = err instanceof Error ? err.message : String(err || '');
  const firestorePayload = parseFirestoreErrorPayload(rawMsg);
  const innerMsg = firestorePayload?.error || rawMsg;
  const lower = innerMsg.toLowerCase();

  if (lower.includes('already ended') || lower.includes('cancelled') || lower.includes('no longer valid')) {
    return {
      message: 'This call has already ended or was cancelled.',
      isPermissionError: false,
      canResetWebViewMic: false,
      errorCategory: 'CallStateError',
    };
  }

  if (
    firestorePayload !== null ||
    code === 'permission-denied' ||
    lower.includes('insufficient permissions') ||
    lower.includes('permission-denied')
  ) {
    if (firestorePayload?.authInfo?.emailVerified === false) {
      return {
        message: 'Verify your email or sign in again before starting a voice call.',
        isPermissionError: false,
        canResetWebViewMic: false,
        errorCategory: 'CallStateError',
      };
    }
    return {
      message:
        'Call could not start because signaling was rejected (the contact may have blocked calls, left this chat, or your session needs a refresh).',
      isPermissionError: false,
      canResetWebViewMic: false,
      errorCategory: 'CallStateError',
    };
  }

  if (
    code === 'unavailable' ||
    code === 'deadline-exceeded' ||
    lower.includes('offline') ||
    lower.includes('network') ||
    lower.includes('failed to get document')
  ) {
    return {
      message: 'Could not reach the call server. Check your internet connection and tap Retry.',
      isPermissionError: false,
      canResetWebViewMic: false,
      errorCategory: 'CallStateError',
    };
  }

  if (phase === 'webrtc_setup') {
    return {
      message: `Could not initialize voice call audio session (${name || 'WebRTC'}). Tap Retry.`,
      isPermissionError: false,
      canResetWebViewMic: false,
      errorCategory: name === 'InvalidStateError' ? 'InvalidStateError' : 'CallStateError',
    };
  }

  if (phase === 'signaling') {
    return {
      message: innerMsg || 'Could not establish call signaling. Check your connection and tap Retry.',
      isPermissionError: false,
      canResetWebViewMic: false,
      errorCategory: 'CallStateError',
    };
  }

  return {
    message: innerMsg || 'Could not establish call connection. Check your network and try again.',
    isPermissionError: false,
    canResetWebViewMic: false,
    errorCategory: 'UnknownError',
  };
}

export function mapCallMediaError(
  err: unknown,
  platform: CallRuntimePlatform = 'web',
  nativeContext?: CallErrorMappingContext
): CallErrorMappingResult {
  const phase = getCallErrorPhase(err);
  if (phase === 'webrtc_setup' || phase === 'signaling') {
    return mapNonMicCallError(err, phase);
  }

  const name =
    err && typeof err === 'object' && 'name' in err ? String((err as { name?: string }).name) : '';
  const code =
    err && typeof err === 'object' && 'code' in err ? String((err as { code?: string }).code) : '';
  const rawMsg = err instanceof Error ? err.message : String(err || '');
  const firestorePayload = parseFirestoreErrorPayload(rawMsg);
  const lower = rawMsg.toLowerCase();

  // Never misclassify Firestore signaling/rules rejections ("Missing or insufficient permissions.")
  // as microphone hardware/WebView/OS permissions.
  if (
    firestorePayload !== null ||
    code === 'permission-denied' ||
    lower.includes('insufficient permissions') ||
    lower.includes('permission-denied') ||
    lower.includes('already ended') ||
    lower.includes('cancelled')
  ) {
    return mapNonMicCallError(err, 'signaling');
  }

  if (code === 'PERMANENTLY_DENIED' || lower.includes('permanently')) {
    return {
      message:
        platform === 'android'
          ? 'Microphone access is permanently disabled. Tap Open App Settings -> Permissions -> Microphone, then retry.'
          : 'Microphone access is blocked. Enable microphone access in system settings and retry.',
      isPermissionError: true,
      isPermanentlyDenied: true,
      errorCategory: 'NotAllowedError',
    };
  }

  if (name === 'SecurityError' || code === 'INSECURE_CONTEXT' || nativeContext?.isSecureContext === false) {
    return {
      message:
        'Microphone access requires a secure context (HTTPS or localhost). Reopen VIBE cleanly and try again.',
      isPermissionError: false,
      isPermanentlyDenied: false,
      errorCategory: 'SecurityError',
    };
  }

  if (
    name === 'NotAllowedError' ||
    name === 'PermissionDeniedError' ||
    code === 'WINDOWS_OS_DENIED' ||
    lower.includes('permission') ||
    lower.includes('not allowed')
  ) {
    if (platform === 'windows' && nativeContext?.windowsWebviewBlocked) {
      return {
        message:
          'Microphone access is blocked in the desktop WebView. Tap "Reset WebView Mic" to clear the cached block, check Windows Privacy Settings, and retry.',
        isPermissionError: true,
        isPermanentlyDenied: true,
        canResetWebViewMic: true,
        errorCategory: 'NotAllowedError',
      };
    }

    if (platform === 'windows' && (nativeContext?.windowsOsMicAllowed === false || code === 'WINDOWS_OS_DENIED')) {
      return {
        message:
          'Microphone access is disabled in Windows Privacy Settings. Enable "Let desktop apps access your microphone", then tap Retry.',
        isPermissionError: true,
        isPermanentlyDenied: true,
        errorCategory: 'NotAllowedError',
      };
    }

    return {
      message:
        platform === 'windows'
          ? 'Microphone access was denied. Enable Microphone in Windows Privacy Settings and WebView permissions, then tap Retry.'
          : 'Microphone access was denied. Allow microphone permission and tap Retry.',
      isPermissionError: true,
      isPermanentlyDenied: false,
      canResetWebViewMic: platform === 'windows',
      errorCategory: 'NotAllowedError',
    };
  }

  if (
    name === 'NotFoundError' ||
    name === 'DevicesNotFoundError' ||
    lower.includes('not found') ||
    lower.includes('no microphone')
  ) {
    return {
      message: 'No microphone was detected on this device. Connect a microphone and try again.',
      isPermissionError: false,
      errorCategory: 'NotFoundError',
    };
  }

  if (name === 'NotReadableError' || name === 'TrackStartError' || lower.includes('in use')) {
    return {
      message: 'Your microphone is currently busy in another app or hardware audio session. Close it and retry.',
      isPermissionError: false,
      errorCategory: 'NotReadableError',
    };
  }

  if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') {
    return {
      message: 'Your microphone does not support the requested audio configuration. Tap Retry to use default audio settings.',
      isPermissionError: false,
      errorCategory: 'OverconstrainedError',
    };
  }

  if (name === 'InvalidStateError') {
    return {
      message: 'Microphone initialization occurred while the audio session or page was in an invalid state. Tap Retry.',
      isPermissionError: false,
      errorCategory: 'InvalidStateError',
    };
  }

  if (lower.includes('blocked')) {
    return {
      message: 'Call could not start because messaging/calling is restricted for this contact.',
      isPermissionError: false,
      errorCategory: 'CallStateError',
    };
  }

  return {
    message: rawMsg || 'Could not establish call connection. Check your network and try again.',
    isPermissionError: false,
    errorCategory: 'UnknownError',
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
