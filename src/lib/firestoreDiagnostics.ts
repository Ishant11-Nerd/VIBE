/**
 * Development-only Firestore listener & read diagnostics.
 * Never logs message contents, PII, user display names, or auth credentials.
 * Completely no-op in production builds unless explicitly enabled in dev/tests.
 */

export type FirestoreDiagnosticFeature =
  | 'profile'
  | 'settings'
  | 'blocked'
  | 'conversations'
  | 'members'
  | 'messages'
  | 'delivery_ack'
  | 'peer_presence'
  | 'friends'
  | 'friend_requests'
  | 'starred'
  | 'memories'
  | 'memory_spaces'
  | 'memory_comments'
  | 'memory_activities'
  | 'statuses'
  | 'status_views'
  | 'calls'
  | 'call_candidates'
  | 'referrals'
  | 'profiles_batch'
  | 'media'
  | 'updates'
  | 'lookup'
  | 'other';

export interface FirestoreDiagnosticsSnapshot {
  enabled: boolean;
  activeListeners: number;
  listenersCreated: number;
  listenersRemoved: number;
  activeByFeature: Partial<Record<FirestoreDiagnosticFeature, number>>;
  duplicateListenerPaths: Record<string, number>;
  readsByFeature: Partial<Record<FirestoreDiagnosticFeature, number>>;
  totalDocsRead: number;
  totalReadCalls: number;
  repeatedIdenticalQueries: Record<string, number>;
  presenceWrites: number;
  presenceSnapshotUpdates: number;
}

interface ActiveListenerEntry {
  feature: FirestoreDiagnosticFeature;
  targetPath: string;
  createdAt: number;
}

const activeListeners = new Map<string, ActiveListenerEntry>();
const activeByFeature = new Map<FirestoreDiagnosticFeature, number>();
const activePathCounts = new Map<string, number>();
const readsByFeature = new Map<FirestoreDiagnosticFeature, number>();
const querySignatureCounts = new Map<string, number>();
const repeatedIdenticalQueries = new Map<string, number>();

let listenersCreated = 0;
let listenersRemoved = 0;
let totalDocsRead = 0;
let totalReadCalls = 0;
let presenceWrites = 0;
let presenceSnapshotUpdates = 0;
let verboseLogging = false;
let listenerSeq = 0;

export function isFirestoreDiagnosticsEnabled(): boolean {
  try {
    if (typeof process !== 'undefined' && process.env?.VIBE_DEV_DIAGNOSTICS === '1') {
      return true;
    }
  } catch {
    // ignore process access in strict browser sandboxes
  }
  try {
    const meta = import.meta as unknown as { env?: { DEV?: boolean } };
    return Boolean(meta?.env?.DEV);
  } catch {
    return false;
  }
}

function sanitizePathForDiag(rawPath: string): string {
  return rawPath
    .split('/')
    .map((seg, idx) => (idx % 2 === 1 && seg.length > 16 ? `${seg.slice(0, 6)}…` : seg))
    .join('/');
}

export function trackListenerCreated(
  feature: FirestoreDiagnosticFeature,
  targetPath: string
): string {
  if (!isFirestoreDiagnosticsEnabled()) return '';
  const id = `lsn_${++listenerSeq}`;
  const cleanPath = sanitizePathForDiag(targetPath);
  activeListeners.set(id, { feature, targetPath: cleanPath, createdAt: Date.now() });
  activeByFeature.set(feature, (activeByFeature.get(feature) || 0) + 1);
  const nextPathCount = (activePathCounts.get(cleanPath) || 0) + 1;
  activePathCounts.set(cleanPath, nextPathCount);
  listenersCreated += 1;

  if (verboseLogging) {
    console.debug(
      `[VIBE Firestore Diag] +listener ${feature} (${cleanPath}) | active=${activeListeners.size}`
    );
  }
  return id;
}

export function trackListenerRemoved(id: string): void {
  if (!id || !isFirestoreDiagnosticsEnabled()) return;
  const entry = activeListeners.get(id);
  if (!entry) return;
  activeListeners.delete(id);
  listenersRemoved += 1;

  const prevFeatureCount = activeByFeature.get(entry.feature) || 0;
  if (prevFeatureCount <= 1) {
    activeByFeature.delete(entry.feature);
  } else {
    activeByFeature.set(entry.feature, prevFeatureCount - 1);
  }

  const prevPathCount = activePathCounts.get(entry.targetPath) || 0;
  if (prevPathCount <= 1) {
    activePathCounts.delete(entry.targetPath);
  } else {
    activePathCounts.set(entry.targetPath, prevPathCount - 1);
  }

  if (verboseLogging) {
    console.debug(
      `[VIBE Firestore Diag] -listener ${entry.feature} (${entry.targetPath}) | active=${activeListeners.size}`
    );
  }
}

