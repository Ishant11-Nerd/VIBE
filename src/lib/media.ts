import { useEffect, useState } from 'react';
import { addDoc, collection, doc, getDoc, serverTimestamp } from 'firebase/firestore';
import { deleteObject, getDownloadURL, ref, uploadBytesResumable } from 'firebase/storage';
import { auth, db, storage } from './firebase';
import { trackFirestoreRead } from './firestoreDiagnostics';

export const VIBE_MEDIA_PREFIX = 'vibe-media://';

const STORAGE_STALL_TIMEOUT_MS = 5500;
const STORAGE_BACKOFF_MS = 5 * 60 * 1000;
const MAX_FIRESTORE_IMAGE_BYTES = 450_000;
const MAX_FIRESTORE_MEDIA_BYTES = 650_000;
const MAX_FIRESTORE_DATAURL_CHARS = 910_000;

const ALLOWED_MEDIA_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'video/x-m4v',
  'audio/webm',
  'audio/mp4',
  'audio/mpeg',
  'audio/ogg',
  'audio/aac',
  'audio/wav',
  'audio/x-m4a',
  'application/pdf',
]);

let storageUnavailableUntil = 0;
const resolvedMediaCache = new Map<string, string>();
const inflightMediaPromises = new Map<string, Promise<string>>();

export function isVideoFile(file: File): boolean {
  if (file.type && file.type.toLowerCase().startsWith('video/')) return true;
  return /\.(mp4|mov|webm|m4v|3gp|mkv|ogv)$/i.test(file.name);
}

export function isImageFile(file: File): boolean {
  if (file.type && file.type.toLowerCase().startsWith('image/')) return true;
  return /\.(jpe?g|png|webp|gif|heic|heif|avif|bmp)$/i.test(file.name);
}

function normalizeAllowedMime(rawMime: string): string | null {
  const base = (rawMime || '').split(';')[0].trim().toLowerCase();
  if (!base) return null;
  if (base === 'video/mov') return 'video/quicktime';
  if (base === 'audio/m4a') return 'audio/mp4';
  if (base === 'image/jpg') return 'image/jpeg';
  return ALLOWED_MEDIA_MIMES.has(base) ? base : null;
}

/**
 * Compresses an image client-side using HTMLCanvasElement for fast upload and smooth mobile rendering.
 */
