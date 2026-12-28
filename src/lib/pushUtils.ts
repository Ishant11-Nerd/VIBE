export type PushRelayEventType = 'message' | 'friend_request';

export interface PushRelayRequestInput {
  type: PushRelayEventType;
  conversationId?: string;
  messageId?: string;
  requestId?: string;
}

export interface PushRelayResult {
  sent: boolean;
  skipped?: boolean;
  reason?:
    | 'disabled'
    | 'invalid_url'
    | 'invalid_payload'
    | 'duplicate'
    | 'no_auth_token'
    | 'http_error'
    | 'network_error'
    | 'timeout';
  status?: number;
}

const SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

export function isValidPushEntityId(id: unknown): id is string {
  return typeof id === 'string' && SAFE_ID_RE.test(id.trim());
}

/**
 * Only allows https:// URLs in production, plus http://localhost or http://127.0.0.1 for local dev testing.
 */
export function sanitizeRelayUrl(rawUrl: string | undefined | null): string | null {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    const isLocalHttp =
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
    if (parsed.protocol !== 'https:' && !isLocalHttp) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Builds the minimal relay request payload.
 * Intentionally NEVER includes senderId — the backend derives it strictly from the verified Firebase ID token.
 */
export function buildPushRelayPayload(
  input: PushRelayRequestInput
): Record<string, string> | null {
  if (input.type === 'message') {
    const conversationId = (input.conversationId || '').trim();
    const messageId = (input.messageId || '').trim();
    if (!isValidPushEntityId(conversationId) || !isValidPushEntityId(messageId)) {
      return null;
    }
    return {
      type: 'message',
      conversationId,
      messageId,
    };
  }
  if (input.type === 'friend_request') {
    const requestId = (input.requestId || '').trim();
    if (!isValidPushEntityId(requestId)) {
      return null;
    }
    return {
      type: 'friend_request',
      requestId,
    };
  }
  return null;
}

export function buildPushRelayDedupeKey(input: PushRelayRequestInput): string | null {
  const payload = buildPushRelayPayload(input);
  if (!payload) return null;
  if (payload.type === 'message') {
    return `message:${payload.conversationId}:${payload.messageId}`;
  }
  return `friend_request:${payload.requestId}`;
}

export function createPushRelayDeduper(maxEntries = 300) {
  const seen = new Set<string>();
  return {
    /** Returns true if key is new and marks it as seen; false if already seen. */
    claim(key: string): boolean {
      if (!key) return false;
      if (seen.has(key)) return false;
      if (seen.size >= maxEntries) {
        const oldest = seen.values().next().value;
        if (oldest !== undefined) seen.delete(oldest);
      }
      seen.add(key);
      return true;
    },
    release(key: string): void {
      seen.delete(key);
    },
    has(key: string): boolean {
      return seen.has(key);
    },
    clear(): void {
      seen.clear();
    },
  };
}

const defaultDeduper = createPushRelayDeduper(300);

/**
 * Decides whether legacy `users/{uid}/private/settings.fcmToken` should be cleared when unregistering.
 * - Always clears when `clearLegacyToken` is explicitly true (e.g. user disabled all notifications).
 * - Otherwise clears if the stored legacy token matches the token of the device being removed,
 *   or if the caller doesn't know the legacy token (only when `clearOnUnknown` is true).
 */
export function shouldClearLegacyFcmToken(params: {
  clearLegacyToken?: boolean;
  storedLegacyToken?: string | null;
  unregisteredToken?: string | null;
  clearOnLogoutIfNoOtherDevices?: boolean;
}): boolean {
  if (params.clearLegacyToken === true) return true;
  const stored = (params.storedLegacyToken || '').trim();
  const unregistered = (params.unregisteredToken || '').trim();
  if (stored && unregistered && stored === unregistered) return true;
  if (params.clearOnLogoutIfNoOtherDevices === true && !stored) return false;
  if (params.clearOnLogoutIfNoOtherDevices === true && !unregistered) return true;
  return false;
}

/**
 * Mirrors Android `MainActivity.showNotificationFromContext` channel routing for unit tests & consistency.
 */
export function resolveNotificationChannelId(
  type: string
): 'vibe_messages' | 'vibe_updates' | 'vibe_friend_requests' | 'vibe_calls' {
  const clean = (type || '').trim().toLowerCase();
  if (clean === 'call' || clean === 'incoming_call') return 'vibe_calls';
  if (clean === 'friend' || clean === 'friend_request') return 'vibe_friend_requests';
  if (clean === 'update' || clean === 'status') return 'vibe_updates';
  return 'vibe_messages';
}

export async function notifyPushRelay(
  input: PushRelayRequestInput,
  options?: {
    relayUrl?: string;
    getIdToken?: () => Promise<string | null | undefined>;
    fetchImpl?: typeof fetch;
    timeoutMs?: number;
    deduper?: ReturnType<typeof createPushRelayDeduper>;
  }
): Promise<PushRelayResult> {
  const rawUrl =
    options?.relayUrl ??
    ((typeof import.meta !== 'undefined'
      ? (import.meta.env?.VITE_PUSH_RELAY_URL as string | undefined)
      : undefined) ||
      '');

  if (!rawUrl || !rawUrl.trim()) {
    return { sent: false, skipped: true, reason: 'disabled' };
  }

  const endpoint = sanitizeRelayUrl(rawUrl);
  if (!endpoint) {
    return { sent: false, skipped: true, reason: 'invalid_url' };
  }

  const payload = buildPushRelayPayload(input);
  const dedupeKey = buildPushRelayDedupeKey(input);
  if (!payload || !dedupeKey) {
    return { sent: false, skipped: true, reason: 'invalid_payload' };
  }

  const deduper = options?.deduper ?? defaultDeduper;
  if (!deduper.claim(dedupeKey)) {
    return { sent: false, skipped: true, reason: 'duplicate' };
  }

  let token: string | null | undefined = null;
  try {
    token = options?.getIdToken ? await options.getIdToken() : null;
  } catch {
    token = null;
  }
  if (!token || !token.trim()) {
    // Allow future retry if auth token wasn't ready yet
    deduper.release(dedupeKey);
    return { sent: false, skipped: true, reason: 'no_auth_token' };
  }

  const fetchFn = options?.fetchImpl ?? (typeof fetch === 'function' ? fetch : undefined);
  if (!fetchFn) {
    return { sent: false, skipped: true, reason: 'network_error' };
  }

  const timeoutMs = Math.max(500, Math.min(options?.timeoutMs ?? 4000, 10000));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetchFn(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token.trim()}`,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    if (!res.ok) {
      return { sent: false, reason: 'http_error', status: res.status };
    }
    return { sent: true, status: res.status };
  } catch (err) {
    const isAbort =
      err instanceof Error && (err.name === 'AbortError' || err.message.includes('abort'));
    return { sent: false, reason: isAbort ? 'timeout' : 'network_error' };
  } finally {
    clearTimeout(timer);
  }
}

export function resetPushRelayDeduperForTests(): void {
  defaultDeduper.clear();
}
