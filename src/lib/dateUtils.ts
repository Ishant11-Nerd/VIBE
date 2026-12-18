import { Timestamp } from 'firebase/firestore';
import { UserProfile } from '../types/vibe';

// 75s freshness window gives >2.1x tolerance for the 35s foreground presence heartbeat
export const ONLINE_FRESHNESS_MS = 75_000;

let serverClockOffsetMs = 0;

/**
 * Records the offset between Firestore server time and local device clock
 * so clock-skewed phones never show false offline/online presence dots.
 */
export function setServerClockOffsetMs(serverTimeMs: number, clientTimeMs: number = Date.now()): void {
  if (!Number.isFinite(serverTimeMs) || !Number.isFinite(clientTimeMs)) return;
  serverClockOffsetMs = serverTimeMs - clientTimeMs;
}

export function getServerNowMs(): number {
  return Date.now() + serverClockOffsetMs;
}

export function resetServerClockOffset(): void {
  serverClockOffsetMs = 0;
}

export function toDateSafe(ts?: Timestamp | Date | { seconds: number; nanoseconds?: number } | number | null): Date | null {
  if (ts === null || ts === undefined) return null;
  if (ts instanceof Date) {
    return Number.isNaN(ts.getTime()) ? null : ts;
  }
  if (typeof ts === 'number' && Number.isFinite(ts)) {
    const d = new Date(ts);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof ts === 'object' && 'toDate' in ts && typeof ts.toDate === 'function') {
    const d = ts.toDate();
    return d instanceof Date && !Number.isNaN(d.getTime()) ? d : null;
  }
  if (typeof ts === 'object' && 'seconds' in ts && typeof ts.seconds === 'number') {
    const ms = ts.seconds * 1000 + Math.floor(((ts.nanoseconds as number) || 0) / 1e6);
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

export function isUserActuallyOnline(
  user: Pick<UserProfile, 'isOnline' | 'showOnlineStatus' | 'lastSeen'> | null | undefined,
  nowMs: number = getServerNowMs(),
  requireLocalNetwork = true
): boolean {
  if (!user || !user.showOnlineStatus || !user.isOnline) return false;
  if (requireLocalNetwork && typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }
  const lastSeenDate = toDateSafe(user.lastSeen);
  if (!lastSeenDate) return false;
  const age = nowMs - lastSeenDate.getTime();
  return age >= -15_000 && age <= ONLINE_FRESHNESS_MS;
}

export function formatMessageTime(ts?: Timestamp | Date | null): string {
  const d = toDateSafe(ts);
  if (!d) return '';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function getLocalCalendarDayKey(
  ts?: Timestamp | Date | { seconds: number; nanoseconds?: number } | number | null
): string {
  const d = toDateSafe(ts);
  if (!d) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatChatDateSeparator(
  ts?: Timestamp | Date | { seconds: number; nanoseconds?: number } | number | null,
  nowDate: Date = new Date()
): string {
  const d = toDateSafe(ts);
  if (!d) return '';

  const msgDay = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const today = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate());
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);

  if (msgDay.getTime() === today.getTime()) {
    return 'Today';
  }
  if (msgDay.getTime() === yesterday.getTime()) {
    return 'Yesterday';
  }

  const sameYear = d.getFullYear() === nowDate.getFullYear();
  return d.toLocaleDateString([], {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
}

export function formatConversationTime(ts?: Timestamp | Date | null): string {
  const d = toDateSafe(ts);
  if (!d) return '';
  const now = new Date();
  const isToday =
    d.getDate() === now.getDate() &&
    d.getMonth() === now.getMonth() &&
    d.getFullYear() === now.getFullYear();
  if (isToday) {
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (
    d.getDate() === yesterday.getDate() &&
    d.getMonth() === yesterday.getMonth() &&
    d.getFullYear() === yesterday.getFullYear()
  ) {
    return 'Yesterday';
  }
  const diffDays = Math.floor((now.getTime() - d.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays < 7 && diffDays >= 0) return d.toLocaleDateString([], { weekday: 'short' });
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export function formatLastSeen(ts?: Timestamp | Date | null, nowMs: number = Date.now()): string {
  const d = toDateSafe(ts);
  if (!d) return 'just now';
  const diffMin = Math.max(0, Math.floor((nowMs - d.getTime()) / 60000));
  if (diffMin < 1) return 'just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHrs = Math.floor(diffMin / 60);
  if (diffHrs < 24) return `${diffHrs}h ago`;
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export function daysBetween(startDateStr: string): number {
  if (!startDateStr) return 0;
  const start = new Date(`${startDateStr}T00:00:00`);
  if (Number.isNaN(start.getTime())) return 0;
  const now = new Date();
  const diff = now.getTime() - start.getTime();
  return Math.max(0, Math.floor(diff / (1000 * 60 * 60 * 24)));
}

export function daysUntilNextOccurrence(dateStr: string): number | null {
  if (!dateStr) return null;
  const parsed = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return null;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let target = new Date(today.getFullYear(), parsed.getMonth(), parsed.getDate());
  if (target < today) {
    target = new Date(today.getFullYear() + 1, parsed.getMonth(), parsed.getDate());
  }
  return Math.ceil((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds || 0));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${rem.toString().padStart(2, '0')}`;
}