export async function compressImage(
  file: Blob,
  maxDimension = 1440,
  quality = 0.82
): Promise<Blob> {
  const type = (file.type || '').toLowerCase();
  if (type === 'image/gif') {
    return file;
  }
  if (type && !type.startsWith('image/')) {
    return file;
  }
  return new Promise((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      let { width, height } = img;
      if (!width || !height) {
        resolve(file);
        return;
      }
      if (width > maxDimension || height > maxDimension) {
        if (width >= height) {
          height = Math.round((height * maxDimension) / width);
          width = maxDimension;
        } else {
          width = Math.round((width * maxDimension) / height);
          height = maxDimension;
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(file);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        (blob) => {
          resolve(blob || file);
        },
        'image/jpeg',
        quality
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(file);
    };
    img.src = url;
  });
}

async function compressImageToTargetBytes(
  input: Blob,
  maxBytes = MAX_FIRESTORE_IMAGE_BYTES
): Promise<{ blob: Blob; mime: string }> {
  const inputMime = normalizeAllowedMime(input.type);
  if (inputMime === 'image/gif' && input.size <= maxBytes) {
    return { blob: input, mime: 'image/gif' };
  }

  const attempts = [
    { maxDim: 1280, quality: 0.8 },
    { maxDim: 1080, quality: 0.72 },
    { maxDim: 860, quality: 0.64 },
    { maxDim: 680, quality: 0.56 },
    { maxDim: 520, quality: 0.48 },
    { maxDim: 420, quality: 0.42 },
  ];

  let smallest: Blob = input;
  for (const step of attempts) {
    const next = await compressImage(input, step.maxDim, step.quality);
    if (next.size < smallest.size || smallest === input) {
      smallest = next;
    }
    if (next.size > 0 && next.size <= maxBytes) {
      return { blob: next, mime: 'image/jpeg' };
    }
  }

  if (smallest.size > 0 && smallest.size <= MAX_FIRESTORE_MEDIA_BYTES) {
    return { blob: smallest, mime: normalizeAllowedMime(smallest.type) || 'image/jpeg' };
  }

  throw new Error(
    `Photo is too large (${formatBytes(smallest.size)}). Please choose a smaller image.`
  );
}

function pickSupportedVideoRecorderMime(): string | null {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return null;
  }
  const candidates = [
    'video/webm;codecs=vp8',
    'video/webm;codecs=vp9',
    'video/webm',
    'video/mp4',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return null;
}

async function compressVideoForFallback(
  input: Blob,
  maxBytes = MAX_FIRESTORE_MEDIA_BYTES,
  onProgress?: (pct: number) => void
): Promise<{ blob: Blob; mime: string }> {
  const directMime = normalizeAllowedMime(input.type) || 'video/mp4';
  if (input.size > 0 && input.size <= maxBytes) {
    return { blob: input, mime: directMime };
  }

  const recorderMime = pickSupportedVideoRecorderMime();
  if (!recorderMime) {
    throw new Error(
      `Video (${formatBytes(input.size)}) is too large for quick sync without Cloud Storage. Try a shorter clip under 650 KB or upload a photo.`
    );
  }

  const objectUrl = URL.createObjectURL(input);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.src = objectUrl;

  try {
    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error('Could not read video metadata.')), 8000);
      video.onloadedmetadata = () => {
        window.clearTimeout(timer);
        resolve();
      };
      video.onerror = () => {
        window.clearTimeout(timer);
        reject(new Error('Unsupported video format in this browser.'));
      };
    });

    const maxSide = 400;
    const rawW = video.videoWidth || 360;
    const rawH = video.videoHeight || 640;
    let targetW = rawW;
    let targetH = rawH;
    if (rawW > maxSide || rawH > maxSide) {
      if (rawW >= rawH) {
        targetW = maxSide;
        targetH = Math.round((rawH * maxSide) / rawW);
      } else {
        targetH = maxSide;
        targetW = Math.round((rawW * maxSide) / rawH);
      }
    }
    // Keep even pixel dimensions for hardware video encoders
    targetW = Math.max(2, targetW - (targetW % 2));
    targetH = Math.max(2, targetH - (targetH % 2));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx || typeof canvas.captureStream !== 'function') {
      throw new Error('Video compression is not supported on this device.');
    }

    const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 8;
    const maxClipSeconds = Math.min(duration, 10);
    const targetBps = Math.max(
      140_000,
      Math.min(360_000, Math.floor((maxBytes * 0.72 * 8) / Math.max(1, maxClipSeconds)))
    );

    const stream = canvas.captureStream(20);
    const chunks: Blob[] = [];
    const recorder = new MediaRecorder(stream, {
      mimeType: recorderMime,
      videoBitsPerSecond: targetBps,
    });
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };

    const recorded = await new Promise<Blob>((resolve, reject) => {
      let stopped = false;
      let rafId = 0;

      const finish = () => {
        if (stopped) return;
        stopped = true;
        if (rafId) cancelAnimationFrame(rafId);
        video.pause();
        stream.getTracks().forEach((t) => t.stop());
        if (recorder.state !== 'inactive') {
          try {
            recorder.stop();
          } catch {
            // ignore
          }
        }
      };

      const safetyTimer = window.setTimeout(finish, (maxClipSeconds + 4) * 1000);

      recorder.onstop = () => {
        window.clearTimeout(safetyTimer);
        const cleanMime = recorderMime.startsWith('video/mp4') ? 'video/mp4' : 'video/webm';
        resolve(new Blob(chunks, { type: cleanMime }));
      };
      recorder.onerror = () => {
        window.clearTimeout(safetyTimer);
        reject(new Error('Could not compress video.'));
      };

      const drawFrame = () => {
        if (stopped) return;
        ctx.drawImage(video, 0, 0, targetW, targetH);
        if (onProgress && maxClipSeconds > 0) {
          const pct = Math.min(75, Math.round(15 + (video.currentTime / maxClipSeconds) * 60));
          onProgress(pct);
        }
        if (video.ended || video.currentTime >= maxClipSeconds) {
          finish();
          return;
        }
        rafId = requestAnimationFrame(drawFrame);
      };

      video.onended = finish;
      recorder.start(250);
      video.currentTime = 0;
      void video
        .play()
        .then(() => {
          drawFrame();
        })
        .catch(() => {
          window.clearTimeout(safetyTimer);
          finish();
          reject(new Error('Browser blocked video processing. Try a shorter clip under 650 KB.'));
        });
    });

    if (recorded.size > 0 && recorded.size <= maxBytes) {
      const cleanMime = normalizeAllowedMime(recorded.type) || 'video/webm';
      return { blob: recorded, mime: cleanMime };
    }

    throw new Error(
      `Video is still too large after compression (${formatBytes(recorded.size)}). Try a shorter 3–8s clip or upload a photo.`
    );
  } finally {
    video.pause();
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(objectUrl);
  }
}

