export interface PasswordRequirementCheck {
  minLength: boolean;
  recommendedLength: boolean;
  hasLetter: boolean;
  hasNumber: boolean;
  score: 0 | 1 | 2 | 3;
  label: 'Too short' | 'Fair' | 'Good' | 'Strong';
}

export interface MappedAuthError {
  category:
    | 'cancelled'
    | 'network'
    | 'invalid_credentials'
    | 'duplicate_email'
    | 'weak_password'
    | 'invalid_email'
    | 'provider_disabled'
    | 'provider_conflict'
    | 'oauth_config'
    | 'no_google_account'
    | 'play_services'
    | 'rate_limited'
    | 'session_expired'
    | 'unknown';
  message: string;
}

export interface NativeGoogleErrorClassification {
  code:
    | 'cancelled'
    | 'sha1_not_configured'
    | 'network_error'
    | 'no_credential'
    | 'play_services_error'
    | 'config_error'
    | 'auth_failed';
  message: string;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function validateEmail(raw: string): { valid: boolean; normalized: string; error?: string } {
  const normalized = normalizeEmail(raw);
  if (!normalized) {
    return { valid: false, normalized, error: 'Please enter your email address.' };
  }
  if (normalized.length > 254 || !EMAIL_PATTERN.test(normalized)) {
    return { valid: false, normalized, error: 'Please enter a valid email address (for example, name@example.com).' };
  }
  return { valid: true, normalized };
}

export function evaluatePasswordRequirements(password: string): PasswordRequirementCheck {
  const minLength = password.length >= 6;
  const recommendedLength = password.length >= 8;
  const hasLetter = /[a-zA-Z]/.test(password);
  const hasNumber = /\d/.test(password);

  if (!minLength) {
    return { minLength, recommendedLength, hasLetter, hasNumber, score: 0, label: 'Too short' };
  }
  if (recommendedLength && hasLetter && hasNumber) {
    return { minLength, recommendedLength, hasLetter, hasNumber, score: 3, label: 'Strong' };
  }
  if ((recommendedLength && (hasLetter || hasNumber)) || (hasLetter && hasNumber)) {
    return { minLength, recommendedLength, hasLetter, hasNumber, score: 2, label: 'Good' };
  }
  return { minLength, recommendedLength, hasLetter, hasNumber, score: 1, label: 'Fair' };
}

export function validatePasswordForSignup(
  password: string,
  confirmPassword: string
): { valid: boolean; error?: string } {
  if (password.length < 6) {
    return { valid: false, error: 'Password must be at least 6 characters long.' };
  }
  if (password.length > 128) {
    return { valid: false, error: 'Password must be 128 characters or fewer.' };
  }
  if (password !== confirmPassword) {
    return { valid: false, error: 'Passwords do not match. Please re-enter both fields.' };
  }
  return { valid: true };
}

/**
 * Classifies Android Credential Manager exceptions accurately so OAuth / SHA-1 / Play Services
 * rejections (which Play Services often wraps inside GetCredentialCancellationException with
 * codes like [16] Account reauth failed or 28444) are NEVER misreported as user cancellations.
 */
export function classifyNativeGoogleError(
  exceptionName: string,
  rawMessage: string
): NativeGoogleErrorClassification {
  const name = (exceptionName || '').toLowerCase();
  const msg = (rawMessage || '').trim();
  const lower = msg.toLowerCase();

  const isOAuthOrShaConfigError =
    lower.includes('28444') ||
    lower.includes('developer console is not set up') ||
    lower.includes('developer_error') ||
    lower.includes('10:') ||
    lower.includes('[16]') ||
    lower.includes('16:') ||
    lower.includes('reauth failed') ||
    lower.includes('caller is not authorized') ||
    lower.includes('caller has been temporarily blocked') ||
    lower.includes('not authorized') ||
    lower.includes('sha-1') ||
    lower.includes('sha1') ||
    lower.includes('invalid_client') ||
    lower.includes('cannot find a matching credential') ||
    lower.includes('misconfigured');

  if (isOAuthOrShaConfigError) {
    return {
      code: 'sha1_not_configured',
      message:
        'Google Sign-In was rejected by Google Play Services for this APK certificate. Add Android app com.vibe.messaging and this APK’s SHA-1 & SHA-256 fingerprints in Firebase Console → Project Settings → Your apps, then rebuild or wait a few minutes for OAuth propagation.',
    };
  }

  const isNetworkError =
    lower.includes('network') ||
    lower.includes('offline') ||
    lower.includes('timeout') ||
    lower.includes('timed out') ||
    lower.includes('unable to resolve') ||
    lower.includes('connection');

  if (isNetworkError) {
    return {
      code: 'network_error',
      message: 'Network error during Google Sign-In. Check your internet connection and try again.',
    };
  }

  if (name.includes('nocredential')) {
    return {
      code: 'no_credential',
      message:
        'No eligible Google account was found on this device. Add a Google account in Android Settings and ensure Google Play Services is up to date.',
    };
  }

  if (
    lower.includes('play services') ||
    lower.includes('gms') ||
    lower.includes('provider') ||
    lower.includes('unsupported')
  ) {
    return {
      code: 'play_services_error',
      message:
        'Google Play Services is unavailable or outdated on this device. Update Google Play Services in the Play Store and try again.',
    };
  }

  const isGenuineCancellation =
    name.includes('cancellation') ||
    lower.includes('cancelled by the user') ||
    lower.includes('canceled by the user') ||
    lower.includes('user canceled') ||
    lower.includes('user cancelled');

  if (isGenuineCancellation) {
    return {
      code: 'cancelled',
      message: 'Google sign-in was cancelled. Tap Continue with Google whenever you are ready.',
    };
  }

  return {
    code: 'auth_failed',
    message: msg
      ? `Google Sign-In failed (${msg.slice(0, 140)}). Check your internet connection and OAuth configuration.`
      : 'Google Sign-In failed. Check your internet connection and Google Play Services.',
  };
}

export function mapAuthError(err: unknown): MappedAuthError {
  const code = String((err as { code?: string })?.code || '').toLowerCase();
  const msg = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  const combined = `${code} ${msg}`.toLowerCase();

  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found' ||
    code === 'auth/invalid-login-credentials' ||
    combined.includes('invalid-credential') ||
    combined.includes('invalid-login-credentials') ||
    combined.includes('wrong-password') ||
    combined.includes('user-not-found')
  ) {
    return {
      category: 'invalid_credentials',
      message: 'Incorrect email or password. Double-check your details or use Forgot password.',
    };
  }