export function trackFirestoreRead(
  feature: FirestoreDiagnosticFeature,
  docCount: number,
  querySignature?: string
): void {
  if (!isFirestoreDiagnosticsEnabled()) return;
  const safeCount = Math.max(0, Math.floor(docCount));
  totalReadCalls += 1;
  totalDocsRead += safeCount;
  readsByFeature.set(feature, (readsByFeature.get(feature) || 0) + safeCount);

  if (querySignature) {
    const cleanSig = sanitizePathForDiag(querySignature);
    const prev = querySignatureCounts.get(cleanSig) || 0;
    const next = prev + 1;
    querySignatureCounts.set(cleanSig, next);
    if (next >= 2) {
      repeatedIdenticalQueries.set(cleanSig, next);
    }
  }

  if (feature === 'peer_presence' || feature === 'profile') {
    presenceSnapshotUpdates += safeCount;
  }

  if (verboseLogging) {
    console.debug(
      `[VIBE Firestore Diag] read feature=${feature} docs=${safeCount}${querySignature ? ` sig=${sanitizePathForDiag(querySignature)}` : ''}`
    );
  }
}

export function trackPresenceWrite(reason: string): void {
  if (!isFirestoreDiagnosticsEnabled()) return;
  presenceWrites += 1;
  if (verboseLogging) {
    console.debug(`[VIBE Firestore Diag] presenceWrite reason=${reason} total=${presenceWrites}`);
  }
}

export function getFirestoreDiagnosticsSnapshot(): FirestoreDiagnosticsSnapshot {
  const activeFeatObj: Partial<Record<FirestoreDiagnosticFeature, number>> = {};
  for (const [k, v] of activeByFeature.entries()) {
    activeFeatObj[k] = v;
  }
  const readsFeatObj: Partial<Record<FirestoreDiagnosticFeature, number>> = {};
  for (const [k, v] of readsByFeature.entries()) {
    readsFeatObj[k] = v;
  }
  const dupPaths: Record<string, number> = {};
  for (const [k, v] of activePathCounts.entries()) {
    if (v > 1) dupPaths[k] = v;
  }
  const repeatedQueries: Record<string, number> = {};
  for (const [k, v] of repeatedIdenticalQueries.entries()) {
    repeatedQueries[k] = v;
  }

  return {
    enabled: isFirestoreDiagnosticsEnabled(),
    activeListeners: activeListeners.size,
    listenersCreated,
    listenersRemoved,
    activeByFeature: activeFeatObj,
    duplicateListenerPaths: dupPaths,
    readsByFeature: readsFeatObj,
    totalDocsRead,
    totalReadCalls,
    repeatedIdenticalQueries: repeatedQueries,
    presenceWrites,
    presenceSnapshotUpdates,
  };
}

export function resetFirestoreDiagnostics(): void {
  activeListeners.clear();
  activeByFeature.clear();
  activePathCounts.clear();
  readsByFeature.clear();
  querySignatureCounts.clear();
  repeatedIdenticalQueries.clear();
  listenersCreated = 0;
  listenersRemoved = 0;
  totalDocsRead = 0;
  totalReadCalls = 0;
  presenceWrites = 0;
  presenceSnapshotUpdates = 0;
  listenerSeq = 0;
}

export function installDevFirestoreDiagnosticsGlobal(): void {
  if (!isFirestoreDiagnosticsEnabled() || typeof window === 'undefined') return;
  const target = window as unknown as {
    __VIBE_FIRESTORE_DIAG__?: {
      getSummary: () => FirestoreDiagnosticsSnapshot;
      reset: () => void;
      setVerbose: (enabled: boolean) => void;
    };
  };
  if (!target.__VIBE_FIRESTORE_DIAG__) {
    target.__VIBE_FIRESTORE_DIAG__ = {
      getSummary: () => getFirestoreDiagnosticsSnapshot(),
      reset: () => resetFirestoreDiagnostics(),
      setVerbose: (enabled: boolean) => {
        verboseLogging = Boolean(enabled);
      },
    };
  }
}
