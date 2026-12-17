import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildIceServers,
  detectMissingMicrophone,
  formatCallDuration,
  getCallErrorPhase,
  isCallSessionFresh,
  mapCallMediaError,
  mapNonMicCallError,
  sanitizeCallAvatarUrl,
  serializeIceCandidate,
  tagCallPhaseError,
} from '../src/lib/callUtils';
import {
  classifyExternalLink,
  extractLinksFromText,
  normalizeSafeExternalUrl,
  splitTextWithLinks,
} from '../src/lib/links';
import { runWithMediaAcquisitionMutex, stopMediaStreamSafely } from '../src/lib/webrtc';

const rootDir = process.cwd();

function testIceServerConfig() {
  const stunOnly = buildIceServers({});
  assert.equal(stunOnly.hasTurn, false);
  assert.ok(Array.isArray(stunOnly.config.iceServers));
  assert.ok(stunOnly.config.iceServers.length >= 2);
  assert.equal(stunOnly.config.iceCandidatePoolSize, 4);

  const malformed = buildIceServers({
    turnUrls: 'http://not-turn.example.com javascript:alert(1) turn:relay.vibe.app:3478?transport=udp',
    turnUsername: 'vibe-user',
    turnCredential: 'secret-cred',
  });
  assert.equal(malformed.hasTurn, true);
  const turnEntry = malformed.config.iceServers?.find(
    (s) => Array.isArray(s.urls) && s.urls.some((u) => u.startsWith('turn:'))
  );
  assert.ok(turnEntry, 'Expected valid TURN server entry');
  assert.deepEqual(turnEntry?.urls, ['turn:relay.vibe.app:3478?transport=udp']);
  assert.equal(turnEntry?.username, 'vibe-user');
  assert.equal(turnEntry?.credential, 'secret-cred');

  const multiTurn = buildIceServers({
    turnUrls: 'turn:turn1.example.com:3478, turns:turn2.example.com:5349?transport=tcp',
  });
  assert.equal(multiTurn.hasTurn, true);
  const multiEntry = multiTurn.config.iceServers?.find((s) => Array.isArray(s.urls) && s.urls.length === 2);
  assert.ok(multiEntry, 'Expected both turn and turns URLs parsed');
}