  if (code === 'auth/email-already-in-use' || combined.includes('email-already-in-use')) {
    return {
      category: 'duplicate_email',
      message:
        'An account already exists with this email address. Switch to Sign In or continue with Google.',
    };
  }

  if (code === 'auth/weak-password' || combined.includes('weak-password')) {
    return {
      category: 'weak_password',
      message: 'Password is too weak. Use at least 6 characters (8+ with letters and numbers recommended).',
    };
  }

  if (code === 'auth/invalid-email' || combined.includes('invalid-email')) {
    return {
      category: 'invalid_email',
      message: 'Please enter a valid email address.',
    };
  }

  if (
    code === 'auth/operation-not-allowed' ||
    combined.includes('operation-not-allowed') ||
    combined.includes('admin_restricted_operation')
  ) {
    return {
      category: 'provider_disabled',
      message:
        'Email & Password sign-in is currently disabled in Firebase Console for this project. Enable it under Firebase Console → Authentication → Sign-in method → Email/Password.',
    };
  }

  if (
    code === 'auth/account-exists-with-different-credential' ||
    combined.includes('account-exists-with-different-credential')
  ) {
    return {
      category: 'provider_conflict',
      message:
        'An account with this email already exists using another sign-in method. Sign in with your original method to keep your existing chats and profile.',
    };
  }

  if (code === 'auth/too-many-requests' || combined.includes('too-many-requests')) {
    return {
      category: 'rate_limited',
      message: 'Too many attempts. Please wait a minute before trying again.',
    };
  }

  if (
    code === 'auth/network-request-failed' ||
    combined.includes('network-request-failed') ||
    combined.includes('network error')
  ) {
    return {
      category: 'network',
      message: 'Network connection error. Check your internet connection and try again.',
    };
  }

  if (
    code === 'auth/user-disabled' ||
    code === 'auth/user-token-expired' ||
    code === 'auth/invalid-user-token' ||
    combined.includes('user-disabled') ||
    combined.includes('user-token-expired')
  ) {
    return {
      category: 'session_expired',
      message: 'Your session is no longer valid. Please sign in again.',
    };
  }

  if (
    code === 'auth/unauthorized-domain' ||
    combined.includes('unauthorized-domain') ||
    combined.includes('sha1_not_configured') ||
    combined.includes('28444') ||
    combined.includes('invalid_client')
  ) {
    return {
      category: 'oauth_config',
      message:
        'Sign-in is not authorized for this domain or APK certificate yet. Verify Authorized Domains and Android SHA-1/SHA-256 fingerprints in Firebase Console.',
    };
  }

  if (
    code === 'auth/popup-closed-by-user' ||
    code === 'auth/cancelled-popup-request' ||
    combined.includes('popup-closed-by-user') ||
    combined.includes('cancelled-popup-request')
  ) {
    return {
      category: 'cancelled',
      message: 'Sign-in was cancelled. Tap Continue with Google whenever you are ready.',
    };
  }

  if (combined.includes('no_credential') || combined.includes('no eligible google account')) {
    return {
      category: 'no_google_account',
      message:
        'No Google account is available on this device. Add a Google account in Android Settings and try again.',
    };
  }

  return {
    category: 'unknown',
    message: msg && !msg.startsWith('Firebase:') ? msg : 'Authentication failed. Please try again.',
  };
}

export function isSessionRevocationError(err: unknown): boolean {
  const code = String((err as { code?: string })?.code || '').toLowerCase();
  const msg = err instanceof Error ? err.message.toLowerCase() : '';
  return (
    code === 'auth/user-token-expired' ||
    code === 'auth/user-disabled' ||
    code === 'auth/invalid-user-token' ||
    code === 'auth/user-not-found' ||
    msg.includes('user-token-expired') ||
    msg.includes('user-disabled') ||
    msg.includes('invalid-user-token')
  );
}
