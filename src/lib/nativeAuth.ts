import { GoogleAuthProvider, signInWithCredential } from 'firebase/auth';
import { auth } from './firebase';

const APK_CALLBACK_SCHEME = 'com.vibe.messaging://auth-callback';
const STATE_STORAGE_KEY = 'vibe_native_auth_state';
const DEV_AUTH_ORIGIN =
  'https://ais-dev-tuqr5hqnvom5i6pxbuqhyc-729027538399.asia-southeast1.run.app';

let memoryAuthState = '';

interface VibeAndroidBridgeApi {
  startGoogleAuth?: (state: string, preferredOrigin: string) => void;
  openAuthUrl?: (url: string) => void;
  consumePendingAuthFragment?: () => string;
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
    (typeof window.VibeAndroidBridge.startGoogleAuth === 'function' ||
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

export function startNativeGoogleSignIn(): boolean {
  const state = createNonce();
  memoryAuthState = state;
  try {
    sessionStorage.setItem(STATE_STORAGE_KEY, state);
    localStorage.setItem(STATE_STORAGE_KEY, state);
  } catch {
    // ignore storage restriction
  }

  const configured = (import.meta.env.VITE_WEB_AUTH_URL as string | undefined)?.trim() || '';

  if (
    window.VibeAndroidBridge &&
    typeof window.VibeAndroidBridge.startGoogleAuth === 'function'
  ) {
    window.VibeAndroidBridge.startGoogleAuth(state, configured);
    return true;
  }

  if (
    window.VibeAndroidBridge &&
    typeof window.VibeAndroidBridge.openAuthUrl === 'function'
  ) {
    const origin =
      configured && configured.startsWith('https://')
        ? configured.replace(/\/+$/, '')
        : DEV_AUTH_ORIGIN;
    const url = `${origin}/?vibe_apk_auth=1&state=${encodeURIComponent(state)}`;
    window.VibeAndroidBridge.openAuthUrl(url);
    return true;
  }

  return false;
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

export async function completeNativeGoogleSignIn(rawHash: string): Promise<boolean> {
  const cleaned = (rawHash || '').replace(/^#/, '').trim();
  if (!cleaned) return false;

  const params = new URLSearchParams(cleaned);
  const idToken = params.get('idToken') || '';
  const accessToken = params.get('accessToken') || '';
  const returnedState = params.get('state') || '';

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

  if (expectedState && returnedState && expectedState !== returnedState) {
    throw new Error('Sign-in session expired or mismatched. Please tap Continue with Google again.');
  }

  if (!idToken && !accessToken) {
    throw new Error('Google did not return a valid sign-in token. Please try again.');
  }

  memoryAuthState = '';
  try {
    sessionStorage.removeItem(STATE_STORAGE_KEY);
    localStorage.removeItem(STATE_STORAGE_KEY);
  } catch {
    // ignore
  }

  const credential = GoogleAuthProvider.credential(idToken || null, accessToken || null);
  await signInWithCredential(auth, credential);
  return true;
}