function blobToCleanDataUrl(blob: Blob, forcedMime: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      if (commaIdx === -1) {
        reject(new Error('Failed to encode media.'));
        return;
      }
      const base64 = result.slice(commaIdx + 1).replace(/\s+/g, '');
      resolve(`data:${forcedMime};base64,${base64}`);
    };
    reader.onerror = () => reject(new Error('Failed to read media file.'));
    reader.readAsDataURL(blob);
  });
}

async function tryFirebaseStorageUpload(
  blob: Blob,
  storagePath: string,
  contentType: string,
  onProgress?: (pct: number) => void
): Promise<string> {
  if (Date.now() < storageUnavailableUntil) {
    throw new Error('storage-unavailable-cached');
  }

  const storageRef = ref(storage, storagePath);
  const task = uploadBytesResumable(storageRef, blob, { contentType });

  return new Promise((resolve, reject) => {
    let settled = false;
    let lastBytes = 0;

    const resetStallTimer = () =>
      window.setTimeout(() => {
        if (settled) return;
        settled = true;
        storageUnavailableUntil = Date.now() + STORAGE_BACKOFF_MS;
        try {
          task.cancel();
        } catch {
          // ignore
        }
        reject(new Error('storage-timeout'));
      }, STORAGE_STALL_TIMEOUT_MS);

    let stallTimer = resetStallTimer();

    task.on(
      'state_changed',
      (snap) => {
        if (snap.bytesTransferred > lastBytes) {
          lastBytes = snap.bytesTransferred;
          window.clearTimeout(stallTimer);
          stallTimer = resetStallTimer();
        }
        if (onProgress && snap.totalBytes > 0) {
          onProgress(Math.round((snap.bytesTransferred / snap.totalBytes) * 100));
        }
      },
      (err) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(stallTimer);
        storageUnavailableUntil = Date.now() + STORAGE_BACKOFF_MS;
        reject(err);
      },
      async () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(stallTimer);
        try {
          const downloadURL = await getDownloadURL(task.snapshot.ref);
          resolve(downloadURL);
        } catch (err) {
          storageUnavailableUntil = Date.now() + STORAGE_BACKOFF_MS;
          reject(err);
        }
      }
    );
  });
}