function testIceCandidateSerializationAndHelpers() {
  const hugeCandidate = 'candidate:1 1 UDP 2122260223 192.168.1.2 5000 typ host ' + 'a'.repeat(2000);
  const serialized = serializeIceCandidate({
    candidate: hugeCandidate,
    sdpMid: '0',
    sdpMLineIndex: 0,
    usernameFragment: 'ufrag123',
  });
  assert.equal(serialized.candidate.length, 1450, 'Candidate must cap at 1450 chars per firestore.rules');
  assert.equal(serialized.sdpMid, '0');
  assert.equal(serialized.sdpMLineIndex, 0);
  assert.equal(serialized.usernameFragment, 'ufrag123');

  assert.equal(formatCallDuration(0), '00:00');
  assert.equal(formatCallDuration(65), '01:05');
  assert.equal(formatCallDuration(3661), '1:01:01');

  const permDenied = mapCallMediaError({ name: 'NotAllowedError', message: 'Permission denied' });
  assert.equal(permDenied.isPermissionError, true);
  assert.equal(permDenied.isPermanentlyDenied, false);
  assert.equal(permDenied.errorCategory, 'NotAllowedError');
  assert.match(permDenied.message, /Microphone access was denied/i);

  const permPermanent = mapCallMediaError(
    { name: 'NotAllowedError', code: 'PERMANENTLY_DENIED', message: 'Permission permanently denied' },
    'android'
  );
  assert.equal(permPermanent.isPermissionError, true);
  assert.equal(permPermanent.isPermanentlyDenied, true);
  assert.equal(permPermanent.errorCategory, 'NotAllowedError');
  assert.match(permPermanent.message, /Open App Settings/i);

  const winDenied = mapCallMediaError({ name: 'NotAllowedError', message: 'Permission denied' }, 'windows');
  assert.equal(winDenied.isPermissionError, true);
  assert.equal(winDenied.errorCategory, 'NotAllowedError');
  assert.match(winDenied.message, /Windows Privacy Settings/i);

  const winWebViewBlocked = mapCallMediaError(
    { name: 'NotAllowedError', message: 'Permission denied' },
    'windows',
    { windowsWebviewBlocked: true }
  );
  assert.equal(winWebViewBlocked.isPermissionError, true);
  assert.equal(winWebViewBlocked.canResetWebViewMic, true);
  assert.match(winWebViewBlocked.message, /Reset WebView Mic/i);

  const winOsDenied = mapCallMediaError(
    { name: 'NotAllowedError', code: 'WINDOWS_OS_DENIED', message: 'OS privacy disabled' },
    'windows',
    { windowsOsMicAllowed: false }
  );
  assert.equal(winOsDenied.isPermissionError, true);
  assert.equal(winOsDenied.isPermanentlyDenied, true);
  assert.match(winOsDenied.message, /Windows Privacy Settings/i);

  const micMissing = mapCallMediaError({ name: 'NotFoundError', message: 'Requested device not found' });
  assert.equal(micMissing.isPermissionError, false);
  assert.equal(micMissing.errorCategory, 'NotFoundError');
  assert.match(micMissing.message, /No microphone/i);

  const busy = mapCallMediaError({ name: 'NotReadableError', message: 'Could not start audio source' });
  assert.equal(busy.isPermissionError, false);
  assert.equal(busy.errorCategory, 'NotReadableError');
  assert.match(busy.message, /microphone is currently busy/i);

  const overconstrained = mapCallMediaError({
    name: 'OverconstrainedError',
    message: 'Constraint could not be satisfied',
  });
  assert.equal(overconstrained.isPermissionError, false);
  assert.equal(overconstrained.errorCategory, 'OverconstrainedError');
  assert.match(overconstrained.message, /audio configuration/i);

  const securityErr = mapCallMediaError({
    name: 'SecurityError',
    message: 'getUserMedia blocked on insecure origin',
  });
  assert.equal(securityErr.isPermissionError, false);
  assert.equal(securityErr.errorCategory, 'SecurityError');
  assert.match(securityErr.message, /secure context/i);

  const invalidState = mapCallMediaError({
    name: 'InvalidStateError',
    message: 'Document is not active',
  });
  assert.equal(invalidState.isPermissionError, false);
  assert.equal(invalidState.errorCategory, 'InvalidStateError');
  assert.match(invalidState.message, /invalid state/i);

  const alreadyEnded = mapCallMediaError(new Error('This call has already ended.'));
  assert.equal(alreadyEnded.isPermissionError, false);
  assert.equal(alreadyEnded.errorCategory, 'CallStateError');
  assert.match(alreadyEnded.message, /already ended/i);

  // Firestore JSON errors from handleFirestoreError must NEVER trigger microphone permission errors
  const firestorePermJson = JSON.stringify({
    error: 'Missing or insufficient permissions.',
    authInfo: { userId: 'u1', emailVerified: true },
    operationType: 'create',
    path: 'calls/call_123',
  });
  for (const plat of ['android', 'windows', 'web'] as const) {
    const mappedFs = mapCallMediaError(new Error(firestorePermJson), plat, {
      windowsWebviewBlocked: true,
      windowsOsMicAllowed: false,
    });
    assert.equal(
      mappedFs.isPermissionError,
      false,
      `Firestore permission-denied on ${plat} must NOT report microphone denial`
    );
    assert.equal(mappedFs.canResetWebViewMic, false);
    assert.equal(mappedFs.errorCategory, 'CallStateError');
    assert.doesNotMatch(mappedFs.message, /microphone/i);
  }

  const rawInsufficient = mapCallMediaError(new Error('Missing or insufficient permissions.'), 'windows');
  assert.equal(rawInsufficient.isPermissionError, false);
  assert.equal(rawInsufficient.errorCategory, 'CallStateError');
  assert.doesNotMatch(rawInsufficient.message, /microphone/i);

  // Phase-tagged WebRTC setup / signaling failures must stay outside microphone denial flow
  const webrtcStateErr = tagCallPhaseError(
    Object.assign(new Error('Failed to execute setRemoteDescription on RTCPeerConnection'), {
      name: 'InvalidStateError',
    }),
    'webrtc_setup'
  );
  assert.equal(getCallErrorPhase(webrtcStateErr), 'webrtc_setup');
  const mappedWebrtc = mapNonMicCallError(webrtcStateErr, 'webrtc_setup');
  assert.equal(mappedWebrtc.isPermissionError, false);
  assert.equal(mappedWebrtc.canResetWebViewMic, false);
  assert.equal(mappedWebrtc.errorCategory, 'InvalidStateError');
  assert.doesNotMatch(mappedWebrtc.message, /microphone/i);

  // Avatar URL sanitization against firestore.rules isSafeUrl(..., 1000)
  assert.equal(sanitizeCallAvatarUrl('https://cdn.vibe.app/avatar.jpg'), 'https://cdn.vibe.app/avatar.jpg');
  assert.equal(sanitizeCallAvatarUrl('vibe-media://abc_123'), 'vibe-media://abc_123');
  assert.equal(sanitizeCallAvatarUrl('data:image/png;base64,iVBORw0KGgo='), 'data:image/png;base64,iVBORw0KGgo=');
  assert.equal(sanitizeCallAvatarUrl('http://insecure.example.com/a.jpg'), '');
  assert.equal(sanitizeCallAvatarUrl('/assets/default.png'), '');
  assert.equal(sanitizeCallAvatarUrl(`data:image/png;base64,${'a'.repeat(1100)}`), '');
  assert.equal(sanitizeCallAvatarUrl(undefined), '');

  assert.equal(typeof detectMissingMicrophone, 'function');

  const now = 1_700_000_000_000;
  assert.equal(isCallSessionFresh(now - 10_000, now), true);
  assert.equal(isCallSessionFresh(now - 90_000, now), false, 'Stale ringing calls > 75s must be ignored');
  assert.equal(isCallSessionFresh(undefined, now), true);
}

