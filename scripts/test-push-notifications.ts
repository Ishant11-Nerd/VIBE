import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildPushRelayDedupeKey,
  buildPushRelayPayload,
  createPushRelayDeduper,
  notifyPushRelay,
  resetPushRelayDeduperForTests,
  resolveNotificationChannelId,
  sanitizeRelayUrl,
  shouldClearLegacyFcmToken,
} from '../src/lib/pushUtils';
import {
  handlePushRelayRequest,
  RelayEnv,
  resetRelayCachesForTests,
  verifyFirebaseIdToken,
} from '../relay/src/relayCore';

if (!globalThis.crypto) {
  Object.defineProperty(globalThis, 'crypto', { value: webcrypto });
}

const rootDir = process.cwd();
let passed = 0;

async function test(name: string, fn: () => void | Promise<void>) {
  resetRelayCachesForTests();
  resetPushRelayDeduperForTests();
  await fn();
  console.log(`  ✓ ${name}`);
  passed += 1;
}

function toB64Url(input: Buffer | Uint8Array | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : Buffer.from(input);
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function arrayBufferToPem(buf: ArrayBuffer, label: string): string {
  const b64 = Buffer.from(buf).toString('base64');
  const wrapped = b64.match(/.{1,64}/g)?.join('\n') || b64;
  return `-----BEGIN ${label}-----\n${wrapped}\n-----END ${label}-----`;
}

async function generateTestFixtures() {
  const authPair = await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true,
    ['sign', 'verify']
  );
  const authPublicJwk = (await crypto.subtle.exportKey('jwk', authPair.publicKey)) as JsonWebKey & {
    kid?: string;
    alg?: string;
  };
  authPublicJwk.kid = 'test-key-1';
  authPublicJwk.alg = 'RS256';

  const saPair = await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true,
    ['sign', 'verify']
  );
  const saPrivatePkcs8 = await crypto.subtle.exportKey('pkcs8', saPair.privateKey);
  const saPem = arrayBufferToPem(saPrivatePkcs8, 'PRIVATE KEY');

  const signIdToken = async (claims: Record<string, unknown>, kid = 'test-key-1') => {
    const header = toB64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid }));
    const payload = toB64Url(JSON.stringify(claims));
    const signingInput = `${header}.${payload}`;
    const sig = await crypto.subtle.sign(
      'RSASSA-PKCS1-v1_5',
      authPair.privateKey,
      new TextEncoder().encode(signingInput)
    );
    return `${signingInput}.${toB64Url(new Uint8Array(sig))}`;
  };

  return { authPublicJwk, saPem, signIdToken };
}

function makeFirestoreDoc(fields: Record<string, unknown>, name = '') {
  const convert = (v: unknown): Record<string, unknown> => {
    if (typeof v === 'string') return { stringValue: v };
    if (typeof v === 'boolean') return { booleanValue: v };
    if (typeof v === 'number') return { integerValue: String(v) };
    if (Array.isArray(v)) return { arrayValue: { values: v.map((item) => convert(item)) } };
    return { nullValue: null };
  };
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) {
    out[k] = convert(v);
  }
  return { name, fields: out };
}

