import { DailyStatus } from '../types/vibe';

export interface GroupedAuthorStatuses {
  authorId: string;
  authorName: string;
  authorUsername: string;
  authorPhotoURL: string;
  /** Chronological order (oldest -> newest) so multi-part stories play naturally in order. */
  statuses: DailyStatus[];
  latestStatus: DailyStatus;
  latestCreatedAtMs: number;
  isOwn: boolean;
  totalCount: number;
  unseenCount: number;
  hasUnviewed: boolean;
  /** Index of the first unviewed status (or 0 if all seen or own statuses). */
  initialIndex: number;
}

export function getStatusTimestampMs(
  ts: DailyStatus['createdAt'] | DailyStatus['expiresAt'] | number | null | undefined
): number {
  if (!ts) return 0;
  if (typeof ts === 'number') return Number.isFinite(ts) ? ts : 0;
  if (typeof ts.toMillis === 'function') {
    const ms = ts.toMillis();
    return Number.isFinite(ms) ? ms : 0;
  }
  return 0;
}

export function isStatusActive(status: DailyStatus, nowMs = Date.now()): boolean {
  const expiresMs = getStatusTimestampMs(status.expiresAt);
  if (expiresMs <= 0) return true;
  return expiresMs > nowMs;
}

/**
 * Groups active 24h statuses by author in chronological order (oldest -> newest)
 * without overwriting or collapsing prior statuses from the same user.
 */
export function groupStatusesByAuthor(
  statuses: DailyStatus[],
  seenStatusIds: string[],
  currentUid?: string | null,
  nowMs = Date.now()
): GroupedAuthorStatuses[] {
  const seenSet = new Set(seenStatusIds);
  const byAuthor = new Map<string, DailyStatus[]>();

  for (const st of statuses) {
    if (!st || !st.authorId || !isStatusActive(st, nowMs)) continue;
    const bucket = byAuthor.get(st.authorId);
    if (bucket) {
      bucket.push(st);
    } else {
      byAuthor.set(st.authorId, [st]);
    }
  }

  const groups: GroupedAuthorStatuses[] = [];

  for (const [authorId, rawList] of byAuthor.entries()) {
    const chronological = [...rawList].sort((a, b) => {
      const diff = getStatusTimestampMs(a.createdAt) - getStatusTimestampMs(b.createdAt);
      if (diff !== 0) return diff;
      return a.id.localeCompare(b.id);
    });

    const latestStatus = chronological[chronological.length - 1];
    const isOwn = Boolean(currentUid && authorId === currentUid);

    let unseenCount = 0;
    let firstUnviewedIndex = -1;

    chronological.forEach((item, idx) => {
      const isSeen = isOwn || seenSet.has(item.id);
      if (!isSeen) {
        unseenCount += 1;
        if (firstUnviewedIndex === -1) {
          firstUnviewedIndex = idx;
        }
      }
    });

    groups.push({
      authorId,
      authorName: latestStatus.authorName,
      authorUsername: latestStatus.authorUsername,
      authorPhotoURL: latestStatus.authorPhotoURL,
      statuses: chronological,
      latestStatus,
      latestCreatedAtMs: getStatusTimestampMs(latestStatus.createdAt),
      isOwn,
      totalCount: chronological.length,
      unseenCount,
      hasUnviewed: !isOwn && unseenCount > 0,
      initialIndex: firstUnviewedIndex >= 0 ? firstUnviewedIndex : 0,
    });
  }

  // Own updates first (if any), then unviewed friend stories before already-seen, then latest upload first
  groups.sort((a, b) => {
    if (a.isOwn !== b.isOwn) return a.isOwn ? -1 : 1;
    if (a.hasUnviewed !== b.hasUnviewed) return a.hasUnviewed ? -1 : 1;
    return b.latestCreatedAtMs - a.latestCreatedAtMs;
  });

  return groups;
}
