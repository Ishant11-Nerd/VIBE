import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { detectRuntimePlatform } from './appVersion';
import {
  buildIceServers,
  CallRuntimePlatform,
  extractErrorDetails,
  mapCallMediaError,
  MicrophoneDiagnostics,
  sanitizeCallAvatarUrl,
  serializeIceCandidate,
  tagCallPhaseError,
} from './callUtils';
import {
  auth,
  db,
  firebaseProjectConfig,
  handleFirestoreError,
  OperationType,
} from './firebase';
import {
  trackFirestoreRead,
  trackListenerCreated,
  trackListenerRemoved,
} from './firestoreDiagnostics';
import { closePendingNotificationChimes } from './media';
import {
  getAndroidCallAudioDiagnostics,
  isNativeAndroidApp,
  requestAndroidCallMicPermission,
} from './nativeAuth';
import {
  confirmWindowsMicConsent,
  getWindowsMicPermissionDiagnostics,
} from './notifications';

export type CallProgressStatus =
  | 'ringing'
  | 'active'
  | 'ended'
  | 'declined'
  | 'missed'
  | 'reconnecting'
  | 'failed';

export interface WebRTCController {
  pc: RTCPeerConnection;
  localStream: MediaStream;
  remoteStream: MediaStream;
  callId: string;
  hasTurn: boolean;
  restartIce: () => Promise<void>;
  cleanup: (deleteRemoteCandidates?: boolean) => void;
}

export interface AcquireMicOptions {
  withConsent?: boolean;
  signal?: AbortSignal;
}

export interface MicrophoneDiagnosticResult {
  ok: boolean;
  summary: string;
  actionHint?: string;
  isPermissionError: boolean;
  isPermanentlyDenied?: boolean;
  canResetWebViewMic: boolean;
  canOpenSettings: boolean;
  diagnostics: MicrophoneDiagnostics;
}

const DEFAULT_AUDIO_CONSTRAINTS: MediaTrackConstraints = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
};

let mediaAcquisitionMutexTail: Promise<void> = Promise.resolve();

export async function runWithMediaAcquisitionMutex<T>(task: () => Promise<T>): Promise<T> {
  const prev = mediaAcquisitionMutexTail;
  let release!: () => void;
  mediaAcquisitionMutexTail = new Promise<void>((resolve) => {
    release = resolve;
  });
  await prev;
  try {
    return await task();
  } finally {
    release();
  }
}

export function stopMediaStreamSafely(stream: MediaStream | null | undefined): boolean {
  if (!stream) return true;
  try {
    stream.getTracks().forEach((track) => {
      track.onended = null;
      if (track.readyState !== 'ended') {
        track.stop();
      }
    });
    return stream.getTracks().every((track) => track.readyState === 'ended');
  } catch {
    return false;
  }
}

function createAbortError(): Error {
  return Object.assign(new Error('Call setup cancelled.'), { name: 'AbortError' });
}

export function preserveFirestoreCallError(
  err: unknown,
  operationType: OperationType,
  path: string
): Error {
  const details = extractErrorDetails(err);
  const info = handleFirestoreError(err, operationType, path, false);
  const wrapped = new Error(JSON.stringify(info)) as Error & { code?: string };
  if (details.code) {
    wrapped.code = details.code;
  }
  if (details.name) {
    wrapped.name = details.name;
  }
  return wrapped;
}

export function logSanitizedCallDiagnostic(params: {
  callId: string;
  phase: string;
  err: unknown;
  path?: string;
}): void {
  const details = extractErrorDetails(params.err);
  console.error('[VIBE Call Diagnostic]', {
    callId: params.callId,
    phase: params.phase,
    platform: detectRuntimePlatform(),
    code: details.code || undefined,
    name: details.name || undefined,
    message: details.message.slice(0, 240),
    path: params.path || undefined,
  });
}

export async function releaseWindowsCallMicConsent(): Promise<void> {
  if (detectRuntimePlatform() === 'windows') {
    await confirmWindowsMicConsent(false);
  }
}