async function uploadToFirestoreFallback(
  blob: Blob,
  contentType: string,
  onProgress?: (pct: number) => void
): Promise<string> {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('Please sign in again before uploading media.');
  }

  onProgress?.(12);
  const lower = (contentType || blob.type || '').toLowerCase();
  let finalBlob = blob;
  let finalMime = normalizeAllowedMime(lower);

  if (lower.startsWith('image/')) {
    const compressed = await compressImageToTargetBytes(blob, MAX_FIRESTORE_IMAGE_BYTES);
    finalBlob = compressed.blob;
    finalMime = compressed.mime;
    onProgress?.(65);
  } else if (lower.startsWith('video/')) {
    const compressed = await compressVideoForFallback(blob, MAX_FIRESTORE_MEDIA_BYTES, onProgress);
    finalBlob = compressed.blob;
    finalMime = compressed.mime;
    onProgress?.(78);
  } else if (lower.startsWith('audio/') || lower === 'application/pdf') {
    if (!finalMime) {
      finalMime = lower.startsWith('audio/') ? 'audio/mp4' : 'application/pdf';
    }
    if (blob.size > MAX_FIRESTORE_MEDIA_BYTES) {
      throw new Error(
        `File is too large (${formatBytes(blob.size)}). Max 650 KB when Cloud Storage is not enabled.`
      );
    }
    onProgress?.(65);
  } else {
    throw new Error(
      'Photos, short videos, voice notes, and PDFs under 650 KB are supported for quick sync.'
    );
  }

  if (!finalMime || !ALLOWED_MEDIA_MIMES.has(finalMime)) {
    throw new Error('Unsupported media format. Please upload a JPEG/PNG photo or MP4/WebM video.');
  }

  const dataUrl = await blobToCleanDataUrl(finalBlob, finalMime);
  if (dataUrl.length > MAX_FIRESTORE_DATAURL_CHARS || finalBlob.size > 700_000 || finalBlob.size < 1) {
    throw new Error('Media is too large to sync. Try a smaller photo or shorter video clip.');
  }

  onProgress?.(88);
  const docRef = await addDoc(collection(db, 'media'), {
    ownerId: uid,
    contentType: finalMime,
    dataUrl,
    size: finalBlob.size,
    createdAt: serverTimestamp(),
  });

  const mediaUri = `${VIBE_MEDIA_PREFIX}${docRef.id}`;
  resolvedMediaCache.set(mediaUri, dataUrl);
  onProgress?.(100);
  return mediaUri;
}

/**
 * Uploads media to Firebase Storage when configured, and automatically falls back
 * to compressed immutable Firestore `/media/{mediaId}` storage when Storage is unavailable.
 */
export async function uploadMediaToStorage(
  blob: Blob,
  storagePath: string,
  contentType: string,
  onProgress?: (pct: number) => void
): Promise<string> {
  try {
    return await tryFirebaseStorageUpload(blob, storagePath, contentType, onProgress);
  } catch {
    return await uploadToFirestoreFallback(blob, contentType, onProgress);
  }
}

/**
 * Best-effort cleanup of a previous user-owned Firebase Storage avatar object.
 * Never throws so profile updates or removals always succeed cleanly.
 */
export async function deleteAvatarMediaIfOwned(url?: string | null, uid?: string): Promise<void> {
  if (!url || !uid) return;
  if (!url.startsWith('https://')) return;
  try {
    if (url.includes(`avatars%2F${uid}%2F`) || url.includes(`avatars/${uid}/`)) {
      const storageRef = ref(storage, url);
      await deleteObject(storageRef);
    }
  } catch {
    // Non-fatal: ignore missing object or unconfigured Storage bucket
  }
}

/**
 * Resolves `vibe-media://<id>` pointers to renderable data URLs with in-memory caching.
 */
export async function resolveMediaUrl(url: string): Promise<string> {
  if (!url) return '';
  if (!url.startsWith(VIBE_MEDIA_PREFIX)) return url;

  const cached = resolvedMediaCache.get(url);
  if (cached) return cached;

  const existingPromise = inflightMediaPromises.get(url);
  if (existingPromise) return existingPromise;

  const mediaId = url.slice(VIBE_MEDIA_PREFIX.length).trim();
  if (!mediaId) return '';

  const promise = getDoc(doc(db, 'media', mediaId))
    .then((snap) => {
      trackFirestoreRead('media', snap.exists() ? 1 : 0, `media/${mediaId}`);
      const data = snap.data() as { dataUrl?: string } | undefined;
      const dataUrl = typeof data?.dataUrl === 'string' ? data.dataUrl : '';
      if (dataUrl) {
        resolvedMediaCache.set(url, dataUrl);
      }
      return dataUrl;
    })
    .catch(() => '')
    .finally(() => {
      inflightMediaPromises.delete(url);
    });

  inflightMediaPromises.set(url, promise);
  return promise;
}