async function testMediaMutexAndStreamCleanup() {
  const events: string[] = [];
  let inFlight = 0;
  let maxConcurrent = 0;

  const p1 = runWithMediaAcquisitionMutex(async () => {
    inFlight++;
    maxConcurrent = Math.max(maxConcurrent, inFlight);
    events.push('start-1');
    await new Promise((r) => setTimeout(r, 25));
    events.push('end-1');
    inFlight--;
    return 'one';
  });

  const p2 = runWithMediaAcquisitionMutex(async () => {
    inFlight++;
    maxConcurrent = Math.max(maxConcurrent, inFlight);
    events.push('fail-2');
    inFlight--;
    throw new Error('simulated failure');
  }).catch((e: Error) => e.message);

  const p3 = runWithMediaAcquisitionMutex(async () => {
    inFlight++;
    maxConcurrent = Math.max(maxConcurrent, inFlight);
    events.push('start-3');
    inFlight--;
    return 'three';
  });

  const [r1, r2, r3] = await Promise.all([p1, p2, p3]);
  assert.equal(maxConcurrent, 1, 'Media acquisition mutex must never allow concurrent execution');
  assert.deepEqual(events, ['start-1', 'end-1', 'fail-2', 'start-3']);
  assert.equal(r1, 'one');
  assert.equal(r2, 'simulated failure');
  assert.equal(r3, 'three');

  const fakeTrack = {
    readyState: 'live',
    onended: (() => {}) as (() => void) | null,
    stop() {
      this.readyState = 'ended';
    },
  };
  const fakeStream = {
    getTracks: () => [fakeTrack],
  } as unknown as MediaStream;
  const stoppedAll = stopMediaStreamSafely(fakeStream);
  assert.equal(stoppedAll, true);
  assert.equal(fakeTrack.readyState, 'ended');
  assert.equal(fakeTrack.onended, null);
}