export async function collectMicrophoneDiagnostics(
  platformOverride?: CallRuntimePlatform,
  err?: unknown,
  requestedConstraints = 'audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}'
): Promise<MicrophoneDiagnostics> {
  const platform: CallRuntimePlatform = platformOverride || detectRuntimePlatform();
  const win = typeof window !== 'undefined' ? window : undefined;
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  const hasMediaDevices = Boolean(nav && nav.mediaDevices);
  const hasGetUserMedia = Boolean(
    nav && nav.mediaDevices && typeof nav.mediaDevices.getUserMedia === 'function'
  );
  const isSecureContext = win ? Boolean(win.isSecureContext) : true;

  let permissionsApiState: MicrophoneDiagnostics['permissionsApiState'] = 'unsupported';
  try {
    if (nav?.permissions && typeof nav.permissions.query === 'function') {
      const status = await nav.permissions.query({ name: 'microphone' as PermissionName });
      if (status?.state === 'granted' || status?.state === 'denied' || status?.state === 'prompt') {
        permissionsApiState = status.state;
      }
    }
  } catch {
    permissionsApiState = 'error';
  }

  let audioInputCount: number | null = null;
  try {
    if (nav?.mediaDevices && typeof nav.mediaDevices.enumerateDevices === 'function') {
      const devices = await nav.mediaDevices.enumerateDevices();
      if (Array.isArray(devices)) {
        audioInputCount = devices.filter((d) => d.kind === 'audioinput').length;
      }
    }
  } catch {
    audioInputCount = null;
  }

  const diag: MicrophoneDiagnostics = {
    platform,
    isSecureContext,
    origin: win?.location?.origin || 'unknown',
    userAgent: nav?.userAgent ? nav.userAgent.slice(0, 180) : 'unknown',
    hasMediaDevices,
    hasGetUserMedia,
    permissionsApiState,
    audioInputCount,
    requestedConstraints,
  };

  if (err !== undefined && err !== null) {
    diag.errorName =
      err && typeof err === 'object' && 'name' in err
        ? String((err as { name?: string }).name)
        : err instanceof Error
          ? err.name
          : 'Error';
    diag.errorMessage = err instanceof Error ? err.message : String(err);
  }

  if (platform === 'android' || isNativeAndroidApp()) {
    const androidDiag = getAndroidCallAudioDiagnostics();
    if (androidDiag) {
      diag.androidPermissionStatus = androidDiag.micPermissionStatus;
      diag.androidHasMicHardware = androidDiag.hasMicrophoneHardware;
      diag.androidSdkInt = androidDiag.sdkInt;
      diag.androidAudioMode = androidDiag.audioMode;
    }
  }

  if (platform === 'windows') {
    const winDiag = await getWindowsMicPermissionDiagnostics();
    if (winDiag) {
      diag.windowsOsMicAllowed = winDiag.osMicAllowed;
      diag.windowsOsPrivacyStatus = winDiag.osPrivacyStatus;
      diag.windowsOsDenySource = winDiag.osDenySource;
      diag.windowsWebviewSetting = winDiag.webviewSetting;
      diag.windowsWebviewBlocked = winDiag.webviewBlocked;
    }
  }

  return diag;
}

export async function acquireVoiceCallMedia(options: AcquireMicOptions = {}): Promise<MediaStream> {
  return runWithMediaAcquisitionMutex(async () => {
    if (options.signal?.aborted) {
      throw createAbortError();
    }

    const platform = detectRuntimePlatform();
    const isSecure = typeof window === 'undefined' ? true : Boolean(window.isSecureContext);
    if (!isSecure && (typeof navigator === 'undefined' || !navigator.mediaDevices)) {
      throw Object.assign(
        new Error('Microphone access requires a secure HTTPS or localhost origin.'),
        { name: 'SecurityError', code: 'INSECURE_CONTEXT' }
      );
    }

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      throw Object.assign(
        new Error('Voice calling is not supported on this browser or WebView.'),
        { name: 'NotSupportedError' }
      );
    }

    let enabledWindowsConsent = false;
    if (platform === 'windows') {
      const winDiag = await getWindowsMicPermissionDiagnostics();
      if (winDiag && winDiag.osMicAllowed === false) {
        await confirmWindowsMicConsent(false);
        throw Object.assign(
          new Error('Microphone access is disabled in Windows Privacy Settings.'),
          { name: 'NotAllowedError', code: 'WINDOWS_OS_DENIED' }
        );
      }
      if (options.withConsent) {
        await confirmWindowsMicConsent(true);
        enabledWindowsConsent = true;
      }
    }

    try {
      if (options.signal?.aborted) {
        throw createAbortError();
      }

      // Ensure any ringing/notification chime AudioContext is closed before capture starts
      await closePendingNotificationChimes();

      if (options.signal?.aborted) {
        throw createAbortError();
      }

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: DEFAULT_AUDIO_CONSTRAINTS,
          video: false,
        });
      } catch (err) {
        const errName =
          err && typeof err === 'object' && 'name' in err ? String((err as { name?: string }).name) : '';
        if (errName === 'OverconstrainedError' || errName === 'ConstraintNotSatisfiedError') {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: true,
            video: false,
          });
        } else {
          throw err;
        }
      }

      if (options.signal?.aborted) {
        stopMediaStreamSafely(stream);
        throw createAbortError();
      }

      const audioTracks = stream.getAudioTracks();
      const hasLiveTrack = audioTracks.some((t) => t.readyState === 'live');
      if (audioTracks.length === 0 || !hasLiveTrack) {
        stopMediaStreamSafely(stream);
        throw Object.assign(new Error('No active microphone audio track could be initialized.'), {
          name: 'NotReadableError',
        });
      }

      audioTracks.forEach((t) => {
        t.enabled = true;
      });

      return stream;
    } catch (err) {
      if (enabledWindowsConsent) {
        await confirmWindowsMicConsent(false);
      }
      throw err;
    }
  });
}

