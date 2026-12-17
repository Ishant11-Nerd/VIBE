import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildIceServers,
  detectMissingMicrophone,
  formatCallDuration,
  isCallSessionFresh,
  mapCallMediaError,
  serializeIceCandidate,
} from '../src/lib/callUtils';
import {
  classifyExternalLink,
  extractLinksFromText,
  normalizeSafeExternalUrl,
  splitTextWithLinks,
} from '../src/lib/links';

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
  assert.match(permDenied.message, /Microphone access was denied/i);

  const permPermanent = mapCallMediaError(
    { name: 'NotAllowedError', code: 'PERMANENTLY_DENIED', message: 'Permission permanently denied' },
    'android'
  );
  assert.equal(permPermanent.isPermissionError, true);
  assert.equal(permPermanent.isPermanentlyDenied, true);
  assert.match(permPermanent.message, /Open App Settings/i);

  const winDenied = mapCallMediaError({ name: 'NotAllowedError', message: 'Permission denied' }, 'windows');
  assert.equal(winDenied.isPermissionError, true);
  assert.match(winDenied.message, /Windows Privacy Settings/i);

  const micMissing = mapCallMediaError({ name: 'NotFoundError', message: 'Requested device not found' });
  assert.equal(micMissing.isPermissionError, false);
  assert.match(micMissing.message, /No microphone/i);

  const busy = mapCallMediaError({ name: 'NotReadableError', message: 'Could not start audio source' });
  assert.equal(busy.isPermissionError, false);
  assert.match(busy.message, /microphone is currently busy/i);

  const alreadyEnded = mapCallMediaError(new Error('This call has already ended.'));
  assert.equal(alreadyEnded.isPermissionError, false);
  assert.match(alreadyEnded.message, /already ended/i);

  assert.equal(typeof detectMissingMicrophone, 'function');

  const now = 1_700_000_000_000;
  assert.equal(isCallSessionFresh(now - 10_000, now), true);
  assert.equal(isCallSessionFresh(now - 90_000, now), false, 'Stale ringing calls > 75s must be ignored');
  assert.equal(isCallSessionFresh(undefined, now), true);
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
  // YouTube watch + youtu.be + Shorts + Live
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

  // Instagram Reel / Post / Share / Profile
  const igReel = classifyExternalLink('https://www.instagram.com/reel/C9AbCdEfGhI/?igsh=test');
  assert.equal(igReel?.provider, 'instagram');
  assert.equal(igReel?.badge, 'Instagram Reel');

  const igPost = classifyExternalLink('https://instagram.com/p/C9PostCode/');
  assert.equal(igPost?.provider, 'instagram');
  assert.equal(igPost?.badge, 'Instagram Post');

  const igShare = classifyExternalLink('https://www.instagram.com/share/reel/BAL123');
  assert.equal(igShare?.provider, 'instagram');
  assert.equal(igShare?.badge, 'Instagram Share');

  // Text splitting with trailing punctuation, balanced Wikipedia parens, and email non-match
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
    'setCallForegroundService',
    'VibeCallForegroundService',
    'VibeCallActionReceiver',
    'FOREGROUND_SERVICE_MICROPHONE',
    'AUDIOFOCUS_GAIN_TRANSIENT',
    'permanently_denied',
    'openAppSettings',
    'setMediaPlaybackRequiresUserGesture(false)',
    'REQ_CALL_MEDIA',
  ]) {
    assert.ok(androidScript.includes(token), `Missing expected Android bridge wiring: ${token}`);
  }

  const tauriLib = fs.readFileSync(path.join(rootDir, 'src-tauri', 'src', 'lib.rs'), 'utf8');
  assert.ok(tauriLib.includes('fn open_external_url'), 'Missing Tauri open_external_url command');
  assert.ok(tauriLib.includes('fn open_windows_mic_settings'), 'Missing Tauri open_windows_mic_settings command');
  assert.ok(tauriLib.includes('UserAttentionType::Informational'), 'Missing Tauri incoming call attention');
  assert.ok(
    /invoke_handler\(tauri::generate_handler!\[[\s\S]*open_external_url[\s\S]*clear_windows_attention[\s\S]*open_windows_mic_settings[\s\S]*\]\)/.test(tauriLib),
    'Windows call and link commands must be registered in invoke_handler'
  );

  const webrtcSrc = fs.readFileSync(path.join(rootDir, 'src', 'lib', 'webrtc.ts'), 'utf8');
  assert.ok(webrtcSrc.includes('runTransaction'), 'answerIncomingCall must validate ringing state transactionally');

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

testIceServerConfig();
testIceCandidateSerializationAndHelpers();
testExternalUrlSanitization();
testLinkDetectionAndClassification();
testNativeBridgeWiring();

console.log('✓ All calling, WebRTC ICE/TURN, link preview, and native bridge tests passed.');
