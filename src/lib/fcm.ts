import { getToken, isSupported, getMessaging, onMessage } from 'firebase/messaging';
import { getInstalledAppInfo, isTauriDesktopApp } from './appVersion';
import { app } from './firebase';
import { getNativeAndroidFcmToken, isNativeAndroidApp } from './nativeAuth';
import { acknowledgeConversationDelivery, registerUserDeviceToken } from './vibeService';

/**
 * Registers Android native FCM token in `/users/{uid}/devices/{deviceId}`
 * so Cloud Functions can wake/notify the device even when closed or backgrounded.
 */
export async function syncAndroidPushToken(
  uid: string,
  explicitToken?: string
): Promise<string | null> {
  if (!uid || !isNativeAndroidApp()) return null;
  const rawBridgeToken = explicitToken || getNativeAndroidFcmToken();
  const token = rawBridgeToken.trim();
  console.info('[VibeFCM] Android token bridge returned token:', Boolean(token));
  if (!token) return null;
  try {
    const info = getInstalledAppInfo();
    const saved = await registerUserDeviceToken(uid, {
      token,
      platform: 'android',
      appVersion: info.versionName,
    });
    return saved ? token : null;
  } catch {
    return null;
  }
}

/**
 * Registers browser/PWA Web Push FCM token when VITE_FIREBASE_VAPID_KEY is configured
 * and Push API + Notification permission are granted.
 * Stores the token under `/users/{uid}/devices/{deviceId}` (plus legacy settings sync).
 */
export async function syncWebPushToken(uid: string): Promise<string | null> {
  const vapidKey = (import.meta.env.VITE_FIREBASE_VAPID_KEY as string | undefined)?.trim();
  if (!uid || !vapidKey) return null;
  if (typeof window === 'undefined' || typeof Notification === 'undefined') return null;
  if (Notification.permission !== 'granted') return null;

  try {
    const supported = await isSupported();
    if (!supported) return null;
    if (!('serviceWorker' in navigator)) return null;

    const registration = await navigator.serviceWorker.register('/firebase-messaging-sw.js');
    const messaging = getMessaging(app);
    const token = await getToken(messaging, {
      vapidKey,
      serviceWorkerRegistration: registration,
    });
    if (token) {
      const info = getInstalledAppInfo();
      const saved = await registerUserDeviceToken(uid, {
        token,
        platform: isTauriDesktopApp() ? 'windows' : 'web',
        appVersion: info.versionName,
      });
      return saved ? token : null;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Unified push token sync entrypoint across Android native, Web/PWA, and Windows.
 */
export async function syncDevicePushToken(
  uid: string,
  explicitAndroidToken?: string
): Promise<string | null> {
  if (!uid) return null;
  if (isNativeAndroidApp()) {
    return syncAndroidPushToken(uid, explicitAndroidToken);
  }
  return syncWebPushToken(uid);
}

/**
 * Handles data-only FCM messages delivered while the web tab is open (e.g. minimized or background tab)
 * so delivery receipts acknowledge promptly.
 */
export async function subscribeForegroundWebPush(uid: string): Promise<() => void> {
  if (!uid || isNativeAndroidApp() || typeof window === 'undefined') {
    return () => {};
  }
  try {
    const supported = await isSupported();
    if (!supported) return () => {};
    const messaging = getMessaging(app);
    return onMessage(messaging, (payload) => {
      const data = payload.data || {};
      const convId = typeof data.conversationId === 'string' ? data.conversationId.trim() : '';
      const senderId = typeof data.senderId === 'string' ? data.senderId.trim() : '';
      if (convId && senderId !== uid && data.type === 'message') {
        void acknowledgeConversationDelivery(convId, uid);
      }
    });
  } catch {
    return () => {};
  }
}

export {
  buildPushRelayDedupeKey,
  buildPushRelayPayload,
  notifyPushRelay,
  resolveNotificationChannelId,
  sanitizeRelayUrl,
  shouldClearLegacyFcmToken,
  type PushRelayEventType,
  type PushRelayRequestInput,
  type PushRelayResult,
} from './pushUtils';

