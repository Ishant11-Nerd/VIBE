export interface RelayEnv {
  FIREBASE_PROJECT_ID: string;
  FIRESTORE_DATABASE_ID: string;
  /** JSON string of Google Cloud Service Account key stored ONLY in protected Worker Secrets. */
  FIREBASE_SERVICE_ACCOUNT_JSON: string;
  /** Comma-separated allowed browser/WebView origins (no wildcard '*' allowed). */
  ALLOWED_ORIGINS?: string;
  /** Optional per-sender rate limit per 60 seconds (default: 30). */
  RATE_LIMIT_PER_MINUTE?: string;
}

export interface RelayDependencies {
  fetchImpl?: typeof fetch;
  nowMs?: () => number;
  /** Optional pre-loaded JWK cache for tests */
  jwksUrl?: string;
  disableCaches?: boolean;
}

interface ServiceAccountCreds {
  client_email: string;
  private_key: string;
  token_uri?: string;
}

interface ResolvedToken {
  uid: string;
  deviceId: string | null; // null => legacy private/settings.fcmToken
  token: string;
}

interface FirestoreFieldValue {
  stringValue?: string;
  booleanValue?: boolean;
  integerValue?: string;
  doubleValue?: number;
  nullValue?: null;
  arrayValue?: { values?: FirestoreFieldValue[] };
  mapValue?: { fields?: Record<string, FirestoreFieldValue> };
}

interface FirestoreDoc {
  name?: string;
  fields?: Record<string, FirestoreFieldValue>;
}

export interface RelayStats {
  ok: boolean;
  sent?: number;
  failed?: number;
  pruned?: number;
  skipped?: string;
  error?: string;
}

const DEFAULT_JWKS_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const MAX_RECIPIENTS = 50;
const MAX_DEVICES_PER_USER = 20;
const MAX_BODY_BYTES = 4096;
const DEDUPE_TTL_MS = 5 * 60 * 1000;
const RATE_WINDOW_MS = 60 * 1000;

interface JwkCacheEntry {
  keys: Array<JsonWebKey & { kid?: string; alg?: string }>;
  expiresAtMs: number;
}

interface AccessTokenCacheEntry {
  token: string;
  expiresAtMs: number;
}

let cachedJwks: JwkCacheEntry | null = null;
let cachedAccessToken: AccessTokenCacheEntry | null = null;
const rateBuckets = new Map<string, { count: number; resetAtMs: number }>();
const recentEvents = new Map<string, number>();

export function resetRelayCachesForTests(): void {
  cachedJwks = null;
  cachedAccessToken = null;
  rateBuckets.clear();
  recentEvents.clear();
}

