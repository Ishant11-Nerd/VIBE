import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { buildIceServers, serializeIceCandidate } from './callUtils';
import {
  auth,
  db,
  firebaseProjectConfig,
  handleFirestoreError,
  OperationType,
} from './firebase';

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

async function acquireVoiceCallMedia(): Promise<MediaStream> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.getUserMedia !== 'function'
  ) {
    throw new Error('Voice calling is not supported on this browser or WebView.');
  }

  const audioConstraints: MediaTrackConstraints = {
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
  };

  return navigator.mediaDevices.getUserMedia({
    audio: audioConstraints,
    video: false,
  });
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
  onRemoteStream: (stream: MediaStream) => void;
  onConnectionState: (state: RTCPeerConnectionState, iceState: RTCIceConnectionState) => void;
  onStatusChange: (status: CallProgressStatus) => void;
}): Promise<WebRTCController> {
  const { config: iceConfig, hasTurn } = buildIceServers();
  const localStream = await acquireVoiceCallMedia();

  const remoteStream = new MediaStream();
  const pc = new RTCPeerConnection(iceConfig);
  let cleanedUp = false;
  let remoteDescSet = false;
  let lastAnswerSdp = '';
  let iceRestarting = false;
  const pendingCandidates: RTCIceCandidateInit[] = [];
  const processedCandidateIds = new Set<string>();

  localStream.getAudioTracks().forEach((track) => pc.addTrack(track, localStream));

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
    params.onConnectionState(pc.connectionState, pc.iceConnectionState);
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
      if (data.answer?.sdp && data.answer.sdp !== lastAnswerSdp) {
        lastAnswerSdp = data.answer.sdp;
        try {
          await pc.setRemoteDescription(new RTCSessionDescription(data.answer));
          remoteDescSet = true;
          iceRestarting = false;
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
    }
  };

  const cleanup = (deleteRemoteCandidates = false) => {
    if (cleanedUp) return;
    cleanedUp = true;
    unsubCall();
    unsubCandidates();
    localStream.getTracks().forEach((t) => t.stop());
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
  onRemoteStream: (stream: MediaStream) => void;
  onConnectionState: (state: RTCPeerConnectionState, iceState: RTCIceConnectionState) => void;
  onStatusChange: (status: CallProgressStatus) => void;
}): Promise<WebRTCController> {
  const { config: iceConfig, hasTurn } = buildIceServers();
  const localStream = await acquireVoiceCallMedia();

  const remoteStream = new MediaStream();
  const pc = new RTCPeerConnection(iceConfig);
  let cleanedUp = false;
  let remoteDescSet = false;
  let lastOfferSdp = params.offer.sdp || '';
  const pendingCandidates: RTCIceCandidateInit[] = [];
  const processedCandidateIds = new Set<string>();

  localStream.getAudioTracks().forEach((track) => pc.addTrack(track, localStream));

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
    params.onConnectionState(pc.connectionState, pc.iceConnectionState);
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

  try {
    await updateDoc(callRef, {
      status: 'active',
      answer: {
        type: 'answer',
        sdp: answerDescription.sdp || '',
      },
      updatedAt: serverTimestamp(),
    });
    answerPublished = true;
    while (localBufferedCandidates.length > 0) {
      const queued = localBufferedCandidates.shift();
      if (queued) void sendLocalCandidate(queued);
    }
  } catch (err) {
    localStream.getTracks().forEach((t) => t.stop());
    pc.close();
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
    localStream.getTracks().forEach((t) => t.stop());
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
