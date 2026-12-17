import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { buildIceServers, detectMissingMicrophone, serializeIceCandidate } from './callUtils';
import {
  auth,
  db,
  firebaseProjectConfig,
  handleFirestoreError,
  OperationType,
} from './firebase';
import { hasAndroidMicrophoneHardware, isNativeAndroidApp } from './nativeAuth';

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

function createAbortError(): Error {
  return Object.assign(new Error('Call setup cancelled.'), { name: 'AbortError' });
}

async function acquireVoiceCallMedia(): Promise<MediaStream> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.getUserMedia !== 'function'
  ) {
    throw new Error('Voice calling is not supported on this browser or WebView.');
  }

  if (isNativeAndroidApp() && !hasAndroidMicrophoneHardware()) {
    throw Object.assign(new Error('No microphone was detected on this device.'), {
      name: 'NotFoundError',
    });
  }

  if (await detectMissingMicrophone()) {
    throw Object.assign(new Error('No microphone was detected on this device.'), {
      name: 'NotFoundError',
    });
  }

  const audioConstraints: MediaTrackConstraints = {
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
  };

  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: audioConstraints,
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

  const audioTracks = stream.getAudioTracks();
  const hasLiveTrack = audioTracks.some((t) => t.readyState === 'live');
  if (!hasLiveTrack) {
    stream.getTracks().forEach((t) => t.stop());
    throw Object.assign(new Error('No active microphone audio track could be initialized.'), {
      name: 'NotFoundError',
    });
  }

  audioTracks.forEach((t) => {
    t.enabled = true;
  });

  return stream;
}

async function deleteCallCandidates(callId: string): Promise<void> {
  try {
    const snap = await getDocs(collection(db, 'calls', callId, 'candidates'));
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
}): Promise<WebRTCController> {
  if (params.signal?.aborted) {
    throw createAbortError();
  }

  const { config: iceConfig, hasTurn } = buildIceServers();
  const localStream = await acquireVoiceCallMedia();

  if (params.signal?.aborted) {
    localStream.getTracks().forEach((t) => t.stop());
    throw createAbortError();
  }

  const remoteStream = new MediaStream();
  const pc = new RTCPeerConnection(iceConfig);
  let cleanedUp = false;
  let remoteDescSet = false;
  let lastAnswerSdp = '';
  let iceRestarting = false;
  let iceRestartCooldownTimer: ReturnType<typeof setTimeout> | null = null;
  const pendingCandidates: RTCIceCandidateInit[] = [];
  const processedCandidateIds = new Set<string>();

  localStream.getAudioTracks().forEach((track) => {
    track.onended = () => {
      if (!cleanedUp) {
        params.onLocalTrackEnded?.();
      }
    };
    pc.addTrack(track, localStream);
  });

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
    try {
      await addDoc(candidatesRef, {
        senderId: params.callerId,
        candidate: serializeIceCandidate(candidate),
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `calls/${params.callId}/candidates`, false);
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

  const offerDescription = await pc.createOffer({
    offerToReceiveAudio: true,
    offerToReceiveVideo: false,
  });
  await pc.setLocalDescription(offerDescription);

  if (params.signal?.aborted) {
    localStream.getTracks().forEach((t) => t.stop());
    pc.close();
    throw createAbortError();
  }

  try {
    await setDoc(callRef, {
      conversationId: params.conversationId,
      callerId: params.callerId,
      calleeId: params.calleeId,
      callerName: params.callerName.slice(0, 60) || 'VIBE User',
      callerPhotoURL: params.callerPhotoURL.slice(0, 1000),
      calleeName: params.calleeName.slice(0, 60) || 'VIBE Friend',
      kind: 'voice',
      status: 'ringing',
      offer: {
        type: 'offer',
        sdp: offerDescription.sdp || '',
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
    localStream.getTracks().forEach((t) => t.stop());
    pc.close();
    handleFirestoreError(err, OperationType.CREATE, `calls/${params.callId}`);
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

  const unsubCall = onSnapshot(
    callRef,
    async (snap) => {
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
    (err) => handleFirestoreError(err, OperationType.GET, `calls/${params.callId}`, false)
  );

  const unsubCandidates = onSnapshot(
    candidatesRef,
    (snapshot) => {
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
    (err) => handleFirestoreError(err, OperationType.LIST, `calls/${params.callId}/candidates`, false)
  );

  const restartIce = async () => {
    if (cleanedUp || iceRestarting || pc.signalingState === 'closed') return;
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
    unsubCandidates();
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
}): Promise<WebRTCController> {
  if (params.signal?.aborted) {
    throw createAbortError();
  }

  const { config: iceConfig, hasTurn } = buildIceServers();
  const localStream = await acquireVoiceCallMedia();

  if (params.signal?.aborted) {
    localStream.getTracks().forEach((t) => t.stop());
    throw createAbortError();
  }

  const remoteStream = new MediaStream();
  const pc = new RTCPeerConnection(iceConfig);
  let cleanedUp = false;
  let remoteDescSet = false;
  let lastOfferSdp = params.offer.sdp || '';
  const pendingCandidates: RTCIceCandidateInit[] = [];
  const processedCandidateIds = new Set<string>();

  localStream.getAudioTracks().forEach((track) => {
    track.onended = () => {
      if (!cleanedUp) {
        params.onLocalTrackEnded?.();
      }
    };
    pc.addTrack(track, localStream);
  });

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
    try {
      await addDoc(candidatesRef, {
        senderId: params.calleeId,
        candidate: serializeIceCandidate(candidate),
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `calls/${params.callId}/candidates`, false);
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

  await pc.setRemoteDescription(new RTCSessionDescription(params.offer));
  remoteDescSet = true;

  const answerDescription = await pc.createAnswer();
  await pc.setLocalDescription(answerDescription);

  if (params.signal?.aborted) {
    localStream.getTracks().forEach((t) => t.stop());
    pc.close();
    throw createAbortError();
  }

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(callRef);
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
          sdp: answerDescription.sdp || '',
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
    localStream.getTracks().forEach((t) => t.stop());
    pc.close();
    if (
      err instanceof Error &&
      (err.message.includes('already ended') ||
        err.message.includes('cancelled') ||
        err.message.includes('no longer valid'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `calls/${params.callId}`);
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

  const unsubCall = onSnapshot(
    callRef,
    async (snap) => {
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
    (err) => handleFirestoreError(err, OperationType.GET, `calls/${params.callId}`, false)
  );

  const unsubCandidates = onSnapshot(
    candidatesRef,
    (snapshot) => {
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
    (err) => handleFirestoreError(err, OperationType.LIST, `calls/${params.callId}/candidates`, false)
  );

  const cleanup = (deleteRemoteCandidates = false) => {
    if (cleanedUp) return;
    cleanedUp = true;
    unsubCall();
    unsubCandidates();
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