function base64UrlToUint8Array(input: string): Uint8Array {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function uint8ArrayToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function jsonToBase64Url(obj: unknown): string {
  return uint8ArrayToBase64Url(new TextEncoder().encode(JSON.stringify(obj)));
}

function pemToArrayBuffer(pem: string): ArrayBuffer {
  const stripped = pem
    .replace(/-----BEGIN [A-Z ]+-----/g, '')
    .replace(/-----END [A-Z ]+-----/g, '')
    .replace(/\s+/g, '');
  const binary = atob(stripped);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function safeId(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return SAFE_ID_RE.test(trimmed) ? trimmed : null;
}

function str(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function fromFirestoreValue(fv: FirestoreFieldValue | undefined): unknown {
  if (!fv) return undefined;
  if ('stringValue' in fv) return fv.stringValue;
  if ('booleanValue' in fv) return fv.booleanValue;
  if ('integerValue' in fv) return Number(fv.integerValue);
  if ('doubleValue' in fv) return fv.doubleValue;
  if ('nullValue' in fv) return null;
  if ('arrayValue' in fv) {
    return (fv.arrayValue?.values || []).map((v) => fromFirestoreValue(v));
  }
  if ('mapValue' in fv) {
    const out: Record<string, unknown> = {};
    const fields = fv.mapValue?.fields || {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = fromFirestoreValue(v);
    }
    return out;
  }
  return undefined;
}

function docToPlainObject(doc: FirestoreDoc | null): Record<string, unknown> | null {
  if (!doc || !doc.fields) return null;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(doc.fields)) {
    out[k] = fromFirestoreValue(v);
  }
  return out;
}

export function formatMessagePreview(msg: Record<string, unknown>, showPreview: boolean): string {
  if (!showPreview) return 'Sent you a message';
  const type = str(msg.type);
  if (type === 'image') return 'Sent a photo';
  if (type === 'video') return 'Sent a video';
  if (type === 'voice') return 'Sent a voice message';
  if (type === 'file') {
    const name = str(msg.mediaName);
    return name ? `Sent a file: ${name.slice(0, 60)}` : 'Sent a file';
  }
  if (type === 'love') return 'Sent a Heart Note';
  const rawText = str(msg.text);
  if (!rawText) return 'Sent a message';
  return rawText.length > 140 ? `${rawText.slice(0, 137)}...` : rawText;
}

function parseAllowedOrigin(request: Request, env: RelayEnv): string | null {
  const origin = request.headers.get('Origin');
  if (!origin) return null;
  const rawList = (env.ALLOWED_ORIGINS || '').trim();
  if (!rawList) return null;
  const allowed = rawList
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s && s !== '*');
  return allowed.includes(origin) ? origin : null;
}

function jsonResponse(
  body: RelayStats,
  status: number,
  corsOrigin: string | null
): Response {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  };
  if (corsOrigin) {
    headers['Access-Control-Allow-Origin'] = corsOrigin;
    headers['Vary'] = 'Origin';
  }
  return new Response(JSON.stringify(body), { status, headers });
}

function checkRateLimit(uid: string, limitPerMinute: number, nowMs: number): boolean {
  const existing = rateBuckets.get(uid);
  if (!existing || existing.resetAtMs <= nowMs) {
    if (rateBuckets.size > 2000) {
      for (const [k, v] of rateBuckets) {
        if (v.resetAtMs <= nowMs) rateBuckets.delete(k);
      }
    }
    rateBuckets.set(uid, { count: 1, resetAtMs: nowMs + RATE_WINDOW_MS });
    return true;
  }
  if (existing.count >= limitPerMinute) {
    return false;
  }
  existing.count += 1;
  return true;
}

function claimEventDedupe(key: string, nowMs: number): boolean {
  const expiry = recentEvents.get(key);
  if (expiry && expiry > nowMs) {
    return false;
  }
  if (recentEvents.size > 4000) {
    for (const [k, exp] of recentEvents) {
      if (exp <= nowMs) recentEvents.delete(k);
    }
  }
  recentEvents.set(key, nowMs + DEDUPE_TTL_MS);
  return true;
}

async function fetchJwks(
  fetchImpl: typeof fetch,
  jwksUrl: string,
  nowMs: number,
  disableCaches: boolean
): Promise<Array<JsonWebKey & { kid?: string; alg?: string }>> {
  if (!disableCaches && cachedJwks && cachedJwks.expiresAtMs > nowMs) {
    return cachedJwks.keys;
  }
  const res = await fetchImpl(jwksUrl, { method: 'GET' });
  if (!res.ok) {
    throw new Error('Failed to load Firebase public signing keys');
  }
  const data = (await res.json()) as {
    keys?: Array<JsonWebKey & { kid?: string; alg?: string }>;
  };
  const keys = Array.isArray(data.keys) ? data.keys : [];
  let maxAgeSec = 3600;
  const cacheControl = res.headers.get('Cache-Control') || '';
  const match = cacheControl.match(/max-age=(\d+)/i);
  if (match) {
    maxAgeSec = Math.max(60, Math.min(Number(match[1]), 86400));
  }
  if (!disableCaches) {
    cachedJwks = { keys, expiresAtMs: nowMs + maxAgeSec * 1000 };
  }
  return keys;
}

