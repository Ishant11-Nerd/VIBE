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

export interface PreservedErrorDetails {
  name: string;
  code: string;
  message: string;
}

export function extractErrorDetails(err: unknown): PreservedErrorDetails {
  const name =
    err && typeof err === 'object' && 'name' in err ? String((err as { name?: unknown }).name || '') : '';
  const code =
    err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code || '') : '';
  const rawMsg = err instanceof Error ? err.message : String(err || '');
  const firestorePayload = parseFirestoreErrorPayload(rawMsg);
  const message = firestorePayload?.error || rawMsg;
  return { name, code, message };
}

export function mapNonMicCallError(
  err: unknown,
  phase: CallFailurePhase = 'unknown'
): CallErrorMappingResult {
  const rawMsg = err instanceof Error ? err.message : String(err || '');
  const firestorePayload = parseFirestoreErrorPayload(rawMsg);
  const { name, code, message: innerMsg } = extractErrorDetails(err);
  const lowerCode = code.toLowerCase();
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
    lowerCode === 'permission-denied' ||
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

  if (lowerCode === 'failed-precondition' || lower.includes('requires an index') || lower.includes('failed-precondition')) {
    return {
      message:
        'Call signaling could not initialize because a required database configuration or index is missing (failed-precondition).',
      isPermissionError: false,
      canResetWebViewMic: false,
      errorCategory: 'CallStateError',
    };
  }

  if (lowerCode === 'not-found' || lower.includes('no document to update') || lower.includes('not-found')) {
    return {
      message: 'This call session was not found or has already ended.',
      isPermissionError: false,
      canResetWebViewMic: false,
      errorCategory: 'CallStateError',
    };
  }

  if (
    lowerCode === 'unavailable' ||
    lowerCode === 'deadline-exceeded' ||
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

  if (firestorePayload !== null) {
    return {
      message: innerMsg || 'Call signaling failed. Please try again.',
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
  const lowerCode = code.toLowerCase();
  const lower = rawMsg.toLowerCase();

  // Never misclassify Firestore signaling/rules rejections ("Missing or insufficient permissions.",
  // failed-precondition, not-found, unavailable) as microphone hardware/WebView/OS permissions.
  if (
    firestorePayload !== null ||
    lowerCode === 'permission-denied' ||
    lowerCode === 'failed-precondition' ||
    lowerCode === 'not-found' ||
    lowerCode === 'unavailable' ||
    lowerCode === 'deadline-exceeded' ||
    lower.includes('insufficient permissions') ||
    lower.includes('permission-denied') ||
    lower.includes('failed-precondition') ||
    lower.includes('requires an index') ||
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

export const CALL_RING_TIMEOUT_MS = 60_000;

export function isCallSessionFresh(
  createdAtMs: number | null | undefined,
  nowMs: number = Date.now(),
  maxAgeMs = CALL_RING_TIMEOUT_MS
): boolean {
  if (!createdAtMs || !Number.isFinite(createdAtMs)) return true;
  const age = nowMs - createdAtMs;
  return age >= -15_000 && age <= maxAgeMs;
}

export interface IncomingCallValidationInput {
  status?: unknown;
  kind?: unknown;
  calleeId?: unknown;
  offer?: { sdp?: unknown } | null;
  createdAtMs?: number | null;
}

export function canAcceptIncomingCallSession(
  call: IncomingCallValidationInput | null | undefined,
  myUid: string | null | undefined,
  nowMs: number = Date.now(),
  maxAgeMs: number = CALL_RING_TIMEOUT_MS
): { ok: true } | { ok: false; reason: 'invalid_session' | 'expired' | 'missing_offer' } {
  if (!call || !myUid) {
    return { ok: false, reason: 'invalid_session' };
  }
  if (call.kind !== 'voice' || call.status !== 'ringing') {
    return { ok: false, reason: 'invalid_session' };
  }
  if (typeof call.calleeId === 'string' && call.calleeId && call.calleeId !== myUid) {
    return { ok: false, reason: 'invalid_session' };
  }
  if (!isCallSessionFresh(call.createdAtMs, nowMs, maxAgeMs)) {
    return { ok: false, reason: 'expired' };
  }
  const sdp = typeof call.offer?.sdp === 'string' ? call.offer.sdp.trim() : '';
  if (!sdp) {
    return { ok: false, reason: 'missing_offer' };
  }
  return { ok: true };
}

export function shouldRunAndroidCallFgs(params: {
  isNativeAndroid: boolean;
  micPermissionReady: boolean;
  callAudioActive: boolean;
  stage: string;
}): boolean {
  if (!params.isNativeAndroid || !params.micPermissionReady || !params.callAudioActive) {
    return false;
  }
  return (
    params.stage === 'ringing' ||
    params.stage === 'connecting' ||
    params.stage === 'connected' ||
    params.stage === 'reconnecting'
  );
}

export function shouldInitCallSession(prevInitKey: string | null, nextInitKey: string): boolean {
  if (!nextInitKey) return false;
  return prevInitKey !== nextInitKey;
}

export interface CallAudioLifecycleAdapters {
  isNativeAndroid: () => boolean;
  enterCallAudioRoute: (speakerOn: boolean) => void;
  setCallSpeakerRoute: (speakerOn: boolean) => void;
  exitCallAudioRoute: () => void;
  setForegroundService: (active: boolean, peerName: string) => void;
}

export interface CallAudioLifecycleManager {
  activateBeforeCapture: (speakerOn: boolean, peerName: string) => void;
  updateSpeakerRoute: (speakerOn: boolean) => void;
  deactivate: () => void;
  isAudioActive: () => boolean;
  isForegroundServiceActive: () => boolean;
}

/**
 * Coordinates call audio mode & foreground service activation once per session,
 * keeps speaker toggling isolated from mode/focus teardown, and runs cleanup once.
 */
export function createCallAudioLifecycleManager(
  adapters: CallAudioLifecycleAdapters
): CallAudioLifecycleManager {
  let audioActive = false;
  let fgsActive = false;

  return {
    activateBeforeCapture(speakerOn: boolean, peerName: string) {
      const nativeAndroid = adapters.isNativeAndroid();
      if (nativeAndroid && !fgsActive) {
        try {
          adapters.setForegroundService(true, peerName);
          fgsActive = true;
        } catch {
          fgsActive = false;
        }
      }
      if (!audioActive) {
        audioActive = true;
        if (nativeAndroid) {
          adapters.enterCallAudioRoute(speakerOn);
        }
      }
    },
    updateSpeakerRoute(speakerOn: boolean) {
      if (!audioActive || !adapters.isNativeAndroid()) {
        return;
      }
      adapters.setCallSpeakerRoute(speakerOn);
    },
    deactivate() {
      const nativeAndroid = adapters.isNativeAndroid();
      if (fgsActive) {
        fgsActive = false;
        if (nativeAndroid) {
          try {
            adapters.setForegroundService(false, '');
          } catch {
            // Ignore service stop error
          }
        }
      }
      if (audioActive) {
        audioActive = false;
        if (nativeAndroid) {
          try {
            adapters.exitCallAudioRoute();
          } catch {
            // Ignore audio route reset error
          }
        }
      }
    },
    isAudioActive: () => audioActive,
    isForegroundServiceActive: () => fgsActive,
  };
}

export interface FailedCallControllerLike {
  hasTurn?: boolean;
  cleanup: (deleteRemoteCandidates?: boolean) => void;
}

export interface FailedCallCleanupParams {
  controller: FailedCallControllerLike | null;
  audioLifecycle: Pick<CallAudioLifecycleManager, 'deactivate'>;
  releaseConsent?: () => void;
  reason: 'ice_failed' | 'reconnect_timeout';
}

export function cleanupFailedCallSession(params: FailedCallCleanupParams): {
  nextController: null;
  errorMessage: string;
} {
  const hasTurn = Boolean(params.controller?.hasTurn);
  try {
    params.controller?.cleanup(false);
  } catch {
    // Ignore cleanup errors on already-closed peer connection
  }
  try {
    params.audioLifecycle.deactivate();
  } catch {
    // Ignore audio lifecycle deactivation errors
  }
  try {
    params.releaseConsent?.();
  } catch {
    // Ignore consent reset errors
  }
  const errorMessage =
    params.reason === 'reconnect_timeout'
      ? hasTurn
        ? 'Connection lost due to network interruption. Tap Retry to call again.'
        : 'Connection dropped across different networks. A TURN relay server may be required for this network.'
      : hasTurn
        ? 'Peer connection failed. Check your internet connection and tap Retry.'
        : 'Direct connection failed across firewalls or mobile networks. Configure a TURN server for relay support or tap Retry.';

  return {
    nextController: null,
    errorMessage,
  };
}
