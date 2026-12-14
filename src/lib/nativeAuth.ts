import { GoogleAuthProvider, signInWithCredential } from 'firebase/auth';
import { auth, firebaseProjectConfig } from './firebase';

const APK_CALLBACK_SCHEME = 'com.vibe.messaging://auth-callback';
const STATE_STORAGE_KEY = 'vibe_native_auth_state';

let memoryAuthState = '';

export interface ApkSigningInfo {
  packageName: string;
  buildType: 'debug' | 'release' | string;
  sha1: string;
  sha256: string;
}

export interface NativeGoogleResult {
  idToken?: string;
  errorCode?: string;
  errorMessage?: string;
  packageName?: string;
  buildType?: string;
  sha1?: string;
  sha256?: string;
}

export interface NativeCallActionPayload {
  callId: string;
  action: 'accept' | 'decline' | 'open';
}

interface VibeAndroidBridgeApi {
  startNativeGoogleSignIn?: (webClientId: string, preferredWebOrigin: string, state: string) => void;
  consumePendingGoogleResult?: () => string;
  getApkSigningInfo?: () => string;
  startGoogleAuth?: (state: string, preferredOrigin: string) => void;
  openAuthUrl?: (url: string) => void;
  consumePendingAuthFragment?: () => string;
  showIncomingCallNotification?: (
    callId: string,
    callerName: string,
    callKind: string,
    callerPhotoUrl: string
  ) => void;
  dismissIncomingCallNotification?: (callId: string) => void;
  consumePendingCallAction?: () => string;
  setCanGoBack?: (canGoBack: boolean) => void;
  updateSystemBars?: (bgColorHex: string, lightIcons: boolean) => void;
}

declare global {
  interface Window {
    VibeAndroidBridge?: VibeAndroidBridgeApi;
    __VIBE_NATIVE_AUTH_HASH__?: string;
    Capacitor?: {
      isNativePlatform?: () => boolean;
      getPlatform?: () => string;
    };
  }
}

export function isNativeAndroidApp(): boolean {
  if (typeof window === 'undefined') return false;
  if (
    window.VibeAndroidBridge &&
    (typeof window.VibeAndroidBridge.startNativeGoogleSignIn === 'function' ||
      typeof window.VibeAndroidBridge.startGoogleAuth === 'function' ||
      typeof window.VibeAndroidBridge.openAuthUrl === 'function')
  ) {
    return true;
  }
  const cap = window.Capacitor;
  if (cap?.isNativePlatform?.() && cap.getPlatform?.() === 'android') {
    return true;
  }
  return false;
}