export async function verifyFirebaseIdToken(
  token: string,
  projectId: string,
  deps: RelayDependencies = {}
): Promise<{ uid: string } | null> {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;

  let header: Record<string, unknown>;
  let payload: Record<string, unknown>;
  try {
    header = JSON.parse(new TextDecoder().decode(base64UrlToUint8Array(headerB64)));
    payload = JSON.parse(new TextDecoder().decode(base64UrlToUint8Array(payloadB64)));
  } catch {
    return null;
  }

  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    return null;
  }

  const nowMs = deps.nowMs ? deps.nowMs() : Date.now();
  const nowSec = Math.floor(nowMs / 1000);
  const expectedIssuer = `https://securetoken.google.com/${projectId}`;

  if (payload.aud !== projectId) return null;
  if (payload.iss !== expectedIssuer) return null;
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) return null;
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 60) return null;
  const uid = safeId(payload.sub);
  if (!uid) return null;

  const fetchImpl = deps.fetchImpl ?? fetch;
  const jwksUrl = deps.jwksUrl ?? DEFAULT_JWKS_URL;
  let keys: Array<JsonWebKey & { kid?: string; alg?: string }>;
  try {
    keys = await fetchJwks(fetchImpl, jwksUrl, nowMs, Boolean(deps.disableCaches));
  } catch {
    return null;
  }

  const jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk) return null;

  try {
    const key = await crypto.subtle.importKey(
      'jwk',
      jwk,
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify']
    );
    const signingInput = new TextEncoder().encode(`${headerB64}.${payloadB64}`);
    const signature = base64UrlToUint8Array(sigB64);
    const sigCopy = new Uint8Array(signature.byteLength);
    sigCopy.set(signature);
    const valid = await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      key,
      sigCopy,
      signingInput
    );
    return valid ? { uid } : null;
  } catch {
    return null;
  }
}

async function getServiceAccessToken(
  env: RelayEnv,
  fetchImpl: typeof fetch,
  nowMs: number,
  disableCaches: boolean
): Promise<string> {
  if (!disableCaches && cachedAccessToken && cachedAccessToken.expiresAtMs > nowMs + 60_000) {
    return cachedAccessToken.token;
  }
  const creds = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON) as ServiceAccountCreds;
  if (!creds.client_email || !creds.private_key) {
    throw new Error('Missing service account credentials');
  }
  const tokenUri = creds.token_uri || 'https://oauth2.googleapis.com/token';
  const iat = Math.floor(nowMs / 1000);
  const exp = iat + 3600;
  const header = jsonToBase64Url({ alg: 'RS256', typ: 'JWT' });
  const claim = jsonToBase64Url({
    iss: creds.client_email,
    scope:
      'https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/firebase.messaging',
    aud: tokenUri,
    iat,
    exp,
  });
  const signingInput = `${header}.${claim}`;
  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemToArrayBuffer(creds.private_key),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    key,
    new TextEncoder().encode(signingInput)
  );
  const assertion = `${signingInput}.${uint8ArrayToBase64Url(new Uint8Array(sig))}`;

  const res = await fetchImpl(tokenUri, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `grant_type=${encodeURIComponent(
      'urn:ietf:params:oauth:grant-type:jwt-bearer'
    )}&assertion=${encodeURIComponent(assertion)}`,
  });
  if (!res.ok) {
    throw new Error(`OAuth token exchange failed (${res.status})`);
  }
  const data = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!data.access_token) {
    throw new Error('OAuth token missing');
  }
  const expiresInSec = typeof data.expires_in === 'number' ? data.expires_in : 3600;
  if (!disableCaches) {
    cachedAccessToken = {
      token: data.access_token,
      expiresAtMs: nowMs + expiresInSec * 1000,
    };
  }
  return data.access_token;
}