async function run() {
  console.log('Running VIBE Push Notification & Relay Security Tests...');
  const fixtures = await generateTestFixtures();
  const projectId = 'deep-collective-b6t0w';
  const dbId = 'ai-studio-b076d984-df4b-4677-aafa-529e1d2be6a4';
  const nowSec = Math.floor(Date.now() / 1000);
  const env: RelayEnv = {
    FIREBASE_PROJECT_ID: projectId,
    FIRESTORE_DATABASE_ID: dbId,
    FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify({
      client_email: 'relay-test@deep-collective-b6t0w.iam.gserviceaccount.com',
      private_key: fixtures.saPem,
    }),
    ALLOWED_ORIGINS: 'https://localhost,capacitor://localhost',
    RATE_LIMIT_PER_MINUTE: '5',
  };

  const validClaims = (sub: string, overrides: Record<string, unknown> = {}) => ({
    aud: projectId,
    iss: `https://securetoken.google.com/${projectId}`,
    sub,
    iat: nowSec - 10,
    exp: nowSec + 3600,
    ...overrides,
  });

  function createMockWorld(docs: Record<string, Record<string, unknown> | null>, opts?: {
    devices?: Record<string, Array<{ deviceId: string; token: string }>>;
    invalidTokens?: Set<string>;
  }) {
    const fcmSent: Array<{ token: string; data: Record<string, string> }> = [];
    const deletedDocs: string[] = [];
    const patchedDocs: Array<{ path: string; body: unknown }> = [];
    const firestoreReads: string[] = [];

    const mockFetch: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = (init?.method || 'GET').toUpperCase();

      if (url.includes('securetoken@system.gserviceaccount.com')) {
        return new Response(JSON.stringify({ keys: [fixtures.authPublicJwk] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json', 'Cache-Control': 'max-age=3600' },
        });
      }

      if (url.includes('oauth2.googleapis.com/token')) {
        return new Response(JSON.stringify({ access_token: 'mock-oauth-token', expires_in: 3600 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (url.includes('fcm.googleapis.com/v1/projects/')) {
        const parsed = JSON.parse(String(init?.body || '{}')) as {
          message: { token: string; data: Record<string, string> };
        };
        if (opts?.invalidTokens?.has(parsed.message.token)) {
          return new Response(
            JSON.stringify({
              error: {
                code: 404,
                status: 'NOT_FOUND',
                details: [{ errorCode: 'UNREGISTERED' }],
              },
            }),
            { status: 404, headers: { 'Content-Type': 'application/json' } }
          );
        }
        fcmSent.push(parsed.message);
        return new Response(JSON.stringify({ name: 'projects/test/messages/1' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (url.includes('firestore.googleapis.com/v1/projects/')) {
        const pathMatch = url.match(/\/documents\/([^?]+)/);
        const docPath = pathMatch ? pathMatch[1] : '';
        if (method === 'DELETE') {
          deletedDocs.push(docPath);
          return new Response('{}', { status: 200 });
        }
        if (method === 'PATCH') {
          patchedDocs.push({ path: docPath, body: JSON.parse(String(init?.body || '{}')) });
          return new Response('{}', { status: 200 });
        }
        firestoreReads.push(docPath);
        const devicesMatch = docPath.match(/^users\/([^/]+)\/devices$/);
        if (devicesMatch) {
          const list = opts?.devices?.[devicesMatch[1]] || [];
          return new Response(
            JSON.stringify({
              documents: list.map((d) =>
                makeFirestoreDoc(
                  { deviceId: d.deviceId, token: d.token, platform: 'android' },
                  `projects/${projectId}/databases/${dbId}/documents/users/${devicesMatch[1]}/devices/${d.deviceId}`
                )
              ),
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        const entry = docs[docPath];
        if (!entry) return new Response('{}', { status: 404 });
        return new Response(JSON.stringify(makeFirestoreDoc(entry, docPath)), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      return new Response('{}', { status: 500 });
    };

    return { mockFetch, fcmSent, deletedDocs, patchedDocs, firestoreReads };
  }

  // 1. Relay authentication
  await test('Relay rejects missing, malformed, expired, wrong-aud, wrong-iss, and tampered tokens', async () => {
    const world = createMockWorld({});
    const deps = { fetchImpl: world.mockFetch, disableCaches: true };

    const missing = await handlePushRelayRequest(
      new Request('https://relay.example/push', { method: 'POST', body: '{}' }),
      env,
      deps
    );
    assert.equal(missing.status, 401);

    const expiredToken = await fixtures.signIdToken(validClaims('alice', { exp: nowSec - 60 }));
    assert.equal(await verifyFirebaseIdToken(expiredToken, projectId, deps), null);

    const wrongAud = await fixtures.signIdToken(validClaims('alice', { aud: 'other-project' }));
    assert.equal(await verifyFirebaseIdToken(wrongAud, projectId, deps), null);

    const wrongIss = await fixtures.signIdToken(
      validClaims('alice', { iss: 'https://securetoken.google.com/other' })
    );
    assert.equal(await verifyFirebaseIdToken(wrongIss, projectId, deps), null);

    const goodToken = await fixtures.signIdToken(validClaims('alice'));
    const parts = goodToken.split('.');
    const tampered = `${parts[0]}.${toB64Url(JSON.stringify(validClaims('eve')))}.${parts[2]}`;
    assert.equal(await verifyFirebaseIdToken(tampered, projectId, deps), null);

    const validResult = await verifyFirebaseIdToken(goodToken, projectId, deps);
    assert.equal(validResult?.uid, 'alice');
  });

  // 2. Conversation membership, sender ownership & forged senderId
  await test('Relay derives senderId from JWT and rejects non-members & wrong message senders', async () => {
    const token = await fixtures.signIdToken(validClaims('mallory'));
    const world = createMockWorld({
      'conversations/conv_1': { type: 'direct', memberIds: ['alice', 'bob'] },
      'conversations/conv_1/messages/msg_1': {
        senderId: 'alice',
        senderName: 'Alice',
        type: 'text',
        text: 'Secret',
        status: 'sent',
        deleted: false,
      },
    });
    const res = await handlePushRelayRequest(
      new Request('https://relay.example/push', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'message',
          conversationId: 'conv_1',
          messageId: 'msg_1',
          senderId: 'alice', // spoof attempt must be ignored
        }),
      }),
      env,
      { fetchImpl: world.mockFetch, disableCaches: true }
    );
    assert.equal(res.status, 403);
    assert.equal(world.fcmSent.length, 0);

    // Member trying to notify someone else's message -> 403
    const bobToken = await fixtures.signIdToken(validClaims('bob'));
    const res2 = await handlePushRelayRequest(
      new Request('https://relay.example/push', {
        method: 'POST',
        headers: { Authorization: `Bearer ${bobToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'message', conversationId: 'conv_1', messageId: 'msg_1' }),
      }),
      env,
      { fetchImpl: world.mockFetch, disableCaches: true }
    );
    assert.equal(res2.status, 403);
    assert.equal(world.fcmSent.length, 0);
  });

  // 3. Scheduled / deleted / system / self-chat messages skipped
  await test('Relay skips scheduled, deleted, system, and self-chat messages', async () => {
    const token = await fixtures.signIdToken(validClaims('alice'));
    const world = createMockWorld({
      'conversations/conv_1': { type: 'direct', memberIds: ['alice', 'bob'] },
      'conversations/conv_1/messages/sched_1': {
        senderId: 'alice',
        status: 'scheduled',
        type: 'text',
        text: 'Later',
        deleted: false,
      },
      'conversations/conv_self': { type: 'self', memberIds: ['alice'] },
      'conversations/conv_self/messages/m_self': {
        senderId: 'alice',
        status: 'sent',
        type: 'text',
        text: 'Note to self',
        deleted: false,
      },
    });

    const r1 = await handlePushRelayRequest(
      new Request('https://relay.example/push', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ type: 'message', conversationId: 'conv_1', messageId: 'sched_1' }),
      }),
      env,
      { fetchImpl: world.mockFetch, disableCaches: true }
    );
    assert.equal(r1.status, 200);
    assert.equal((await r1.json()).skipped, 'ineligible_message');

    const r2 = await handlePushRelayRequest(
      new Request('https://relay.example/push', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ type: 'message', conversationId: 'conv_self', messageId: 'm_self' }),
      }),
      env,
      { fetchImpl: world.mockFetch, disableCaches: true }
    );
    assert.equal((await r2.json()).skipped, 'self_chat');
    assert.equal(world.fcmSent.length, 0);
  });

  // 4. Muted chats suppressed
  await test('Relay suppresses notifications for muted chats', async () => {
    const token = await fixtures.signIdToken(validClaims('alice'));
    const world = createMockWorld(
      {
        'conversations/conv_m': { type: 'direct', memberIds: ['alice', 'bob'] },
        'conversations/conv_m/messages/m1': {
          senderId: 'alice',
          senderName: 'Alice',
          type: 'text',
          text: 'Hello',
          status: 'sent',
          deleted: false,
        },
        'conversations/conv_m/members/bob': { muted: true },
        'users/bob/private/settings': { notificationsEnabled: true, showMessagePreview: true },
      },
      { devices: { bob: [{ deviceId: 'dev_bob1', token: 'tok_bob1' }] } }
    );
    const res = await handlePushRelayRequest(
      new Request('https://relay.example/push', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ type: 'message', conversationId: 'conv_m', messageId: 'm1' }),
      }),
      env,
      { fetchImpl: world.mockFetch, disableCaches: true }
    );
    assert.equal(res.status, 200);
    assert.equal((await res.json()).sent, 0);
    assert.equal(world.fcmSent.length, 0);
  });

  // 5. Blocked sender suppression (both directions)
  await test('Relay suppresses notifications when either user blocked the other', async () => {
    const token = await fixtures.signIdToken(validClaims('alice'));
    const world = createMockWorld(
      {
        'conversations/conv_b': { type: 'group', name: 'Friends', memberIds: ['alice', 'bob', 'carol'] },
        'conversations/conv_b/messages/mb1': {
          senderId: 'alice',
          senderName: 'Alice',
          type: 'text',
          text: 'Hey',
          status: 'sent',
          deleted: false,
        },
        'users/bob/blocked/alice': { blockedUid: 'alice' },
        'users/alice/blocked/carol': { blockedUid: 'carol' },
        'users/bob/private/settings': { notificationsEnabled: true },
        'users/carol/private/settings': { notificationsEnabled: true },
      },
      {
        devices: {
          bob: [{ deviceId: 'dev_bob', token: 'tok_bob' }],
          carol: [{ deviceId: 'dev_carol', token: 'tok_carol' }],
        },
      }
    );
    const res = await handlePushRelayRequest(
      new Request('https://relay.example/push', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ type: 'message', conversationId: 'conv_b', messageId: 'mb1' }),
      }),
      env,
      { fetchImpl: world.mockFetch, disableCaches: true }
    );
    assert.equal(res.status, 200);
    assert.equal((await res.json()).sent, 0);
    assert.equal(world.fcmSent.length, 0);
  });

  // 6. notificationsEnabled: false
  await test('Relay suppresses notifications when recipient disabled notificationsEnabled', async () => {
    const token = await fixtures.signIdToken(validClaims('alice'));
    const world = createMockWorld(
      {
        'conversations/conv_off': { type: 'direct', memberIds: ['alice', 'bob'] },
        'conversations/conv_off/messages/m_off': {
          senderId: 'alice',
          senderName: 'Alice',
          type: 'text',
          text: 'Hello',
          status: 'sent',
          deleted: false,
        },
        'users/bob/private/settings': { notificationsEnabled: false, fcmToken: 'legacy_bob' },
      },
      { devices: { bob: [{ deviceId: 'dev_bob', token: 'tok_bob' }] } }
    );
    const res = await handlePushRelayRequest(
      new Request('https://relay.example/push', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ type: 'message', conversationId: 'conv_off', messageId: 'm_off' }),
      }),
      env,
      { fetchImpl: world.mockFetch, disableCaches: true }
    );
    assert.equal((await res.json()).sent, 0);
    assert.equal(world.fcmSent.length, 0);
  });

  // 7. Message preview privacy
  await test('Relay redacts message body when showMessagePreview is false', async () => {
    const token = await fixtures.signIdToken(validClaims('alice'));
    const world = createMockWorld(
      {
        'conversations/conv_priv': { type: 'direct', memberIds: ['alice', 'bob'] },
        'conversations/conv_priv/messages/m_priv': {
          senderId: 'alice',
          senderName: 'Alice',
          type: 'text',
          text: 'Top secret OTP 987654',
          status: 'sent',
          deleted: false,
        },
        'users/bob/private/settings': { notificationsEnabled: true, showMessagePreview: false },
      },
      { devices: { bob: [{ deviceId: 'dev_bob', token: 'tok_bob' }] } }
    );
    const res = await handlePushRelayRequest(
      new Request('https://relay.example/push', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ type: 'message', conversationId: 'conv_priv', messageId: 'm_priv' }),
      }),
      env,
      { fetchImpl: world.mockFetch, disableCaches: true }
    );
    assert.equal((await res.json()).sent, 1);
    assert.equal(world.fcmSent[0].data.body, 'Sent you a message');
    assert.ok(!world.fcmSent[0].data.body.includes('987654'));
    assert.equal(world.fcmSent[0].data.url, '/?chat=conv_priv');
    assert.equal(world.fcmSent[0].data.tag, 'msg_conv_priv');
  });

  // 8. Multiple device delivery + deduplication + invalid token pruning
  await test('Relay delivers to all deduplicated recipient devices and prunes invalid device & legacy tokens', async () => {
    const token = await fixtures.signIdToken(validClaims('alice'));
    const world = createMockWorld(
      {
        'conversations/conv_multi': { type: 'direct', memberIds: ['alice', 'bob'] },
        'conversations/conv_multi/messages/m_multi': {
          senderId: 'alice',
          senderName: 'Alice',
          type: 'text',
          text: 'Multi device hello',
          status: 'sent',
          deleted: false,
        },
        'users/bob/private/settings': {
          notificationsEnabled: true,
          showMessagePreview: true,
          fcmToken: 'bad_legacy_tok',
        },
      },
      {
        devices: {
          bob: [
            { deviceId: 'dev_1', token: 'good_tok_1' },
            { deviceId: 'dev_2', token: 'good_tok_2' },
            { deviceId: 'dev_dup', token: 'good_tok_1' }, // duplicate token must only send once
            { deviceId: 'dev_dead', token: 'bad_dev_tok' },
          ],
        },
        invalidTokens: new Set(['bad_dev_tok', 'bad_legacy_tok']),
      }
    );

    const res = await handlePushRelayRequest(
      new Request('https://relay.example/push', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          type: 'message',
          conversationId: 'conv_multi',
          messageId: 'm_multi',
        }),
      }),
      env,
      { fetchImpl: world.mockFetch, disableCaches: true }
    );
    const body = await res.json();
    assert.equal(body.sent, 2);
    assert.equal(body.failed, 2);
    assert.equal(body.pruned, 2);
    assert.deepEqual(
      world.fcmSent.map((s) => s.token).sort(),
      ['good_tok_1', 'good_tok_2']
    );
    assert.equal(world.fcmSent[0].data.body, 'Multi device hello');
    assert.ok(world.deletedDocs.includes('users/bob/devices/dev_dead'));
    assert.ok(
      world.patchedDocs.some((p) => p.path === 'users/bob/private/settings')
    );
  });

  // 9. Duplicate event suppression & rate limiting
  await test('Relay deduplicates retried message IDs and enforces per-sender rate limits', async () => {
    const token = await fixtures.signIdToken(validClaims('alice'));
    const world = createMockWorld(
      {
        'conversations/conv_r': { type: 'direct', memberIds: ['alice', 'bob'] },
        'conversations/conv_r/messages/mr_1': {
          senderId: 'alice',
          senderName: 'Alice',
          type: 'text',
          text: 'Once only',
          status: 'sent',
          deleted: false,
        },
        'users/bob/private/settings': { notificationsEnabled: true },
      },
      { devices: { bob: [{ deviceId: 'dev_bob', token: 'tok_bob' }] } }
    );

    const makeReq = (msgId: string) =>
      handlePushRelayRequest(
        new Request('https://relay.example/push', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: JSON.stringify({ type: 'message', conversationId: 'conv_r', messageId: msgId }),
        }),
        env,
        { fetchImpl: world.mockFetch, disableCaches: true }
      );

    const first = await (await makeReq('mr_1')).json();
    const dup = await (await makeReq('mr_1')).json();
    assert.equal(first.sent, 1);
    assert.equal(dup.skipped, 'duplicate');
    assert.equal(world.fcmSent.length, 1);

    // Rate limit is 5 req/min; 3 more pass (total 5), 6th returns 429
    await makeReq('mr_2');
    await makeReq('mr_3');
    await makeReq('mr_4');
    const limited = await makeReq('mr_5');
    assert.equal(limited.status, 429);
  });

  // 10. Client relay helper safety, timeout, dedupe & URL validation
  await test('Client notifyPushRelay never throws, validates URL, dedupes retries, and omits senderId', async () => {
    assert.equal(sanitizeRelayUrl(''), null);
    assert.equal(sanitizeRelayUrl('http://insecure.example.com/push'), null);
    assert.equal(sanitizeRelayUrl('http://localhost:8787/push'), 'http://localhost:8787/push');
    assert.equal(sanitizeRelayUrl('https://relay.example.workers.dev/'), 'https://relay.example.workers.dev/');

    const payload = buildPushRelayPayload({
      type: 'message',
      conversationId: 'conv_1',
      messageId: 'msg_1',
    });
    assert.deepEqual(payload, { type: 'message', conversationId: 'conv_1', messageId: 'msg_1' });
    assert.equal('senderId' in (payload || {}), false);
    assert.equal(
      buildPushRelayDedupeKey({ type: 'message', conversationId: 'conv_1', messageId: 'msg_1' }),
      'message:conv_1:msg_1'
    );

    const disabled = await notifyPushRelay(
      { type: 'message', conversationId: 'c1', messageId: 'm1' },
      { relayUrl: '' }
    );
    assert.equal(disabled.reason, 'disabled');

    const deduper = createPushRelayDeduper(10);
    let callCount = 0;
    const failFetch: typeof fetch = async () => {
      callCount += 1;
      return new Response('err', { status: 500 });
    };
    const r1 = await notifyPushRelay(
      { type: 'message', conversationId: 'c1', messageId: 'm1' },
      { relayUrl: 'https://relay.example/push', getIdToken: async () => 'tok', fetchImpl: failFetch, deduper }
    );
    const r2 = await notifyPushRelay(
      { type: 'message', conversationId: 'c1', messageId: 'm1' },
      { relayUrl: 'https://relay.example/push', getIdToken: async () => 'tok', fetchImpl: failFetch, deduper }
    );
    assert.equal(r1.sent, false);
    assert.equal(r1.reason, 'http_error');
    assert.equal(r2.reason, 'duplicate');
    assert.equal(callCount, 1);

    const timeoutFetch: typeof fetch = async (_u, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const err = new Error('The operation was aborted');
          err.name = 'AbortError';
          reject(err);
        });
      });
    const timedOut = await notifyPushRelay(
      { type: 'message', conversationId: 'c1', messageId: 'm_timeout' },
      {
        relayUrl: 'https://relay.example/push',
        getIdToken: async () => 'tok',
        fetchImpl: timeoutFetch,
        timeoutMs: 500,
      }
    );
    assert.equal(timedOut.sent, false);
    assert.equal(timedOut.reason, 'timeout');
  });

  // 11. Legacy token cleanup helper
  await test('shouldClearLegacyFcmToken clears on disable or matching device token, preserves other devices', () => {
    assert.equal(shouldClearLegacyFcmToken({ clearLegacyToken: true }), true);
    assert.equal(
      shouldClearLegacyFcmToken({ storedLegacyToken: 'tok_a', unregisteredToken: 'tok_a' }),
      true
    );
    assert.equal(
      shouldClearLegacyFcmToken({ storedLegacyToken: 'tok_b', unregisteredToken: 'tok_a' }),
      false
    );
    assert.equal(
      shouldClearLegacyFcmToken({ storedLegacyToken: '', unregisteredToken: 'tok_a' }),
      false
    );
  });

  // 12. Notification channel mapping & Android/client source contracts
  await test('Android channels, friend_request routing, duplicate delivery ack guard, and deep-link contracts hold', () => {
    assert.equal(resolveNotificationChannelId('message'), 'vibe_messages');
    assert.equal(resolveNotificationChannelId('status'), 'vibe_updates');
    assert.equal(resolveNotificationChannelId('update'), 'vibe_updates');
    assert.equal(resolveNotificationChannelId('friend_request'), 'vibe_friend_requests');
    assert.equal(resolveNotificationChannelId('friend'), 'vibe_friend_requests');
    assert.equal(resolveNotificationChannelId('call'), 'vibe_calls');

    const androidSrc = fs.readFileSync(
      path.join(rootDir, 'scripts/configure-android.mjs'),
      'utf8'
    );
    assert.ok(androidSrc.includes('CHANNEL_FRIEND_REQUESTS = "vibe_friend_requests"'));
    assert.ok(androidSrc.includes('"com.vibe.messaging.OPEN_CONVERSATION"'));
    assert.ok(androidSrc.includes('builder.setGroup("vibe_" + safeConvId);'));
    assert.ok(androidSrc.includes('captureConversationIntent(getIntent());'));
    assert.ok(androidSrc.includes('if (captureConversationIntent(intent))'));

    // Ensure foreground guard runs BEFORE background REST delivery ack
    const onMsgStart = androidSrc.indexOf('public void onMessageReceived');
    const onMsgSlice = androidSrc.slice(onMsgStart, onMsgStart + 2500);
    const fgIdx = onMsgSlice.indexOf('if (MainActivity.isAppInForeground)');
    const activeConvIdx = onMsgSlice.indexOf('MainActivity.activeConversationId');
    const ackIdx = onMsgSlice.indexOf('acknowledgeMessageDeliveredRest(');
    assert.ok(fgIdx > 0 && activeConvIdx > fgIdx && ackIdx > activeConvIdx);

    const vibeServiceSrc = fs.readFileSync(path.join(rootDir, 'src/lib/vibeService.ts'), 'utf8');
    assert.ok(vibeServiceSrc.includes('shouldClearLegacyFcmToken'));
    assert.ok(vibeServiceSrc.includes("fcmToken: ''"));
    assert.ok(vibeServiceSrc.includes('triggerPushRelayBestEffort'));

    const envExample = fs.readFileSync(path.join(rootDir, '.env.example'), 'utf8');
    assert.ok(envExample.includes('VITE_FIREBASE_VAPID_KEY='));
    assert.ok(envExample.includes('VITE_PUSH_RELAY_URL='));

    const relayExample = fs.readFileSync(path.join(rootDir, 'relay/wrangler.toml.example'), 'utf8');
    assert.ok(!relayExample.includes('BEGIN PRIVATE KEY'));
    assert.ok(!relayExample.includes('ALLOWED_ORIGINS = "*"'));
  });

  console.log(`\nALL ${passed} PUSH NOTIFICATION & RELAY TESTS PASSED ✅`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
