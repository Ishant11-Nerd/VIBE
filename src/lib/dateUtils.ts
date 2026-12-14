import { Timestamp } from 'firebase/firestore';
import { UserProfile } from '../types/vibe';

export const ONLINE_FRESHNESS_MS = 30_000;

export function toDateSafe(ts?: Timestamp | Date | null): Date | null {
  if (!ts) return null;
  if (ts instanceof Date) return ts;
  if (typeof ts === 'object' && 'toDate' in ts && typeof ts.toDate === 'function') {
    return ts.toDate();
  }
  return null;
}

export function isUserActuallyOnline(
  user: Pick<UserProfile, 'isOnline' | 'showOnlineStatus' | 'lastSeen'> | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!user || !user.showOnlineStatus || !user.isOnline) return false;
  const lastSeenDate = toDateSafe(user.lastSeen);
  if (!lastSeenDate) return false;
  const age = nowMs - lastSeenDate.getTime();
  // Allow slight client/server clock skew (-60s) up to ONLINE_FRESHNESS_MS
  return age >= -60_000 && age <= ONLINE_FRESHNESS_MS;
}

export function formatMessageTime(ts?: Timestamp | Date | null): string {
  const d = toDateSafe(ts);
  if (!d) return '';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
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
  const diffDays = Math.floor((now.getTime() - d.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return d.toLocaleDateString([], { weekday: 'short' });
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