function firestoreBaseUrl(env: RelayEnv): string {
  const dbId = env.FIRESTORE_DATABASE_ID || '(default)';
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    env.FIREBASE_PROJECT_ID
  )}/databases/${encodeURIComponent(dbId)}/documents`;
}

async function getFirestoreDoc(
  env: RelayEnv,
  accessToken: string,
  docPath: string,
  fetchImpl: typeof fetch
): Promise<Record<string, unknown> | null> {
  const res = await fetchImpl(`${firestoreBaseUrl(env)}/${docPath}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`Firestore read failed (${res.status})`);
  }
  const doc = (await res.json()) as FirestoreDoc;
  return docToPlainObject(doc);
}

async function listUserDeviceDocs(
  env: RelayEnv,
  accessToken: string,
  uid: string,
  fetchImpl: typeof fetch
): Promise<Array<{ deviceId: string; data: Record<string, unknown> }>> {
  const res = await fetchImpl(
    `${firestoreBaseUrl(env)}/users/${encodeURIComponent(uid)}/devices?pageSize=${MAX_DEVICES_PER_USER}`,
    {
      method: 'GET',
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (res.status === 404) return [];
  if (!res.ok) {
    throw new Error(`Firestore device list failed (${res.status})`);
  }
  const body = (await res.json()) as { documents?: FirestoreDoc[] };
  const docs = Array.isArray(body.documents) ? body.documents : [];
  const out: Array<{ deviceId: string; data: Record<string, unknown> }> = [];
  for (const doc of docs) {
    const name = doc.name || '';
    const deviceId = name.split('/').pop() || '';
    const data = docToPlainObject(doc);
    if (deviceId && data) {
      out.push({ deviceId, data });
    }
  }
  return out;
}

async function pruneInvalidToken(
  env: RelayEnv,
  accessToken: string,
  target: ResolvedToken,
  fetchImpl: typeof fetch
): Promise<boolean> {
  try {
    if (target.deviceId) {
      const res = await fetchImpl(
        `${firestoreBaseUrl(env)}/users/${encodeURIComponent(
          target.uid
        )}/devices/${encodeURIComponent(target.deviceId)}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${accessToken}` },
        }
      );
      return res.ok || res.status === 404;
    }
    const res = await fetchImpl(
      `${firestoreBaseUrl(env)}/users/${encodeURIComponent(
        target.uid
      )}/private/settings?updateMask.fieldPaths=fcmToken`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ fields: { fcmToken: { stringValue: '' } } }),
      }
    );
    return res.ok;
  } catch {
    return false;
  }
}

function isInvalidFcmTokenError(status: number, errorBody: unknown): boolean {
  if (status !== 404 && status !== 400) return false;
  const serialized = JSON.stringify(errorBody || '').toUpperCase();
  if (serialized.includes('UNREGISTERED')) return true;
  if (
    status === 400 &&
    serialized.includes('INVALID_ARGUMENT') &&
    (serialized.includes('REGISTRATION TOKEN') || serialized.includes('NOT A VALID FCM'))
  ) {
    return true;
  }
  return false;
}

async function sendFcmDataMessage(
  env: RelayEnv,
  accessToken: string,
  target: ResolvedToken,
  data: Record<string, string>,
  fetchImpl: typeof fetch
): Promise<{ ok: boolean; invalidToken?: boolean }> {
  const endpoint = `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(
    env.FIREBASE_PROJECT_ID
  )}/messages:send`;
  const res = await fetchImpl(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      message: {
        token: target.token,
        data,
        android: {
          priority: 'HIGH',
          ttl: '604800s',
        },
        webpush: {
          headers: {
            Urgency: 'high',
            TTL: '604800',
          },
        },
      },
    }),
  });
  if (res.ok) return { ok: true };
  let errJson: unknown = null;
  try {
    errJson = await res.json();
  } catch {
    errJson = null;
  }
  return {
    ok: false,
    invalidToken: isInvalidFcmTokenError(res.status, errJson),
  };
}