export async function runMicrophoneDiagnosticTest(): Promise<MicrophoneDiagnosticResult> {
  const platform = detectRuntimePlatform();
  let stream: MediaStream | null = null;
  let capturedErr: unknown = null;

  try {
    if (platform === 'android' || isNativeAndroidApp()) {
      const perm = await requestAndroidCallMicPermission();
      if (!perm.granted) {
        throw Object.assign(
          new Error(
            perm.permanentlyDenied
              ? 'Microphone permission permanently denied.'
              : 'Microphone permission is required for voice calls.'
          ),
          {
            name: 'NotAllowedError',
            code: perm.permanentlyDenied ? 'PERMANENTLY_DENIED' : 'DENIED',
          }
        );
      }
    }

    stream = await acquireVoiceCallMedia({ withConsent: true });
    const tracks = stream.getAudioTracks();
    const liveTracks = tracks.filter((t) => t.readyState === 'live');
    if (liveTracks.length === 0) {
      throw Object.assign(new Error('Microphone stream returned no live audio tracks.'), {
        name: 'NotReadableError',
      });
    }

    const trackLabels = liveTracks.map((t) => (t.label || 'Default Microphone').slice(0, 80));
    const stopped = stopMediaStreamSafely(stream);
    stream = null;

    const diag = await collectMicrophoneDiagnostics(platform);
    diag.trackCount = tracks.length;
    diag.liveTrackCount = liveTracks.length;
    diag.trackLabels = trackLabels;
    diag.streamStoppedCleanly = stopped;

    return {
      ok: true,
      summary: `Microphone ready (${liveTracks.length} live audio track${liveTracks.length === 1 ? '' : 's'} detected and released cleanly).`,
      isPermissionError: false,
      canResetWebViewMic: false,
      canOpenSettings: false,
      diagnostics: diag,
    };
  } catch (err) {
    capturedErr = err;
    const diag = await collectMicrophoneDiagnostics(platform, err);
    diag.streamStoppedCleanly = stopMediaStreamSafely(stream);
    const mapped = mapCallMediaError(err, platform, {
      windowsWebviewBlocked: diag.windowsWebviewBlocked,
      windowsOsMicAllowed: diag.windowsOsMicAllowed,
      isSecureContext: diag.isSecureContext,
    });

    return {
      ok: false,
      summary: mapped.message,
      actionHint: mapped.canResetWebViewMic
        ? 'Use Reset WebView Mic or Open Windows Mic Settings, then re-test.'
        : mapped.isPermissionError
          ? 'Grant microphone permission in device settings, then re-test.'
          : undefined,
      isPermissionError: mapped.isPermissionError,
      isPermanentlyDenied: mapped.isPermanentlyDenied,
      canResetWebViewMic: Boolean(mapped.canResetWebViewMic),
      canOpenSettings:
        mapped.isPermissionError && (platform === 'android' || platform === 'windows'),
      diagnostics: diag,
    };
  } finally {
    if (stream) {
      stopMediaStreamSafely(stream);
    }
    if (capturedErr) {
      // Ensure failed diagnostic test never leaves orphaned Windows consent flags
      if (platform === 'windows') {
        void confirmWindowsMicConsent(false);
      }
    }
  }
}

async function deleteCallCandidates(callId: string): Promise<void> {
  try {
    const snap = await getDocs(query(collection(db, 'calls', callId, 'candidates'), limit(100)));
    trackFirestoreRead('call_candidates', snap.size, `calls/${callId}/candidates:cleanup`);
    if (snap.empty) return;
    await Promise.allSettled(snap.docs.map((d) => deleteDoc(d.ref)));
  } catch {
    // Best-effort post-call candidate cleanup
  }
}

export function endCallKeepalive(
  callId: string,
  finalStatus: 'ended' | 'declined' | 'missed',
  idToken: string | null
): void {
  if (!callId || !idToken || typeof fetch !== 'function') return;
  const projectId = firebaseProjectConfig.projectId;
  const databaseId = firebaseProjectConfig.firestoreDatabaseId || '(default)';
  if (!projectId) return;

  const endpoint = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/${encodeURIComponent(databaseId)}/documents:commit`;
  const docPath = `projects/${projectId}/databases/${databaseId}/documents/calls/${callId}`;

  try {
    void fetch(endpoint, {
      method: 'POST',
      keepalive: true,
      headers: {
        Authorization: `Bearer ${idToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        writes: [
          {
            update: {
              name: docPath,
              fields: {
                status: { stringValue: finalStatus },
              },
            },
            updateMask: { fieldPaths: ['status'] },
            updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
          },
        ],
      }),
    }).catch(() => {});
  } catch {
    // Best-effort keepalive
  }
}

