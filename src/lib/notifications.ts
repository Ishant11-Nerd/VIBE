export type AppNotificationStatus = 'granted' | 'denied' | 'default' | 'unsupported';

interface NativeNotificationBridge {
  getNotificationPermissionStatus?: () => string;
  requestNotificationPermission?: () => void;
  showLocalNotification?: (title: string, body: string, channelType: string) => void;
  showConversationNotification?: (
    title: string,
    body: string,
    channelType: string,
    conversationId: string,
    tag: string
  ) => void;
  consumePendingConversationId?: () => string;
  showIncomingCallNotification?: (
    callId: string,
    callerName: string,
    kind: string,
    callerPhotoUrl: string
  ) => void;
  dismissIncomingCallNotification?: (callId: string) => void;
}

const PROMPT_DISMISSED_KEY = 'vibe_notif_prompt_dismissed';

function getAndroidBridge(): NativeNotificationBridge | null {
  if (typeof window === 'undefined') return null;
  const bridge = (window as unknown as { VibeAndroidBridge?: NativeNotificationBridge })
    .VibeAndroidBridge;
  if (bridge && typeof bridge.showLocalNotification === 'function') {
    return bridge;
  }
  return null;
}

export function getNotificationStatus(): AppNotificationStatus {
  const androidBridge = getAndroidBridge();
  if (androidBridge && typeof androidBridge.getNotificationPermissionStatus === 'function') {
    const status = androidBridge.getNotificationPermissionStatus();
    if (status === 'granted' || status === 'denied') return status;
    return 'default';
  }
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  if (Notification.permission === 'granted') return 'granted';
  if (Notification.permission === 'denied') return 'denied';
  return 'default';
}

export async function requestAppNotificationPermission(): Promise<AppNotificationStatus> {
  const androidBridge = getAndroidBridge();
  if (androidBridge && typeof androidBridge.requestNotificationPermission === 'function') {
    const current = getNotificationStatus();
    if (current === 'granted') return 'granted';
    return new Promise<AppNotificationStatus>((resolve) => {
      let settled = false;
      const done = (status: AppNotificationStatus) => {
        if (settled) return;
        settled = true;
        window.removeEventListener('vibe-notif-perm', onPerm as EventListener);
        window.clearTimeout(timer);
        resolve(status);
      };
      const onPerm = (ev: Event) => {
        const detail = (ev as CustomEvent<string>).detail;
        done(detail === 'granted' ? 'granted' : 'denied');
      };
      window.addEventListener('vibe-notif-perm', onPerm as EventListener);
      const timer = window.setTimeout(() => {
        done(getNotificationStatus());
      }, 15000);
      androidBridge.requestNotificationPermission?.();
    });
  }

  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  try {
    const result = await Notification.requestPermission();
    if (result === 'granted') return 'granted';
    if (result === 'denied') return 'denied';
    return 'default';
  } catch {
    return getNotificationStatus();
  }
}

export function consumePendingNotificationConversationId(): string {
  const androidBridge = getAndroidBridge();
  if (androidBridge && typeof androidBridge.consumePendingConversationId === 'function') {
    try {
      const id = androidBridge.consumePendingConversationId();
      if (id && id.trim()) return id.trim();
    } catch {
      // Ignore bridge error
    }
  }
  return '';
}

export function sendAppNotification(params: {
  title: string;
  body: string;
  kind?: 'message' | 'update' | 'friend';
  tag?: string;
  conversationId?: string;
}): boolean {
  const title = params.title.trim() || 'VIBE';
  const body = params.body.trim() || 'New activity on VIBE';
  const kind = params.kind || 'message';
  const conversationId = (params.conversationId || '').trim();
  const tag = (params.tag || (conversationId ? `msg_${conversationId}` : '')).trim();

  const androidBridge = getAndroidBridge();
  if (androidBridge) {
    if (getNotificationStatus() !== 'granted') return false;
    try {
      if (typeof androidBridge.showConversationNotification === 'function') {
        androidBridge.showConversationNotification(title, body, kind, conversationId, tag);
        return true;
      }
      if (typeof androidBridge.showLocalNotification === 'function') {
        androidBridge.showLocalNotification(title, body, kind);
        return true;
      }
    } catch {
      return false;
    }
  }

  if (
    typeof window !== 'undefined' &&
    typeof Notification !== 'undefined' &&
    Notification.permission === 'granted'
  ) {
    try {
      const notif = new Notification(title, {
        body,
        icon: '/pwa-192x192.png',
        badge: '/pwa-192x192.png',
        tag: tag || undefined,
      });
      notif.onclick = () => {
        try {
          window.focus();
        } catch {
          // ignore
        }
        if (conversationId) {
          window.dispatchEvent(
            new CustomEvent<string>('vibe-open-conversation', { detail: conversationId })
          );
        }
        notif.close();
      };
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

const activeWebCallNotifications = new Map<string, Notification>();

export function showIncomingCallAlert(params: {
  callId: string;
  callerName: string;
  kind: 'voice' | 'video';
  callerPhotoURL?: string;
}): boolean {
  const androidBridge = getAndroidBridge();
  if (androidBridge && typeof androidBridge.showIncomingCallNotification === 'function') {
    try {
      androidBridge.showIncomingCallNotification(
        params.callId,
        params.callerName || 'VIBE Contact',
        params.kind,
        params.callerPhotoURL || ''
      );
      return true;
    } catch {
      // Fallback below
    }
  }

  if (
    typeof window !== 'undefined' &&
    typeof Notification !== 'undefined' &&
    Notification.permission === 'granted'
  ) {
    try {
      const existing = activeWebCallNotifications.get(params.callId);
      existing?.close();
      const notif = new Notification(
        `Incoming ${params.kind === 'video' ? 'Video' : 'Voice'} Call`,
        {
          body: `${params.callerName || 'Someone'} is calling you on VIBE`,
          icon: params.callerPhotoURL || '/pwa-192x192.png',
          badge: '/pwa-192x192.png',
          tag: `call_${params.callId}`,
          requireInteraction: true,
        }
      );
      notif.onclick = () => {
        window.focus();
        notif.close();
      };
      activeWebCallNotifications.set(params.callId, notif);
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

export function dismissIncomingCallAlert(callId?: string): void {
  const androidBridge = getAndroidBridge();
  if (androidBridge && typeof androidBridge.dismissIncomingCallNotification === 'function') {
    try {
      androidBridge.dismissIncomingCallNotification(callId || '');
    } catch {
      // ignore bridge errors
    }
  }

  if (callId) {
    const existing = activeWebCallNotifications.get(callId);
    if (existing) {
      try {
        existing.close();
      } catch {
        // ignore
      }
      activeWebCallNotifications.delete(callId);
    }
  } else {
    activeWebCallNotifications.forEach((n) => {
      try {
        n.close();
      } catch {
        // ignore
      }
    });
    activeWebCallNotifications.clear();
  }
}

export function isNotificationPromptDismissed(): boolean {
  try {
    return localStorage.getItem(PROMPT_DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}

export function markNotificationPromptDismissed(): void {
  try {
    localStorage.setItem(PROMPT_DISMISSED_KEY, '1');
  } catch {
    // ignore storage errors
  }
}