function testExternalUrlSanitization() {
  assert.equal(normalizeSafeExternalUrl('javascript:alert(1)'), null);
  assert.equal(normalizeSafeExternalUrl('data:text/html,<script>alert(1)</script>'), null);
  assert.equal(normalizeSafeExternalUrl('file:///etc/passwd'), null);
  assert.equal(normalizeSafeExternalUrl('vbscript:msgbox(1)'), null);
  assert.equal(normalizeSafeExternalUrl('https://user:pass@youtube.com/watch?v=dQw4w9WgXcQ'), null);
  assert.equal(normalizeSafeExternalUrl('https://localhost/test'), null);

  const ytFull = normalizeSafeExternalUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s&si=abc123');
  assert.equal(ytFull, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s&si=abc123');

  const bareWww = normalizeSafeExternalUrl('www.instagram.com/reel/C8x12345/?igsh=MzRlODBiNWFlZA==');
  assert.equal(bareWww, 'https://www.instagram.com/reel/C8x12345/?igsh=MzRlODBiNWFlZA==');
}

function testLinkDetectionAndClassification() {
  const ytWatch = classifyExternalLink('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=12');
  assert.equal(ytWatch?.provider, 'youtube');
  assert.equal(ytWatch?.videoId, 'dQw4w9WgXcQ');
  assert.equal(ytWatch?.badge, 'YouTube Video');
  assert.equal(ytWatch?.thumbnailUrl, 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg');

  const ytShort = classifyExternalLink('https://youtube.com/shorts/abcDEF_1234?feature=share');
  assert.equal(ytShort?.provider, 'youtube');
  assert.equal(ytShort?.videoId, 'abcDEF_1234');
  assert.equal(ytShort?.badge, 'YouTube Shorts');

  const ytLive = classifyExternalLink('https://youtu.be/xyz98765432');
  assert.equal(ytLive?.provider, 'youtube');
  assert.equal(ytLive?.videoId, 'xyz98765432');

  const igReel = classifyExternalLink('https://www.instagram.com/reel/C9AbCdEfGhI/?igsh=test');
  assert.equal(igReel?.provider, 'instagram');
  assert.equal(igReel?.badge, 'Instagram Reel');

  const igPost = classifyExternalLink('https://instagram.com/p/C9PostCode/');
  assert.equal(igPost?.provider, 'instagram');
  assert.equal(igPost?.badge, 'Instagram Post');

  const igShare = classifyExternalLink('https://www.instagram.com/share/reel/BAL123');
  assert.equal(igShare?.provider, 'instagram');
  assert.equal(igShare?.badge, 'Instagram Share');

  const segments = splitTextWithLinks(
    'Watch https://youtu.be/dQw4w9WgXcQ, read https://en.wikipedia.org/wiki/WebRTC_(protocol), or email me@instagram.com!'
  );
  const linkSegments = segments.filter((s) => s.type === 'link');
  assert.equal(linkSegments.length, 2, 'Should detect 2 URLs and ignore email address');
  assert.equal(linkSegments[0].value, 'https://youtu.be/dQw4w9WgXcQ');
  assert.equal(linkSegments[1].value, 'https://en.wikipedia.org/wiki/WebRTC_(protocol)');

  const extracted = extractLinksFromText(
    'Links: https://youtu.be/dQw4w9WgXcQ https://youtu.be/dQw4w9WgXcQ https://www.instagram.com/reel/Abc123/'
  );
  assert.equal(extracted.length, 2, 'Duplicate URLs in the same message should be deduplicated');
}

function testNativeBridgeWiring() {
  const androidScript = fs.readFileSync(path.join(rootDir, 'scripts', 'configure-android.mjs'), 'utf8');
  for (const token of [
    'android.intent.action.SEND',
    '<queries>',
    'consumePendingSharedText',
    'openExternalUrl',
    'setCallAudioRoute',
    'setCallKeepScreenOn',
    'getCallMediaPermissionStatus',
    'requestCallMediaPermissions',
    'hasMicrophoneHardware',
    'getCallAudioDiagnostics',
    'setCallForegroundService',
    'VibeCallForegroundService',
    'VibeCallActionReceiver',
    'FOREGROUND_SERVICE_MICROPHONE',
    'AUDIOFOCUS_GAIN_TRANSIENT',
    'permanently_denied',
    'openAppSettings',
    'setMediaPlaybackRequiresUserGesture(false)',
    'REQ_CALL_MEDIA',
    'VibeWebChromeClient extends BridgeWebChromeClient',
    'onPermissionRequest(final PermissionRequest request)',
    'onPermissionRequestCanceled(final PermissionRequest request)',
    'pendingWebViewMicRequests',
    'PermissionRequest.RESOURCE_AUDIO_CAPTURE',
    'webView.setWebChromeClient(new VibeWebChromeClient(getBridge()))',
  ]) {
    assert.ok(androidScript.includes(token), `Missing expected Android bridge wiring: ${token}`);
  }

  const tauriCargo = fs.readFileSync(path.join(rootDir, 'src-tauri', 'Cargo.toml'), 'utf8');
  assert.match(
    tauriCargo,
    /tauri\s*=\s*\{\s*version\s*=\s*"2\.1[2-9]/,
    'src-tauri/Cargo.toml must require Tauri >= 2.12 for WebView permission handlers'
  );

  const tauriLib = fs.readFileSync(path.join(rootDir, 'src-tauri', 'src', 'lib.rs'), 'utf8');
  for (const token of [
    'fn open_external_url',
    'fn open_windows_mic_settings',
    'fn confirm_windows_mic_consent',
    'fn get_windows_mic_permission_diagnostics',
    'fn reset_windows_webview_mic_permission',
    'fn check_windows_os_mic_privacy',
    'fn apply_pending_webview_mic_reset',
    'WINDOWS_MIC_CONSENT',
    '.on_permission_request(',
    'PermissionKind::Microphone',
    'PermissionResponse::Allow',
    'PermissionResponse::Deny',
    'PermissionResponse::Default',
    'UserAttentionType::Informational',
  ]) {
    assert.ok(tauriLib.includes(token), `Missing expected Tauri mic/calling symbol: ${token}`);
  }
  assert.ok(
    /invoke_handler\(tauri::generate_handler!\[[\s\S]*open_external_url[\s\S]*clear_windows_attention[\s\S]*open_windows_mic_settings[\s\S]*confirm_windows_mic_consent[\s\S]*get_windows_mic_permission_diagnostics[\s\S]*reset_windows_webview_mic_permission[\s\S]*\]\)/.test(
      tauriLib
    ),
    'All Windows call, mic permission, and link commands must be registered in invoke_handler'
  );

  const webrtcSrc = fs.readFileSync(path.join(rootDir, 'src', 'lib', 'webrtc.ts'), 'utf8');
  assert.ok(webrtcSrc.includes('runTransaction'), 'answerIncomingCall must validate ringing state transactionally');
  assert.ok(
    !webrtcSrc.includes('detectMissingMicrophone('),
    'webrtc.ts must not block getUserMedia() with pre-call detectMissingMicrophone short-circuit'
  );
  assert.ok(
    webrtcSrc.includes('runWithMediaAcquisitionMutex') && webrtcSrc.includes('runMicrophoneDiagnosticTest'),
    'webrtc.ts must serialize mic acquisition and expose runMicrophoneDiagnosticTest'
  );

  const callOverlaySrc = fs.readFileSync(
    path.join(rootDir, 'src', 'components', 'calls', 'CallOverlay.tsx'),
    'utf8'
  );
  assert.ok(
    callOverlaySrc.includes('callAudioActive') &&
      callOverlaySrc.includes('if (!callAudioActive)') &&
      callOverlaySrc.includes('micPermissionReady && callAudioActive && activeStage'),
    'CallOverlay.tsx must defer Android AudioManager routing and FGS until after getUserMedia succeeds'
  );
  assert.ok(
    callOverlaySrc.includes('resetWindowsWebviewMicPermission'),
    'CallOverlay.tsx must expose Windows WebView mic reset recovery action'
  );
  assert.ok(
    callOverlaySrc.includes('getCallErrorPhase') && callOverlaySrc.includes('mapNonMicCallError'),
    'CallOverlay.tsx must separate signaling/WebRTC failures from microphone permission diagnostics'
  );

  const settingsSrc = fs.readFileSync(
    path.join(rootDir, 'src', 'components', 'settings', 'SettingsView.tsx'),
    'utf8'
  );
  assert.ok(
    settingsSrc.includes('runMicrophoneDiagnosticTest') && settingsSrc.includes('Test Microphone'),
    'SettingsView.tsx must expose Voice Call Microphone Test diagnostics'
  );

  const appSrc = fs.readFileSync(path.join(rootDir, 'src', 'App.tsx'), 'utf8');
  assert.ok(appSrc.includes("action === 'accept' || action === 'open'"), 'App.tsx must handle open action from call notification');

  const vibeCtxSrc = fs.readFileSync(path.join(rootDir, 'src', 'context', 'VibeContext.tsx'), 'utf8');
  assert.ok(vibeCtxSrc.includes('isCallSessionFresh(createdMs, nowMs, 75_000)'), 'VibeContext must use clock-skew adjusted freshness check');

  const rules = fs.readFileSync(path.join(rootDir, 'firestore.rules'), 'utf8');
  assert.ok(rules.includes('match /calls/{callId}'), 'Missing /calls/{callId} rules');
  assert.ok(
    rules.includes("incoming().kind == 'voice'") && !rules.includes("incoming().kind in ['voice', 'video']"),
    'Firestore rules must restrict calls to voice-only'
  );
  assert.ok(
    rules.includes("!(existing().status in ['ended', 'declined', 'missed'])"),
    'Firestore rules must block resurrecting terminal calls'
  );
  assert.ok(
    !androidScript.includes('android.permission.CAMERA'),
    'Android manifest must not request CAMERA permission after video call removal'
  );
  const chatWindow = fs.readFileSync(path.join(rootDir, 'src', 'components', 'chat', 'ChatWindow.tsx'), 'utf8');
  assert.ok(!chatWindow.includes('Start video call'), 'ChatWindow must not expose a video call button');
  assert.ok(
    rules.includes('incoming().callerId in convDoc(incoming().conversationId).data.memberIds') &&
      rules.includes('incoming().calleeId in convDoc(incoming().conversationId).data.memberIds'),
    'Missing conversation membership guard on call creation'
  );
  assert.ok(
    rules.includes('match /candidates/{candidateId}') && rules.includes('allow delete:'),
    'Missing candidate delete permission for call cleanup'
  );
}

async function main() {
  testIceServerConfig();
  testIceCandidateSerializationAndHelpers();
  await testMediaMutexAndStreamCleanup();
  testExternalUrlSanitization();
  testLinkDetectionAndClassification();
  testNativeBridgeWiring();
  console.log('✓ All calling, WebRTC mic mutex/error diagnostics, ICE/TURN, link preview, and native bridge tests passed.');
}

void main();