async function resolveRecipientTokens(
  env: RelayEnv,
  accessToken: string,
  recipientUid: string,
  senderId: string,
  conversationId: string | undefined,
  fetchImpl: typeof fetch
): Promise<{ tokens: ResolvedToken[]; showPreview: boolean }> {
  if (!recipientUid || recipientUid === senderId) {
    return { tokens: [], showPreview: true };
  }

  const [blockDoc, reverseBlockDoc, settingsDoc, deviceDocs, memberDoc] = await Promise.all([
    getFirestoreDoc(env, accessToken, `users/${recipientUid}/blocked/${senderId}`, fetchImpl),
    getFirestoreDoc(env, accessToken, `users/${senderId}/blocked/${recipientUid}`, fetchImpl),
    getFirestoreDoc(env, accessToken, `users/${recipientUid}/private/settings`, fetchImpl),
    listUserDeviceDocs(env, accessToken, recipientUid, fetchImpl),
    conversationId
      ? getFirestoreDoc(
          env,
          accessToken,
          `conversations/${conversationId}/members/${recipientUid}`,
          fetchImpl
        )
      : Promise.resolve(null),
  ]);

  if (blockDoc || reverseBlockDoc) {
    return { tokens: [], showPreview: false };
  }

  if (memberDoc && memberDoc.muted === true) {
    return { tokens: [], showPreview: false };
  }

  if (settingsDoc && settingsDoc.notificationsEnabled === false) {
    return { tokens: [], showPreview: false };
  }

  const showPreview = settingsDoc ? settingsDoc.showMessagePreview !== false : true;
  const seen = new Set<string>();
  const tokens: ResolvedToken[] = [];

  for (const dev of deviceDocs) {
    const token = str(dev.data.token);
    if (token && !seen.has(token)) {
      seen.add(token);
      tokens.push({ uid: recipientUid, deviceId: dev.deviceId, token });
    }
  }

  const legacyToken = settingsDoc ? str(settingsDoc.fcmToken) : '';
  if (legacyToken && !seen.has(legacyToken)) {
    seen.add(legacyToken);
    tokens.push({ uid: recipientUid, deviceId: null, token: legacyToken });
  }

  return { tokens, showPreview };
}

