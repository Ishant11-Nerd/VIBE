import {
  addDoc,
  collection,
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';

const ICE_SERVERS: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
  ],
};

export interface WebRTCController {
  pc: RTCPeerConnection;
  localStream: MediaStream;
  remoteStream: MediaStream;
  callId: string;
  cleanup: () => void;
}

export async function startOutgoingCall(params: {
  callId: string;
  conversationId: string;
  callerId: string;
  calleeId: string;
  callerName: string;
  callerPhotoURL: string;
  kind: 'voice' | 'video';
  onRemoteStream: (stream: MediaStream) => void;
  onConnectionState: (state: RTCPeerConnectionState) => void;
  onStatusChange: (status: string) => void;
}): Promise<WebRTCController> {
  const localStream = await navigator.mediaDevices.getUserMedia({
    audio: true,
    video: params.kind === 'video',
  });

  const remoteStream = new MediaStream();
  const pc = new RTCPeerConnection(ICE_SERVERS);

  localStream.getTracks().forEach((track) => pc.addTrack(track, localStream));

  pc.ontrack = (event) => {
    event.streams[0]?.getTracks().forEach((track) => {
      remoteStream.addTrack(track);
    });
    params.onRemoteStream(remoteStream);
  };

  pc.onconnectionstatechange = () => {
    params.onConnectionState(pc.connectionState);
  };

  const callRef = doc(db, 'calls', params.callId);
  const callerCandidatesRef = collection(db, 'calls', params.callId, 'callerCandidates');
  const calleeCandidatesRef = collection(db, 'calls', params.callId, 'calleeCandidates');

  pc.onicecandidate = async (event) => {
    if (event.candidate) {
      try {
        await addDoc(callerCandidatesRef, {
          candidate: event.candidate.candidate,
          sdpMid: event.candidate.sdpMid ?? '',
          sdpMLineIndex: event.candidate.sdpMLineIndex ?? 0,
          senderId: params.callerId,
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `calls/${params.callId}/callerCandidates`, false);
      }
    }
  };

  const offerDescription = await pc.createOffer();
  await pc.setLocalDescription(offerDescription);

  try {
    await setDoc(callRef, {
      conversationId: params.conversationId,
      callerId: params.callerId,
      calleeId: params.calleeId,
      callerName: params.callerName.slice(0, 60),
      callerPhotoURL: params.callerPhotoURL.slice(0, 1000),
      kind: params.kind,
      status: 'ringing',
      offer: {
        type: offerDescription.type,
        sdp: offerDescription.sdp || '',
      },
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    localStream.getTracks().forEach((t) => t.stop());
    pc.close();
    handleFirestoreError(err, OperationType.CREATE, `calls/${params.callId}`);
  }

  let remoteDescSet = false;
  const unsubCall = onSnapshot(
    callRef,
    async (snap) => {
      const data = snap.data();
      if (!data) return;
      params.onStatusChange(data.status);
      if (!remoteDescSet && data.answer?.sdp) {
        remoteDescSet = true;
        try {
          await pc.setRemoteDescription(new RTCSessionDescription(data.answer));
        } catch {
          // Ignore duplicate remote description errors
        }
      }
    },
    (err) => handleFirestoreError(err, OperationType.GET, `calls/${params.callId}`, false)
  );

  const unsubCandidates = onSnapshot(
    calleeCandidatesRef,
    (snapshot) => {
      snapshot.docChanges().forEach(async (change) => {
        if (change.type === 'added') {
          const data = change.doc.data();
          if (data.candidate) {
            try {
              await pc.addIceCandidate(
                new RTCIceCandidate({
                  candidate: data.candidate,
                  sdpMid: data.sdpMid,
                  sdpMLineIndex: data.sdpMLineIndex,
                })
              );
            } catch {
              // Ignore late ICE candidates
            }
          }
        }
      });
    },
    (err) => handleFirestoreError(err, OperationType.LIST, `calls/${params.callId}/calleeCandidates`, false)
  );

  const cleanup = () => {
    unsubCall();
    unsubCandidates();
    localStream.getTracks().forEach((t) => t.stop());
    pc.close();
  };

  return { pc, localStream, remoteStream, callId: params.callId, cleanup };
}

export async function answerIncomingCall(params: {
  callId: string;
  calleeId: string;
  kind: 'voice' | 'video';
  offer: { type: RTCSdpType; sdp: string };
  onRemoteStream: (stream: MediaStream) => void;
  onConnectionState: (state: RTCPeerConnectionState) => void;
  onStatusChange: (status: string) => void;
}): Promise<WebRTCController> {
  const localStream = await navigator.mediaDevices.getUserMedia({
    audio: true,
    video: params.kind === 'video',
  });

  const remoteStream = new MediaStream();
  const pc = new RTCPeerConnection(ICE_SERVERS);

  localStream.getTracks().forEach((track) => pc.addTrack(track, localStream));

  pc.ontrack = (event) => {
    event.streams[0]?.getTracks().forEach((track) => {
      remoteStream.addTrack(track);
    });
    params.onRemoteStream(remoteStream);
  };

  pc.onconnectionstatechange = () => {
    params.onConnectionState(pc.connectionState);
  };

  const callRef = doc(db, 'calls', params.callId);
  const callerCandidatesRef = collection(db, 'calls', params.callId, 'callerCandidates');
  const calleeCandidatesRef = collection(db, 'calls', params.callId, 'calleeCandidates');

  pc.onicecandidate = async (event) => {
    if (event.candidate) {
      try {
        await addDoc(calleeCandidatesRef, {
          candidate: event.candidate.candidate,
          sdpMid: event.candidate.sdpMid ?? '',
          sdpMLineIndex: event.candidate.sdpMLineIndex ?? 0,
          senderId: params.calleeId,
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `calls/${params.callId}/calleeCandidates`, false);
      }
    }
  };

  await pc.setRemoteDescription(new RTCSessionDescription(params.offer));
  const answerDescription = await pc.createAnswer();
  await pc.setLocalDescription(answerDescription);

  try {
    await updateDoc(callRef, {
      status: 'active',
      answer: {
        type: answerDescription.type,
        sdp: answerDescription.sdp || '',
      },
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    localStream.getTracks().forEach((t) => t.stop());
    pc.close();
    handleFirestoreError(err, OperationType.UPDATE, `calls/${params.callId}`);
  }

  const unsubCall = onSnapshot(
    callRef,
    (snap) => {
      const data = snap.data();
      if (data?.status) params.onStatusChange(data.status);
    },
    (err) => handleFirestoreError(err, OperationType.GET, `calls/${params.callId}`, false)
  );

  const unsubCandidates = onSnapshot(
    callerCandidatesRef,
    (snapshot) => {
      snapshot.docChanges().forEach(async (change) => {
        if (change.type === 'added') {
          const data = change.doc.data();
          if (data.candidate) {
            try {
              await pc.addIceCandidate(
                new RTCIceCandidate({
                  candidate: data.candidate,
                  sdpMid: data.sdpMid,
                  sdpMLineIndex: data.sdpMLineIndex,
                })
              );
            } catch {
              // Ignore late ICE candidates
            }
          }
        }
      });
    },
    (err) => handleFirestoreError(err, OperationType.LIST, `calls/${params.callId}/callerCandidates`, false)
  );

  const cleanup = () => {
    unsubCall();
    unsubCandidates();
    localStream.getTracks().forEach((t) => t.stop());
    pc.close();
  };

  return { pc, localStream, remoteStream, callId: params.callId, cleanup };
}

export async function endCallSession(callId: string, finalStatus: 'ended' | 'declined' | 'missed' = 'ended') {
  try {
    await updateDoc(doc(db, 'calls', callId), {
      status: finalStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `calls/${callId}`, false);
  }
}