export async function startOutgoingCall(params: {
  callId: string;
  conversationId: string;
  callerId: string;
  calleeId: string;
  callerName: string;
  callerPhotoURL: string;
  calleeName: string;
  signal?: AbortSignal;
  onRemoteStream: (stream: MediaStream) => void;
  onConnectionState: (state: RTCPeerConnectionState, iceState: RTCIceConnectionState) => void;
  onStatusChange: (status: CallProgressStatus) => void;
  onLocalTrackEnded?: () => void;
  onSignalingError?: (err: unknown) => void;
}): Promise<WebRTCController> {
  if (params.signal?.aborted) {
    throw createAbortError();
  }

  const { config: iceConfig, hasTurn } = buildIceServers();
  let localStream: MediaStream;
  try {
    localStream = await acquireVoiceCallMedia({
      withConsent: true,
      signal: params.signal,
    });
  } catch (err) {
    throw tagCallPhaseError(err, 'mic_capture');
  }

  if (params.signal?.aborted) {
    stopMediaStreamSafely(localStream);
    throw createAbortError();
  }

  const remoteStream = new MediaStream();
  let pc: RTCPeerConnection;
  try {
    pc = new RTCPeerConnection(iceConfig);
  } catch (err) {
    stopMediaStreamSafely(localStream);
    throw tagCallPhaseError(err, 'webrtc_setup');
  }
  let cleanedUp = false;
  let remoteDescSet = false;
  let lastAnswerSdp = '';
  let iceRestarting = false;
  let iceRestartCooldownTimer: ReturnType<typeof setTimeout> | null = null;
  const pendingCandidates: RTCIceCandidateInit[] = [];
  const processedCandidateIds = new Set<string>();

  try {
    localStream.getAudioTracks().forEach((track) => {
      track.onended = () => {
        if (!cleanedUp) {
          params.onLocalTrackEnded?.();
        }
      };
      pc.addTrack(track, localStream);
    });
  } catch (err) {
    stopMediaStreamSafely(localStream);
    try {
      pc.close();
    } catch {
      // ignore
    }
    throw tagCallPhaseError(err, 'webrtc_setup');
  }

  pc.ontrack = (event) => {
    const incomingTracks =
      event.streams[0]?.getTracks().length ? event.streams[0].getTracks() : [event.track];
    incomingTracks.forEach((track) => {
      if (track.kind === 'audio' && !remoteStream.getTracks().some((t) => t.id === track.id)) {
        remoteStream.addTrack(track);
      }
    });
    params.onRemoteStream(remoteStream);
  };

  const notifyConnState = () => {
    if (!cleanedUp) {
      params.onConnectionState(pc.connectionState, pc.iceConnectionState);
    }
  };
  pc.onconnectionstatechange = notifyConnState;
  pc.oniceconnectionstatechange = notifyConnState;

  const callRef = doc(db, 'calls', params.callId);
  const candidatesRef = collection(db, 'calls', params.callId, 'candidates');

  let signalingReady = false;
  const localBufferedCandidates: RTCIceCandidate[] = [];

  const sendLocalCandidate = async (candidate: RTCIceCandidate) => {
    if (cleanedUp) return;
    const candidatePath = `calls/${params.callId}/candidates`;
    try {
      await addDoc(candidatesRef, {
        senderId: params.callerId,
        candidate: serializeIceCandidate(candidate),
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      const wrapped = preserveFirestoreCallError(err, OperationType.CREATE, candidatePath);
      logSanitizedCallDiagnostic({
        callId: params.callId,
        phase: 'signaling',
        err: wrapped,
        path: candidatePath,
      });
      const code = (wrapped as { code?: string }).code || '';
      if (!cleanedUp && (code === 'permission-denied' || code === 'failed-precondition' || code === 'not-found')) {
        params.onSignalingError?.(tagCallPhaseError(wrapped, 'signaling'));
      }
    }
  };

  pc.onicecandidate = (event) => {
    if (!event.candidate || cleanedUp) return;
    if (!signalingReady) {
      localBufferedCandidates.push(event.candidate);
      return;
    }
    void sendLocalCandidate(event.candidate);
  };

  let offerDescription: RTCSessionDescriptionInit;
  try {
    offerDescription = await pc.createOffer({
      offerToReceiveAudio: true,
      offerToReceiveVideo: false,
    });
    await pc.setLocalDescription(offerDescription);
  } catch (err) {
    stopMediaStreamSafely(localStream);
    try {
      pc.close();
    } catch {
      // ignore
    }
    throw tagCallPhaseError(err, 'webrtc_setup');
  }

  if (params.signal?.aborted) {
    stopMediaStreamSafely(localStream);
    pc.close();
    throw createAbortError();
  }

  try {
    const safeCallerName = String(params.callerName || '').trim().slice(0, 60) || 'VIBE User';
    const safeCalleeName = String(params.calleeName || '').trim().slice(0, 60) || 'VIBE Friend';
    const safeCallerPhotoURL = sanitizeCallAvatarUrl(params.callerPhotoURL, 1000);
    const safeOfferSdp = String(offerDescription.sdp || '').slice(0, 25000);
    if (!safeOfferSdp) {
      throw new Error('Generated call offer was empty.');
    }

    await setDoc(callRef, {
      conversationId: params.conversationId,
      callerId: params.callerId,
      calleeId: params.calleeId,
      callerName: safeCallerName,
      callerPhotoURL: safeCallerPhotoURL,
      calleeName: safeCalleeName,
      kind: 'voice',
      status: 'ringing',
      offer: {
        type: 'offer',
        sdp: safeOfferSdp,
      },
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    signalingReady = true;
    while (localBufferedCandidates.length > 0) {
      const queued = localBufferedCandidates.shift();
      if (queued) void sendLocalCandidate(queued);
    }
  } catch (err) {
    stopMediaStreamSafely(localStream);
    pc.close();
    const callPath = `calls/${params.callId}`;
    const wrappedErr = preserveFirestoreCallError(err, OperationType.CREATE, callPath);
    logSanitizedCallDiagnostic({
      callId: params.callId,
      phase: 'signaling',
      err: wrappedErr,
      path: callPath,
    });
    throw tagCallPhaseError(wrappedErr, 'signaling');
  }

  const flushPendingRemoteCandidates = async () => {
    while (pendingCandidates.length > 0 && remoteDescSet && !cleanedUp) {
      const next = pendingCandidates.shift();
      if (!next) continue;
      try {
        await pc.addIceCandidate(new RTCIceCandidate(next));
      } catch {
        // Ignore stale candidate
      }
    }
  };

  const outgoingCallLsnId = trackListenerCreated('calls', `calls/${params.callId}`);
  const unsubCall = onSnapshot(
    callRef,
    async (snap) => {
      trackFirestoreRead('calls', snap.exists() ? 1 : 0, `calls/${params.callId}`);
      if (cleanedUp) return;
      const data = snap.data();
      if (!data) {
        params.onStatusChange('ended');
        return;
      }
      if (data.status) {
        params.onStatusChange(data.status as CallProgressStatus);
      }
      if (data.answer?.sdp && data.answer.sdp !== lastAnswerSdp && pc.signalingState !== 'closed') {
        lastAnswerSdp = data.answer.sdp;
        try {
          await pc.setRemoteDescription(new RTCSessionDescription(data.answer));
          remoteDescSet = true;
          iceRestarting = false;
          if (iceRestartCooldownTimer) {
            clearTimeout(iceRestartCooldownTimer);
            iceRestartCooldownTimer = null;
          }
          await flushPendingRemoteCandidates();
        } catch {
          // Ignore duplicate remote description errors
        }
      }
    },
    (err) => {
      const callPath = `calls/${params.callId}`;
      const wrapped = preserveFirestoreCallError(err, OperationType.GET, callPath);
      logSanitizedCallDiagnostic({
        callId: params.callId,
        phase: 'signaling',
        err: wrapped,
        path: callPath,
      });
      if (!cleanedUp) {
        params.onSignalingError?.(tagCallPhaseError(wrapped, 'signaling'));
      }
    }
  );

  const outgoingCandidatesLsnId = trackListenerCreated(
    'call_candidates',
    `calls/${params.callId}/candidates`
  );
  const unsubCandidates = onSnapshot(
    query(candidatesRef, orderBy('createdAt', 'asc'), limit(100)),
    (snapshot) => {
      const changed = snapshot.docChanges().length;
      if (changed > 0) {
        trackFirestoreRead('call_candidates', changed, `calls/${params.callId}/candidates`);
      }
      if (cleanedUp) return;
      snapshot.docChanges().forEach((change) => {
        if (change.type !== 'added') return;
        if (processedCandidateIds.has(change.doc.id)) return;
        processedCandidateIds.add(change.doc.id);

        const data = change.doc.data();
        if (!data || data.senderId === params.callerId) return;
        const candObj = data.candidate as RTCIceCandidateInit | undefined;
        if (!candObj || typeof candObj.candidate !== 'string') return;

        if (!remoteDescSet || !pc.remoteDescription) {
          pendingCandidates.push(candObj);
        } else {
          void pc.addIceCandidate(new RTCIceCandidate(candObj)).catch(() => {});
        }
      });
    },
    (err) => {
      const candidatesPath = `calls/${params.callId}/candidates`;
      const wrapped = preserveFirestoreCallError(err, OperationType.LIST, candidatesPath);
      logSanitizedCallDiagnostic({
        callId: params.callId,
        phase: 'signaling',
        err: wrapped,
        path: candidatesPath,
      });
      if (!cleanedUp) {
        params.onSignalingError?.(tagCallPhaseError(wrapped, 'signaling'));
      }
    }
  );

  const restartIce = async () => {
    if (cleanedUp || iceRestarting || pc.signalingState === 'closed') return;
    // Verify live local audio track remains attached across renegotiation
    const hasLiveAudioSender = pc
      .getSenders()
      .some((s) => s.track?.kind === 'audio' && s.track.readyState === 'live');
    if (!hasLiveAudioSender) {
      params.onLocalTrackEnded?.();
      return;
    }
    iceRestarting = true;
    if (iceRestartCooldownTimer) clearTimeout(iceRestartCooldownTimer);
    iceRestartCooldownTimer = setTimeout(() => {
      iceRestarting = false;
      iceRestartCooldownTimer = null;
    }, 6000);
    try {
      const restartOffer = await pc.createOffer({ iceRestart: true });
      await pc.setLocalDescription(restartOffer);
      await updateDoc(callRef, {
        offer: {
          type: 'offer',
          sdp: restartOffer.sdp || '',
        },
        updatedAt: serverTimestamp(),
      });
    } catch {
      iceRestarting = false;
      if (iceRestartCooldownTimer) {
        clearTimeout(iceRestartCooldownTimer);
        iceRestartCooldownTimer = null;
      }
    }
  };

  const cleanup = (deleteRemoteCandidates = false) => {
    if (cleanedUp) return;
    cleanedUp = true;
    if (iceRestartCooldownTimer) {
      clearTimeout(iceRestartCooldownTimer);
      iceRestartCooldownTimer = null;
    }
    unsubCall();
    trackListenerRemoved(outgoingCallLsnId);
    unsubCandidates();
    trackListenerRemoved(outgoingCandidatesLsnId);
    localStream.getTracks().forEach((t) => {
      t.onended = null;
      t.stop();
    });
    remoteStream.getTracks().forEach((t) => t.stop());
    try {
      pc.close();
    } catch {
      // Ignore close error
    }
    if (deleteRemoteCandidates) {
      void deleteCallCandidates(params.callId);
    }
  };

  return {
    pc,
    localStream,
    remoteStream,
    callId: params.callId,
    hasTurn,
    restartIce,
    cleanup,
  };
}

export async function answerIncomingCall(params: {
  callId: string;
  calleeId: string;
  offer: { type: RTCSdpType; sdp: string };
  signal?: AbortSignal;
  onRemoteStream: (stream: MediaStream) => void;
  onConnectionState: (state: RTCPeerConnectionState, iceState: RTCIceConnectionState) => void;
  onStatusChange: (status: CallProgressStatus) => void;
  onLocalTrackEnded?: () => void;
  onSignalingError?: (err: unknown) => void;
}): Promise<WebRTCController> {
  if (params.signal?.aborted) {
    throw createAbortError();
  }

  const { config: iceConfig, hasTurn } = buildIceServers();
  let localStream: MediaStream;
  try {
    localStream = await acquireVoiceCallMedia({
      withConsent: true,
      signal: params.signal,
    });
  } catch (err) {
    throw tagCallPhaseError(err, 'mic_capture');
  }

  if (params.signal?.aborted) {
    stopMediaStreamSafely(localStream);
    throw createAbortError();
  }

  const remoteStream = new MediaStream();
  let pc: RTCPeerConnection;
  try {
    pc = new RTCPeerConnection(iceConfig);
  } catch (err) {
    stopMediaStreamSafely(localStream);
    throw tagCallPhaseError(err, 'webrtc_setup');
  }
  let cleanedUp = false;
  let remoteDescSet = false;
  let lastOfferSdp = params.offer.sdp || '';
  const pendingCandidates: RTCIceCandidateInit[] = [];
  const processedCandidateIds = new Set<string>();

  try {
    localStream.getAudioTracks().forEach((track) => {
      track.onended = () => {
        if (!cleanedUp) {
          params.onLocalTrackEnded?.();
        }
      };
      pc.addTrack(track, localStream);
    });
  } catch (err) {
    stopMediaStreamSafely(localStream);
    try {
      pc.close();
    } catch {
      // ignore
    }
    throw tagCallPhaseError(err, 'webrtc_setup');
  }

  pc.ontrack = (event) => {
    const incomingTracks =
      event.streams[0]?.getTracks().length ? event.streams[0].getTracks() : [event.track];
    incomingTracks.forEach((track) => {
      if (track.kind === 'audio' && !remoteStream.getTracks().some((t) => t.id === track.id)) {
        remoteStream.addTrack(track);
      }
    });
    params.onRemoteStream(remoteStream);
  };

  const notifyConnState = () => {
    if (!cleanedUp) {
      params.onConnectionState(pc.connectionState, pc.iceConnectionState);
    }
  };
  pc.onconnectionstatechange = notifyConnState;
  pc.oniceconnectionstatechange = notifyConnState;

  const callRef = doc(db, 'calls', params.callId);
  const candidatesRef = collection(db, 'calls', params.callId, 'candidates');

  let answerPublished = false;
  const localBufferedCandidates: RTCIceCandidate[] = [];

  const sendLocalCandidate = async (candidate: RTCIceCandidate) => {
    if (cleanedUp) return;
    const candidatePath = `calls/${params.callId}/candidates`;
    try {
      await addDoc(candidatesRef, {
        senderId: params.calleeId,
        candidate: serializeIceCandidate(candidate),
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      const wrapped = preserveFirestoreCallError(err, OperationType.CREATE, candidatePath);
      logSanitizedCallDiagnostic({
        callId: params.callId,
        phase: 'signaling',
        err: wrapped,
        path: candidatePath,
      });
      const code = (wrapped as { code?: string }).code || '';
      if (!cleanedUp && (code === 'permission-denied' || code === 'failed-precondition' || code === 'not-found')) {
        params.onSignalingError?.(tagCallPhaseError(wrapped, 'signaling'));
      }
    }
  };

  pc.onicecandidate = (event) => {
    if (!event.candidate || cleanedUp) return;
    if (!answerPublished) {
      localBufferedCandidates.push(event.candidate);
      return;
    }
    void sendLocalCandidate(event.candidate);
  };

  let answerDescription: RTCSessionDescriptionInit;
  try {
    await pc.setRemoteDescription(new RTCSessionDescription(params.offer));
    remoteDescSet = true;

    answerDescription = await pc.createAnswer();
    await pc.setLocalDescription(answerDescription);
  } catch (err) {
    stopMediaStreamSafely(localStream);
    try {
      pc.close();
    } catch {
      // ignore
    }
    throw tagCallPhaseError(err, 'webrtc_setup');
  }

  if (params.signal?.aborted) {
    stopMediaStreamSafely(localStream);
    pc.close();
    throw createAbortError();
  }

  try {
    const safeAnswerSdp = String(answerDescription.sdp || '').slice(0, 25000);
    if (!safeAnswerSdp) {
      throw new Error('Generated call answer was empty.');
    }
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(callRef);
      trackFirestoreRead('calls', snap.exists() ? 1 : 0, `calls/${params.callId}:tx`);
      if (!snap.exists()) {
        throw new Error('This call has already ended.');
      }
      const callData = snap.data();
      if (callData.status !== 'ringing') {
        throw new Error('This call has already ended or was cancelled.');
      }
      if (callData.calleeId !== params.calleeId || callData.kind !== 'voice') {
        throw new Error('Call session is no longer valid.');
      }
      tx.update(callRef, {
        status: 'active',
        answer: {
          type: 'answer',
          sdp: safeAnswerSdp,
        },
        updatedAt: serverTimestamp(),
      });
    });
    answerPublished = true;
    while (localBufferedCandidates.length > 0) {
      const queued = localBufferedCandidates.shift();
      if (queued) void sendLocalCandidate(queued);
    }
  } catch (err) {
    stopMediaStreamSafely(localStream);
    pc.close();
    if (
      err instanceof Error &&
      (err.message.includes('already ended') ||
        err.message.includes('cancelled') ||
        err.message.includes('no longer valid'))
    ) {
      logSanitizedCallDiagnostic({
        callId: params.callId,
        phase: 'signaling',
        err,
        path: `calls/${params.callId}`,
      });
      throw tagCallPhaseError(err, 'signaling');
    }
    const callPath = `calls/${params.callId}`;
    const wrappedErr = preserveFirestoreCallError(err, OperationType.UPDATE, callPath);
    logSanitizedCallDiagnostic({
      callId: params.callId,
      phase: 'signaling',
      err: wrappedErr,
      path: callPath,
    });
    throw tagCallPhaseError(wrappedErr, 'signaling');
  }

  const flushPendingRemoteCandidates = async () => {
    while (pendingCandidates.length > 0 && remoteDescSet && !cleanedUp) {
      const next = pendingCandidates.shift();
      if (!next) continue;
      try {
        await pc.addIceCandidate(new RTCIceCandidate(next));
      } catch {
        // Ignore stale candidate
      }
    }
  };

  const incomingCallLsnId = trackListenerCreated('calls', `calls/${params.callId}`);
  const unsubCall = onSnapshot(
    callRef,
    async (snap) => {
      trackFirestoreRead('calls', snap.exists() ? 1 : 0, `calls/${params.callId}`);
      if (cleanedUp) return;
      const data = snap.data();
      if (!data) {
        params.onStatusChange('ended');
        return;
      }
      if (data.status) {
        params.onStatusChange(data.status as CallProgressStatus);
      }
      // Handle ICE-restart re-offer sent by caller during network drop
      if (
        data.status === 'active' &&
        data.offer?.sdp &&
        data.offer.sdp !== lastOfferSdp &&
        pc.signalingState !== 'closed'
      ) {
        lastOfferSdp = data.offer.sdp;
        try {
          await pc.setRemoteDescription(new RTCSessionDescription(data.offer));
          remoteDescSet = true;
          await flushPendingRemoteCandidates();
          const newAnswer = await pc.createAnswer();
          await pc.setLocalDescription(newAnswer);
          await updateDoc(callRef, {
            status: 'active',
            answer: { type: 'answer', sdp: newAnswer.sdp || '' },
            updatedAt: serverTimestamp(),
          });
        } catch {
          // Ignore renegotiation race
        }
      }
    },
    (err) => {
      const callPath = `calls/${params.callId}`;
      const wrapped = preserveFirestoreCallError(err, OperationType.GET, callPath);
      logSanitizedCallDiagnostic({
        callId: params.callId,
        phase: 'signaling',
        err: wrapped,
        path: callPath,
      });
      if (!cleanedUp) {
        params.onSignalingError?.(tagCallPhaseError(wrapped, 'signaling'));
      }
    }
  );

  const incomingCandidatesLsnId = trackListenerCreated(
    'call_candidates',
    `calls/${params.callId}/candidates`
  );
  const unsubCandidates = onSnapshot(
    query(candidatesRef, orderBy('createdAt', 'asc'), limit(100)),
    (snapshot) => {
      const changed = snapshot.docChanges().length;
      if (changed > 0) {
        trackFirestoreRead('call_candidates', changed, `calls/${params.callId}/candidates`);
      }
      if (cleanedUp) return;
      snapshot.docChanges().forEach((change) => {
        if (change.type !== 'added') return;
        if (processedCandidateIds.has(change.doc.id)) return;
        processedCandidateIds.add(change.doc.id);

        const data = change.doc.data();
        if (!data || data.senderId === params.calleeId) return;
        const candObj = data.candidate as RTCIceCandidateInit | undefined;
        if (!candObj || typeof candObj.candidate !== 'string') return;

        if (!remoteDescSet || !pc.remoteDescription) {
          pendingCandidates.push(candObj);
        } else {
          void pc.addIceCandidate(new RTCIceCandidate(candObj)).catch(() => {});
        }
      });
    },
    (err) => {
      const candidatesPath = `calls/${params.callId}/candidates`;
      const wrapped = preserveFirestoreCallError(err, OperationType.LIST, candidatesPath);
      logSanitizedCallDiagnostic({
        callId: params.callId,
        phase: 'signaling',
        err: wrapped,
        path: candidatesPath,
      });
      if (!cleanedUp) {
        params.onSignalingError?.(tagCallPhaseError(wrapped, 'signaling'));
      }
    }
  );

  const cleanup = (deleteRemoteCandidates = false) => {
    if (cleanedUp) return;
    cleanedUp = true;
    unsubCall();
    trackListenerRemoved(incomingCallLsnId);
    unsubCandidates();
    trackListenerRemoved(incomingCandidatesLsnId);
    localStream.getTracks().forEach((t) => {
      t.onended = null;
      t.stop();
    });
    remoteStream.getTracks().forEach((t) => t.stop());
    try {
      pc.close();
    } catch {
      // Ignore close error
    }
    if (deleteRemoteCandidates) {
      void deleteCallCandidates(params.callId);
    }
  };

  return {
    pc,
    localStream,
    remoteStream,
    callId: params.callId,
    hasTurn,
    restartIce: async () => {},
    cleanup,
  };
}

export async function endCallSession(
  callId: string,
  finalStatus: 'ended' | 'declined' | 'missed' = 'ended',
  cleanCandidates = true
): Promise<void> {
  if (!callId) return;
  try {
    await updateDoc(doc(db, 'calls', callId), {
      status: finalStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `calls/${callId}`, false);
  }
  if (cleanCandidates) {
    void deleteCallCandidates(callId);
  }
}

export async function getCurrentIdToken(): Promise<string | null> {
  try {
    return (await auth.currentUser?.getIdToken()) || null;
  } catch {
    return null;
  }
}