export async function handlePushRelayRequest(
  request: Request,
  env: RelayEnv,
  deps: RelayDependencies = {}
): Promise<Response> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const nowMs = deps.nowMs ? deps.nowMs() : Date.now();
  const corsOrigin = parseAllowedOrigin(request, env);

  if (request.method === 'OPTIONS') {
    if (!corsOrigin) {
      return new Response(null, { status: 403 });
    }
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': corsOrigin,
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Authorization, Content-Type',
        'Access-Control-Max-Age': '600',
        Vary: 'Origin',
      },
    });
  }

  if (request.method !== 'POST') {
    return jsonResponse({ ok: false, error: 'method_not_allowed' }, 405, corsOrigin);
  }

  if (!env.FIREBASE_PROJECT_ID || !env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    return jsonResponse({ ok: false, error: 'relay_not_configured' }, 503, corsOrigin);
  }

  const authHeader = request.headers.get('Authorization') || '';
  if (!authHeader.startsWith('Bearer ')) {
    return jsonResponse({ ok: false, error: 'missing_auth_token' }, 401, corsOrigin);
  }
  const idToken = authHeader.slice(7).trim();
  if (!idToken) {
    return jsonResponse({ ok: false, error: 'missing_auth_token' }, 401, corsOrigin);
  }

  const verified = await verifyFirebaseIdToken(idToken, env.FIREBASE_PROJECT_ID, deps);
  if (!verified) {
    return jsonResponse({ ok: false, error: 'invalid_auth_token' }, 401, corsOrigin);
  }
  const verifiedUid = verified.uid;

  const limitPerMin = Math.max(1, Math.min(Number(env.RATE_LIMIT_PER_MINUTE || 30), 120));
  if (!checkRateLimit(verifiedUid, limitPerMin, nowMs)) {
    return jsonResponse({ ok: false, error: 'rate_limited' }, 429, corsOrigin);
  }

  const rawBody = await request.text();
  if (rawBody.length > MAX_BODY_BYTES) {
    return jsonResponse({ ok: false, error: 'payload_too_large' }, 413, corsOrigin);
  }

  let body: Record<string, unknown>;
  try {
    body = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    return jsonResponse({ ok: false, error: 'invalid_json' }, 400, corsOrigin);
  }

  const eventType = str(body.type);
  if (eventType !== 'message' && eventType !== 'friend_request') {
    return jsonResponse({ ok: false, error: 'unsupported_type' }, 400, corsOrigin);
  }

  let accessToken: string;
  try {
    accessToken = await getServiceAccessToken(
      env,
      fetchImpl,
      nowMs,
      Boolean(deps.disableCaches)
    );
  } catch {
    return jsonResponse({ ok: false, error: 'backend_auth_error' }, 502, corsOrigin);
  }

  if (eventType === 'friend_request') {
    const requestId = safeId(body.requestId);
    if (!requestId) {
      return jsonResponse({ ok: false, error: 'invalid_request_id' }, 400, corsOrigin);
    }
    const dedupeKey = `${verifiedUid}:friend_request:${requestId}`;
    if (!claimEventDedupe(dedupeKey, nowMs)) {
      return jsonResponse({ ok: true, sent: 0, skipped: 'duplicate' }, 200, corsOrigin);
    }
    let reqDoc: Record<string, unknown> | null;
    try {
      reqDoc = await getFirestoreDoc(env, accessToken, `friendRequests/${requestId}`, fetchImpl);
    } catch {
      return jsonResponse({ ok: false, error: 'firestore_read_error' }, 502, corsOrigin);
    }
    if (!reqDoc) {
      return jsonResponse({ ok: false, error: 'not_found' }, 404, corsOrigin);
    }
    if (str(reqDoc.fromUid) !== verifiedUid) {
      return jsonResponse({ ok: false, error: 'forbidden' }, 403, corsOrigin);
    }
    if (str(reqDoc.status) !== 'pending') {
      return jsonResponse({ ok: true, sent: 0, skipped: 'not_pending' }, 200, corsOrigin);
    }
    const toUid = safeId(reqDoc.toUid);
    if (!toUid || toUid === verifiedUid) {
      return jsonResponse({ ok: true, sent: 0, skipped: 'no_recipients' }, 200, corsOrigin);
    }
    const { tokens } = await resolveRecipientTokens(
      env,
      accessToken,
      toUid,
      verifiedUid,
      undefined,
      fetchImpl
    );
    const senderLabel = str(reqDoc.fromDisplayName) || str(reqDoc.fromUsername) || 'Someone';
    let sent = 0;
    let failed = 0;
    let pruned = 0;
    for (const target of tokens) {
      const res = await sendFcmDataMessage(
        env,
        accessToken,
        target,
        {
          type: 'friend_request',
          senderId: verifiedUid,
          title: senderLabel,
          body: 'Sent you a friend request on VIBE',
          tag: `req_${requestId}`,
          url: '/',
        },
        fetchImpl
      );
      if (res.ok) {
        sent += 1;
      } else {
        failed += 1;
        if (res.invalidToken) {
          const ok = await pruneInvalidToken(env, accessToken, target, fetchImpl);
          if (ok) pruned += 1;
        }
      }
    }
    return jsonResponse({ ok: true, sent, failed, pruned }, 200, corsOrigin);
  }

  // Message push flow
  const conversationId = safeId(body.conversationId);
  const messageId = safeId(body.messageId);
  if (!conversationId || !messageId) {
    return jsonResponse({ ok: false, error: 'invalid_ids' }, 400, corsOrigin);
  }

  const dedupeKey = `${verifiedUid}:message:${conversationId}:${messageId}`;
  if (!claimEventDedupe(dedupeKey, nowMs)) {
    return jsonResponse({ ok: true, sent: 0, skipped: 'duplicate' }, 200, corsOrigin);
  }

  let convDoc: Record<string, unknown> | null;
  let msgDoc: Record<string, unknown> | null;
  try {
    [convDoc, msgDoc] = await Promise.all([
      getFirestoreDoc(env, accessToken, `conversations/${conversationId}`, fetchImpl),
      getFirestoreDoc(
        env,
        accessToken,
        `conversations/${conversationId}/messages/${messageId}`,
        fetchImpl
      ),
    ]);
  } catch {
    return jsonResponse({ ok: false, error: 'firestore_read_error' }, 502, corsOrigin);
  }

  if (!convDoc || !msgDoc) {
    return jsonResponse({ ok: false, error: 'not_found' }, 404, corsOrigin);
  }

  const memberIds = Array.isArray(convDoc.memberIds)
    ? convDoc.memberIds.filter((id): id is string => typeof id === 'string' && SAFE_ID_RE.test(id))
    : [];

  if (!memberIds.includes(verifiedUid)) {
    return jsonResponse({ ok: false, error: 'forbidden_not_member' }, 403, corsOrigin);
  }

  if (str(msgDoc.senderId) !== verifiedUid) {
    return jsonResponse({ ok: false, error: 'forbidden_not_sender' }, 403, corsOrigin);
  }

  if (str(convDoc.type) === 'self') {
    return jsonResponse({ ok: true, sent: 0, skipped: 'self_chat' }, 200, corsOrigin);
  }

  if (str(msgDoc.status) !== 'sent' || msgDoc.deleted === true || str(msgDoc.type) === 'system') {
    return jsonResponse({ ok: true, sent: 0, skipped: 'ineligible_message' }, 200, corsOrigin);
  }

  const recipientIds = memberIds
    .filter((uid) => uid !== verifiedUid)
    .slice(0, MAX_RECIPIENTS);

  if (recipientIds.length === 0) {
    return jsonResponse({ ok: true, sent: 0, skipped: 'no_recipients' }, 200, corsOrigin);
  }

  const senderName = str(msgDoc.senderName) || 'VIBE';
  const groupName = str(convDoc.type) === 'group' ? str(convDoc.name) : '';
  const url = `/?chat=${encodeURIComponent(conversationId)}`;

  const perRecipient = await Promise.all(
    recipientIds.map((uid) =>
      resolveRecipientTokens(env, accessToken, uid, verifiedUid, conversationId, fetchImpl)
    )
  );

  const sendJobs: Array<{ target: ResolvedToken; data: Record<string, string> }> = [];
  for (const res of perRecipient) {
    if (res.tokens.length === 0) continue;
    const title = res.showPreview
      ? groupName
        ? `${senderName} in ${groupName}`
        : senderName
      : groupName || senderName;
    const bodyText = formatMessagePreview(msgDoc, res.showPreview);
    for (const target of res.tokens) {
      sendJobs.push({
        target,
        data: {
          type: 'message',
          conversationId,
          messageId,
          senderId: verifiedUid,
          tag: `msg_${conversationId}`,
          title,
          body: bodyText,
          url,
        },
      });
    }
  }

  let sent = 0;
  let failed = 0;
  let pruned = 0;

  const results = await Promise.all(
    sendJobs.map(async (job) => {
      const outcome = await sendFcmDataMessage(env, accessToken, job.target, job.data, fetchImpl);
      if (!outcome.ok && outcome.invalidToken) {
        const cleaned = await pruneInvalidToken(env, accessToken, job.target, fetchImpl);
        return { ...outcome, cleaned };
      }
      return { ...outcome, cleaned: false };
    })
  );

  for (const r of results) {
    if (r.ok) sent += 1;
    else failed += 1;
    if (r.cleaned) pruned += 1;
  }

  return jsonResponse({ ok: true, sent, failed, pruned }, 200, corsOrigin);
}