export function isApkAuthBridgeMode(): { active: boolean; state: string } {
  if (typeof window === 'undefined') return { active: false, state: '' };
  const params = new URLSearchParams(window.location.search);
  const active = params.get('vibe_apk_auth') === '1';
  const state = (params.get('state') || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  return { active, state };
}

function createNonce(): string {
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function startNativeGoogleSignIn(): { launched: boolean; mode: 'native' | 'browser' | 'none' } {
  const state = createNonce();
  memoryAuthState = state;
  try {
    sessionStorage.setItem(STATE_STORAGE_KEY, state);
    localStorage.setItem(STATE_STORAGE_KEY, state);
  } catch {
    // ignore storage restriction
  }

  const configuredWebUrl = (import.meta.env.VITE_WEB_AUTH_URL as string | undefined)?.trim() || '';
  const webClientId =
    (import.meta.env.VITE_GOOGLE_WEB_CLIENT_ID as string | undefined)?.trim() ||
    firebaseProjectConfig.oAuthClientId ||
    '';

  if (
    window.VibeAndroidBridge &&
    typeof window.VibeAndroidBridge.startNativeGoogleSignIn === 'function'
  ) {
    window.VibeAndroidBridge.startNativeGoogleSignIn(webClientId, configuredWebUrl, state);
    return { launched: true, mode: 'native' };
  }

  if (
    window.VibeAndroidBridge &&
    typeof window.VibeAndroidBridge.startGoogleAuth === 'function' &&
    configuredWebUrl.startsWith('https://')
  ) {
    window.VibeAndroidBridge.startGoogleAuth(state, configuredWebUrl);
    return { launched: true, mode: 'browser' };
  }

  return { launched: false, mode: 'none' };
}

export function consumePendingNativeGoogleResult(): NativeGoogleResult | null {
  if (typeof window === 'undefined') return null;
  if (
    window.VibeAndroidBridge &&
    typeof window.VibeAndroidBridge.consumePendingGoogleResult === 'function'
  ) {
    const raw = window.VibeAndroidBridge.consumePendingGoogleResult();
    if (!raw) return null;
    try {
      return JSON.parse(raw) as NativeGoogleResult;
    } catch {
      return null;
    }
  }
  return null;
}

export function consumePendingNativeAuthHash(): string {
  if (typeof window === 'undefined') return '';
  if (
    window.VibeAndroidBridge &&
    typeof window.VibeAndroidBridge.consumePendingAuthFragment === 'function'
  ) {
    const fragment = window.VibeAndroidBridge.consumePendingAuthFragment();
    if (fragment) return fragment;
  }
  if (window.__VIBE_NATIVE_AUTH_HASH__) {
    const fragment = window.__VIBE_NATIVE_AUTH_HASH__;
    window.__VIBE_NATIVE_AUTH_HASH__ = '';
    return fragment;
  }
  return '';
}

export function buildApkAuthCallbackUrl(
  idToken: string,
  accessToken: string,
  state: string
): string {
  const fragment = new URLSearchParams();
  if (idToken) fragment.set('idToken', idToken);
  if (accessToken) fragment.set('accessToken', accessToken);
  if (state) fragment.set('state', state);
  return `${APK_CALLBACK_SCHEME}#${fragment.toString()}`;
}

export function clearNativeAuthState(): void {
  memoryAuthState = '';
  try {
    sessionStorage.removeItem(STATE_STORAGE_KEY);
    localStorage.removeItem(STATE_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export async function signInWithNativeGoogleIdToken(idToken: string): Promise<boolean> {
  const cleaned = (idToken || '').trim();
  if (!cleaned || cleaned.split('.').length !== 3) {
    throw new Error('Google did not return a valid sign-in token. Please try again.');
  }
  clearNativeAuthState();
  const credential = GoogleAuthProvider.credential(cleaned);
  await signInWithCredential(auth, credential);
  return true;
}

export async function completeNativeGoogleSignIn(rawHash: string): Promise<boolean> {
  const cleaned = (rawHash || '').replace(/^#/, '').trim();
  if (!cleaned) return false;

  const params = new URLSearchParams(cleaned);
  const idToken = (params.get('idToken') || '').trim();
  const accessToken = (params.get('accessToken') || '').trim();
  const returnedState = (params.get('state') || '').trim();

  let expectedState = memoryAuthState;
  if (!expectedState) {
    try {
      expectedState =
        sessionStorage.getItem(STATE_STORAGE_KEY) ||
        localStorage.getItem(STATE_STORAGE_KEY) ||
        '';
    } catch {
      expectedState = '';
    }
  }

  // Require matching CSRF state when an expected state was stored
  if (expectedState && (!returnedState || expectedState !== returnedState)) {
    clearNativeAuthState();
    throw new Error('Sign-in session expired or mismatched. Please tap Continue with Google again.');
  }

  if (!idToken && !accessToken) {
    throw new Error('Google did not return a valid sign-in token. Please try again.');
  }

  clearNativeAuthState();

  const credential = GoogleAuthProvider.credential(idToken || null, accessToken || null);
  await signInWithCredential(auth, credential);
  return true;
}

export function setAndroidCanGoBack(canGoBack: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.VibeAndroidBridge?.setCanGoBack?.(canGoBack);
  } catch {
    // ignore
  }
}

export function syncAndroidSystemBars(bgColorHex: string, lightIcons: boolean): void {
  if (typeof window === 'undefined') return;
  if (!/^#[0-9a-fA-F]{6}$/.test(bgColorHex)) return;
  try {
    window.VibeAndroidBridge?.updateSystemBars?.(bgColorHex, lightIcons);
  } catch {
    // ignore
  }
}

export function consumePendingNativeCallAction(): NativeCallActionPayload | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.VibeAndroidBridge?.consumePendingCallAction?.();
    if (!raw) return null;
    const parsed = JSON.parse(raw) as NativeCallActionPayload;
    if (parsed && typeof parsed.callId === 'string' && parsed.callId) {
      return parsed;
    }
  } catch {
    // ignore
  }
  return null;
}

export function getNativeApkSigningInfo(): ApkSigningInfo | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.VibeAndroidBridge?.getApkSigningInfo?.();
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ApkSigningInfo>;
    if (parsed && (parsed.sha1 || parsed.sha256)) {
      return {
        packageName: parsed.packageName || 'com.vibe.messaging',
        buildType: parsed.buildType || 'unknown',
        sha1: parsed.sha1 || '',
        sha256: parsed.sha256 || '',
      };
    }
  } catch {
    // ignore
  }
  return null;
}