/**
 * React hook that synchronously returns standard URLs and cached `vibe-media://` URLs,
 * and transparently fetches uncached `vibe-media://` objects from Firestore.
 */
export function useResolvedMediaUrl(url?: string | null): string {
  const [resolved, setResolved] = useState<string>(() => {
    if (!url) return '';
    if (!url.startsWith(VIBE_MEDIA_PREFIX)) return url;
    return resolvedMediaCache.get(url) || '';
  });

  useEffect(() => {
    if (!url) {
      setResolved('');
      return;
    }
    if (!url.startsWith(VIBE_MEDIA_PREFIX)) {
      setResolved(url);
      return;
    }
    const cached = resolvedMediaCache.get(url);
    if (cached) {
      setResolved(cached);
      return;
    }
    let cancelled = false;
    setResolved('');
    void resolveMediaUrl(url).then((next) => {
      if (!cancelled) setResolved(next);
    });
    return () => {
      cancelled = true;
    };
  }, [url]);

  return resolved;
}

let activeChimeCtx: AudioContext | null = null;
let activeChimeCloseTimer: ReturnType<typeof setTimeout> | null = null;

export async function closePendingNotificationChimes(): Promise<void> {
  if (activeChimeCloseTimer !== null) {
    clearTimeout(activeChimeCloseTimer);
    activeChimeCloseTimer = null;
  }
  const ctx = activeChimeCtx;
  activeChimeCtx = null;
  if (ctx && ctx.state !== 'closed') {
    try {
      await ctx.close();
    } catch {
      // Ignore audio context close failure
    }
  }
}

/**
 * Generates subtle, pleasant notification chimes via Web Audio API without external audio files.
 */
export function playNotificationChime(kind: 'message' | 'love' | 'call' = 'message'): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (activeChimeCloseTimer !== null) {
      clearTimeout(activeChimeCloseTimer);
      activeChimeCloseTimer = null;
    }
    if (activeChimeCtx && activeChimeCtx.state !== 'closed') {
      const stale = activeChimeCtx;
      activeChimeCtx = null;
      void stale.close().catch(() => {});
    }

    const ctx = new AudioCtx();
    activeChimeCtx = ctx;
    const now = ctx.currentTime;

    const playTone = (freq: number, startOffset: number, duration: number, peakGain: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = kind === 'love' ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.0001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(peakGain, now + startOffset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.02);
    };

    if (kind === 'love') {
      playTone(523.25, 0, 0.25, 0.09);
      playTone(659.25, 0.09, 0.28, 0.09);
      playTone(783.99, 0.18, 0.35, 0.08);
      playTone(987.77, 0.27, 0.45, 0.07);
    } else if (kind === 'call') {
      playTone(440, 0, 0.2, 0.1);
      playTone(554.37, 0.22, 0.25, 0.1);
    } else {
      playTone(660, 0, 0.14, 0.08);
      playTone(880, 0.08, 0.18, 0.07);
    }

    activeChimeCloseTimer = setTimeout(() => {
      activeChimeCloseTimer = null;
      if (activeChimeCtx === ctx) {
        activeChimeCtx = null;
      }
      if (ctx.state !== 'closed') {
        void ctx.close().catch(() => {});
      }
    }, 900);
  } catch {
    // Ignore autoplay-blocked audio
  }
}

export function triggerHaptic(pattern: number | number[] = 30): void {
  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    try {
      navigator.vibrate(pattern);
    } catch {
      // Unsupported browser
    }
  }
}

export function getBestAudioMimeType(): { mimeType: string; extension: string } {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return { mimeType: 'audio/mp4', extension: 'm4a' };
  }
  const candidates = [
    { mimeType: 'audio/webm;codecs=opus', extension: 'webm' },
    { mimeType: 'audio/webm', extension: 'webm' },
    { mimeType: 'audio/mp4;codecs=mp4a.40.2', extension: 'm4a' },
    { mimeType: 'audio/mp4', extension: 'm4a' },
    { mimeType: 'audio/aac', extension: 'aac' },
  ];
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c.mimeType)) {
      return c;
    }
  }
  return { mimeType: '', extension: 'm4a' };
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / Math.pow(1024, idx)).toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}
