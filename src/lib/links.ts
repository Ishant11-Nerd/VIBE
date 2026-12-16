export type LinkProvider = 'youtube' | 'instagram' | 'web';

export interface ParsedExternalLink {
  rawText: string;
  url: string;
  provider: LinkProvider;
  domain: string;
  pathSummary: string;
  badge: string;
  videoId?: string;
  thumbnailUrl?: string;
  contentCode?: string;
}

export interface TextLinkSegment {
  type: 'text' | 'link';
  value: string;
  link?: ParsedExternalLink;
}

export interface SafeYouTubeMeta {
  title: string;
  authorName: string;
}

const URL_MATCH_REGEX =
  /(?:https?:\/\/[^\s<>"{}|\\^`[\]]+|(?:www\.|(?:m\.|music\.)?youtube\.com\/|(?:www\.)?youtu\.be\/|(?:www\.|m\.)?instagram\.com\/|instagr\.am\/)[^\s<>"{}|\\^`[\]]+)/gi;

const ytMetaCache = new Map<string, SafeYouTubeMeta | null>();
const ytInflight = new Map<string, Promise<SafeYouTubeMeta | null>>();

function trimTrailingPunctuation(raw: string): string {
  let clean = raw;
  const trailingRe = /[.,!?;:'"\u2026]+$/;
  clean = clean.replace(trailingRe, '');

  // Strip unmatched trailing closing brackets/parens while preserving balanced ones (e.g. Wikipedia URLs)
  while (clean.endsWith(')')) {
    const opens = (clean.match(/\(/g) || []).length;
    const closes = (clean.match(/\)/g) || []).length;
    if (closes > opens) {
      clean = clean.slice(0, -1).replace(trailingRe, '');
    } else {
      break;
    }
  }
  while (clean.endsWith(']')) {
    const opens = (clean.match(/\[/g) || []).length;
    const closes = (clean.match(/\]/g) || []).length;
    if (closes > opens) {
      clean = clean.slice(0, -1).replace(trailingRe, '');
    } else {
      break;
    }
  }
  return clean;
}

export function normalizeSafeExternalUrl(rawInput: string): string | null {
  const trimmed = (rawInput || '').trim();
  if (!trimmed || trimmed.length > 2048 || /[\s\u0000-\u001F]/.test(trimmed)) {
    return null;
  }

  // Explicitly block dangerous schemes before normalizing
  if (/^(javascript|data|vbscript|file|blob|intent|about):/i.test(trimmed)) {
    return null;
  }

  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    if (!parsed.hostname || !parsed.hostname.includes('.')) {
      return null;
    }
    if (parsed.username || parsed.password) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function extractYouTubeVideoId(parsed: URL): {
  videoId: string | null;
  kindLabel: string;
} {
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  const parts = parsed.pathname.split('/').filter(Boolean);

  let candidate: string | null = null;
  let kindLabel = 'Video';

  if (host === 'youtu.be') {
    candidate = parts[0] || null;
  } else if (
    host === 'youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'music.youtube.com' ||
    host === 'youtube-nocookie.com'
  ) {
    if (parsed.pathname === '/watch' || parsed.pathname === '/watch/') {
      candidate = parsed.searchParams.get('v');
    } else if (parts[0] === 'shorts' && parts[1]) {
      candidate = parts[1];
      kindLabel = 'Shorts';
    } else if (parts[0] === 'live' && parts[1]) {
      candidate = parts[1];
      kindLabel = 'Live';
    } else if ((parts[0] === 'embed' || parts[0] === 'v') && parts[1]) {
      candidate = parts[1];
    }
  }

  if (candidate && /^[a-zA-Z0-9_-]{11}$/.test(candidate)) {
    return { videoId: candidate, kindLabel };
  }
  return { videoId: null, kindLabel };
}

export function classifyExternalLink(rawUrl: string, rawText?: string): ParsedExternalLink | null {
  const safeUrl = normalizeSafeExternalUrl(rawUrl);
  if (!safeUrl) return null;

  let parsed: URL;
  try {
    parsed = new URL(safeUrl);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  const displayDomain = host.replace(/^www\./, '');
  const rawPath = `${parsed.pathname}${parsed.search}`.replace(/^\/$/, '');
  const pathSummary = rawPath.length > 68 ? `${rawPath.slice(0, 65)}...` : rawPath || '/';

  // 1. YouTube
  if (
    displayDomain === 'youtube.com' ||
    displayDomain === 'm.youtube.com' ||
    displayDomain === 'music.youtube.com' ||
    displayDomain === 'youtu.be' ||
    displayDomain === 'youtube-nocookie.com'
  ) {
    const { videoId, kindLabel } = extractYouTubeVideoId(parsed);
    return {
      rawText: rawText || rawUrl,
      url: safeUrl,
      provider: 'youtube',
      domain: displayDomain,
      pathSummary,
      badge: videoId ? `YouTube ${kindLabel}` : 'YouTube',
      ...(videoId
        ? {
            videoId,
            thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
          }
        : {}),
    };
  }

  // 2. Instagram
  if (
    displayDomain === 'instagram.com' ||
    displayDomain === 'm.instagram.com' ||
    displayDomain === 'instagr.am'
  ) {
    const parts = parsed.pathname.split('/').filter(Boolean);
    const kindSeg = (parts[0] || '').toLowerCase();
    let badge = 'Instagram';
    let code: string | undefined;

    if (kindSeg === 'reel' || kindSeg === 'reels') {
      badge = 'Instagram Reel';
      code = parts[1];
    } else if (kindSeg === 'p') {
      badge = 'Instagram Post';
      code = parts[1];
    } else if (kindSeg === 'tv') {
      badge = 'Instagram Video';
      code = parts[1];
    } else if (kindSeg === 'stories') {
      badge = 'Instagram Story';
      code = parts[1];
    } else if (kindSeg === 'share') {
      badge = 'Instagram Share';
      code = parts[2] || parts[1];
    } else if (parts[0]) {
      badge = `@${parts[0].replace(/^@/, '')}`;
    }

    return {
      rawText: rawText || rawUrl,
      url: safeUrl,
      provider: 'instagram',
      domain: 'instagram.com',
      pathSummary,
      badge,
      ...(code ? { contentCode: code } : {}),
    };
  }

  // 3. Ordinary website URL
  return {
    rawText: rawText || rawUrl,
    url: safeUrl,
    provider: 'web',
    domain: displayDomain,
    pathSummary,
    badge: displayDomain,
  };
}

export function splitTextWithLinks(text: string): TextLinkSegment[] {
  if (!text) return [];
  const segments: TextLinkSegment[] = [];
  let lastIndex = 0;

  URL_MATCH_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = URL_MATCH_REGEX.exec(text)) !== null) {
    const matchStart = match.index;
    const rawMatched = match[0];

    // Skip matches embedded inside email addresses or words (e.g. foo@instagram.com)
    const prevChar = matchStart > 0 ? text[matchStart - 1] : '';
    if (prevChar && /[a-zA-Z0-9_@.]/.test(prevChar)) {
      continue;
    }

    const cleanRaw = trimTrailingPunctuation(rawMatched);
    const parsed = classifyExternalLink(cleanRaw, cleanRaw);
    if (!parsed) {
      continue;
    }

    if (matchStart > lastIndex) {
      segments.push({ type: 'text', value: text.slice(lastIndex, matchStart) });
    }
    segments.push({
      type: 'link',
      value: cleanRaw,
      link: parsed,
    });
    lastIndex = matchStart + cleanRaw.length;
    URL_MATCH_REGEX.lastIndex = lastIndex;
  }

  if (lastIndex < text.length) {
    segments.push({ type: 'text', value: text.slice(lastIndex) });
  }

  return segments.length > 0 ? segments : [{ type: 'text', value: text }];
}

export function extractLinksFromText(text: string, maxLinks = 3): ParsedExternalLink[] {
  const segments = splitTextWithLinks(text);
  const seen = new Set<string>();
  const out: ParsedExternalLink[] = [];
  for (const seg of segments) {
    if (seg.type === 'link' && seg.link && !seen.has(seg.link.url)) {
      seen.add(seg.link.url);
      out.push(seg.link);
      if (out.length >= maxLinks) break;
    }
  }
  return out;
}

/**
 * Fetches public title/author metadata strictly from YouTube's allowlisted oEmbed endpoint.
 * Never fetches arbitrary user URLs and never sends credentials or cookies.
 */
export async function fetchSafeYouTubeMeta(videoId: string): Promise<SafeYouTubeMeta | null> {
  if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) return null;
  if (ytMetaCache.has(videoId)) return ytMetaCache.get(videoId) ?? null;

  const existing = ytInflight.get(videoId);
  if (existing) return existing;

  const promise = (async (): Promise<SafeYouTubeMeta | null> => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 3500);
    try {
      const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
      const endpoint = `https://www.youtube.com/oembed?url=${encodeURIComponent(
        watchUrl
      )}&format=json`;
      const res = await fetch(endpoint, {
        method: 'GET',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        signal: controller.signal,
      });
      if (!res.ok) {
        ytMetaCache.set(videoId, null);
        return null;
      }
      const data = (await res.json()) as { title?: unknown; author_name?: unknown };
      const title = typeof data.title === 'string' ? data.title.trim().slice(0, 140) : '';
      const authorName =
        typeof data.author_name === 'string' ? data.author_name.trim().slice(0, 80) : '';
      if (!title) {
        ytMetaCache.set(videoId, null);
        return null;
      }
      const meta = { title, authorName };
      ytMetaCache.set(videoId, meta);
      return meta;
    } catch {
      ytMetaCache.set(videoId, null);
      return null;
    } finally {
      window.clearTimeout(timeout);
      ytInflight.delete(videoId);
    }
  })();

  ytInflight.set(videoId, promise);
  return promise;
}

export async function openExternalLink(rawUrl: string): Promise<boolean> {
  const safeUrl = normalizeSafeExternalUrl(rawUrl);
  if (!safeUrl || typeof window === 'undefined') return false;

  // 1. Android native APK: opens installed app (YouTube / Instagram) or falls back to browser
  const bridge = window.VibeAndroidBridge;
  if (bridge?.openExternalUrl) {
    try {
      if (bridge.openExternalUrl(safeUrl)) {
        return true;
      }
    } catch {
      // Fallback below
    }
  }

  // 2. Tauri v2 Windows Desktop: opens default system browser cleanly via Rust command
  const tauri = window as unknown as {
    __TAURI_INTERNALS__?: { invoke?: (cmd: string, args?: Record<string, unknown>) => Promise<unknown> };
    __TAURI__?: { core?: { invoke?: (cmd: string, args?: Record<string, unknown>) => Promise<unknown> } };
  };
  const invoke = tauri.__TAURI_INTERNALS__?.invoke || tauri.__TAURI__?.core?.invoke;
  if (invoke) {
    try {
      await invoke('open_external_url', { url: safeUrl });
      return true;
    } catch {
      // Fallback below
    }
  }

  // 3. Standard Web / PWA: open in new tab safely without window.open or opener leaks
  try {
    const anchor = document.createElement('a');
    anchor.href = safeUrl;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    anchor.referrerPolicy = 'no-referrer';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    return true;
  } catch {
    return false;
  }
}
