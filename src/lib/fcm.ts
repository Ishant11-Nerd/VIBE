import { getToken, isSupported, getMessaging } from 'firebase/messaging';
import { app } from './firebase';
import { updatePrivateSettings } from './vibeService';

/**
 * Registers browser/PWA Web Push FCM token when VITE_FIREBASE_VAPID_KEY is configured
 * and Push API + Notification permission are granted.
 * Silently no-ops on environments without VAPID config or native Android WebView.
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
      await updatePrivateSettings(uid, { fcmToken: token.slice(0, 512) });
      return token;
    }
    return null;
  } catch {
    return null;
  }
}
