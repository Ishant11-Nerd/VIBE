import React, { useEffect, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  getRedirectResult,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  updateProfile,
} from 'firebase/auth';
import {
  AlertCircle,
  ArrowRight,
  AtSign,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Heart,
  Loader2,
  Lock,
  Mail,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Sun,
  User as UserIcon,
} from 'lucide-react';
import {
  classifyNativeGoogleError,
  evaluatePasswordRequirements,
  mapAuthError,
  validateEmail,
  validatePasswordForSignup,
} from '../../lib/authHelpers';
import { auth, googleProvider } from '../../lib/firebase';
import { compressImage, uploadMediaToStorage, useResolvedMediaUrl } from '../../lib/media';
import {
  ApkSigningInfo,
  buildApkAuthCallbackUrl,
  completeNativeGoogleSignIn,
  consumePendingNativeAuthHash,
  consumePendingNativeGoogleResult,
  getNativeApkSigningInfo,
  isNativeAndroidApp,
  signInWithNativeGoogleIdToken,
  startNativeGoogleSignIn,
} from '../../lib/nativeAuth';
import {
  completeUserOnboarding,
  isUsernameAvailable,
  sanitizeUsername,
} from '../../lib/vibeService';
import { useVibe } from '../../context/VibeContext';
import { VibeMark } from '../common/VibeLogo';
import { ThemeDecorations } from '../themes/ThemeDecorations';

export const ApkGoogleAuthBridge: React.FC<{ state: string }> = ({ state }) => {
  const { resolvedColorMode, activeThemeId } = useVibe();
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [callbackUrl, setCallbackUrl] = useState<string | null>(null);

  const finishWithTokens = (idToken: string, accessToken: string) => {
    if (!idToken && !accessToken) {
      setErrorMsg('Google did not return a sign-in token. Please try again.');
      return;
    }
    const deepLink = buildApkAuthCallbackUrl(idToken, accessToken, state);
    setCallbackUrl(deepLink);
    window.location.href = deepLink;
  };

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const redirectResult = await getRedirectResult(auth);
        if (!active || !redirectResult) return;
        const cred = GoogleAuthProvider.credentialFromResult(redirectResult);
        finishWithTokens(cred?.idToken || '', cred?.accessToken || '');
      } catch (err) {
        if (!active) return;
        const msg = err instanceof Error ? err.message : 'Google sign-in failed.';
        setErrorMsg(msg);
      }
    })();
    return () => {
      active = false;
    };
  }, [state]);

  const handleBridgeSignIn = async () => {
    setErrorMsg(null);
    setBusy(true);
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    try {
      const result = await signInWithPopup(auth, provider);
      const cred = GoogleAuthProvider.credentialFromResult(result);
      finishWithTokens(cred?.idToken || '', cred?.accessToken || '');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in failed.';
      if (
        msg.includes('popup-blocked') ||
        msg.includes('operation-not-supported-in-this-environment')
      ) {
        try {
          await signInWithRedirect(auth, provider);
          return;
        } catch (redirectErr) {
          setErrorMsg(
            redirectErr instanceof Error ? redirectErr.message : 'Google sign-in failed.'
          );
        }
      } else if (msg.includes('popup-closed-by-user')) {
        setErrorMsg('Sign-in window was closed. Tap Continue with Google to try again.');
      } else {
        setErrorMsg(msg);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative min-h-screen flex items-center justify-center p-6 pt-safe pb-safe bg-[var(--vibe-app-bg)] text-[var(--vibe-text)] overflow-hidden">
      <ThemeDecorations themeId={activeThemeId} mode={resolvedColorMode} variant="auth" />
      <div className="relative z-10 max-w-md w-full rounded-3xl p-8 bg-[var(--vibe-surface)] border border-[var(--vibe-border)] shadow-xl text-center">
        <div className="flex items-center justify-center gap-3 mb-6">
          <VibeMark size={42} />
          <span className="text-xl font-extrabold font-display tracking-tight">VIBE</span>
        </div>

        <h1 className="text-2xl font-bold font-display">
          {callbackUrl ? 'Signed in to Google' : 'Sign in to VIBE Android'}
        </h1>
        <p className="mt-2 text-sm text-[var(--vibe-text-muted)] leading-relaxed">
          {callbackUrl
            ? 'Returning you to the VIBE app now. If it does not open automatically, tap the button below.'
            : 'Choose your Google account below to finish signing into the VIBE Android app securely.'}
        </p>

        {errorMsg && (
          <div className="mt-4 rounded-xl p-3 text-xs bg-rose-500/10 text-rose-600 dark:text-rose-400 leading-relaxed text-left">
            {errorMsg}
          </div>
        )}

        {callbackUrl ? (
          <div className="mt-6 space-y-3">
            <a
              href={callbackUrl}
              className="w-full h-12 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition hover:opacity-90"
              style={{ backgroundColor: 'var(--vibe-accent)', color: 'var(--vibe-accent-text)' }}
            >
              <span>Open VIBE App</span>
              <ExternalLink className="w-4 h-4" />
            </a>
            <button
              type="button"
              onClick={() => {
                setCallbackUrl(null);
                void handleBridgeSignIn();
              }}
              className="w-full h-11 rounded-xl text-xs font-medium border border-[var(--vibe-border)] hover:bg-[var(--vibe-surface-elevated)] transition cursor-pointer"
            >
              Use a different Google account
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => void handleBridgeSignIn()}
            disabled={busy}
            className="mt-6 w-full h-12 rounded-xl border border-[var(--vibe-border)] bg-[var(--vibe-app-bg)] hover:bg-[var(--vibe-surface-elevated)] text-sm font-semibold flex items-center justify-center gap-3 transition cursor-pointer disabled:opacity-50"
          >
            <svg className="w-5 h-5" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              />
              <path
                fill="#34A853"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
              <path
                fill="#FBBC05"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
              />
              <path
                fill="#EA4335"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
              />
            </svg>
            <span>{busy ? 'Opening Google...' : 'Continue with Google'}</span>
          </button>
        )}
      </div>
    </div>
  );
};

export const AuthOnboarding: React.FC = () => {
  const {
    firebaseUser,
    profile,
    profileLoaded,
    colorMode,
    resolvedColorMode,
    toggleColorMode,
    activeThemeId,
    logout,
    notify,
  } = useVibe();

  const isDark = resolvedColorMode === 'dark';

  const [authMode, setAuthMode] = useState<'signin' | 'signup' | 'reset'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [busyAction, setBusyAction] = useState<
    'google' | 'email' | 'reset' | 'verify' | 'resend' | 'profile' | null
  >(null);
  const isBusy = busyAction !== null;
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [apkCertDiagnostic, setApkCertDiagnostic] = useState<ApkSigningInfo | null>(null);
  const [resetCooldown, setResetCooldown] = useState(0);
  const [verifyCooldown, setVerifyCooldown] = useState(0);
  const nativeAuthInFlightRef = useRef(false);

  const passwordCheck = evaluatePasswordRequirements(password);
  const passwordsMatch = confirmPassword.length > 0 && password === confirmPassword;

  // Countdown timers for anti-spam cooldowns (Forgot Password & Email Verification resend)
  useEffect(() => {
    if (resetCooldown <= 0) return;
    const id = window.setTimeout(() => setResetCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(id);
  }, [resetCooldown]);

  useEffect(() => {
    if (verifyCooldown <= 0) return;
    const id = window.setTimeout(() => setVerifyCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(id);
  }, [verifyCooldown]);

  // Keep profile display name & photo synced if firebaseUser changes (e.g. account switch)
  useEffect(() => {
    setDisplayName(firebaseUser?.displayName || '');
    setPhotoURL(firebaseUser?.photoURL || '');
    if (firebaseUser) {
      setErrorMsg(null);
      setInfoMsg(null);
    }
  }, [firebaseUser?.uid, firebaseUser?.displayName, firebaseUser?.photoURL]);

  // Profile setup state
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState(firebaseUser?.displayName || '');
  const [bio, setBio] = useState('');
  const [photoURL, setPhotoURL] = useState(firebaseUser?.photoURL || '');
  const [usernameStatus, setUsernameStatus] = useState<'idle' | 'checking' | 'available' | 'taken'>(
    'idle'
  );
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const resolvedAvatarPreview = useResolvedMediaUrl(photoURL || firebaseUser?.photoURL || '');

  useEffect(() => {
    if (!isNativeAndroidApp()) return;
    let active = true;

    const processPendingNativeGoogle = async () => {
      if (nativeAuthInFlightRef.current) return;
      const result = consumePendingNativeGoogleResult();
      if (!result) return;

      if (result.idToken) {
        nativeAuthInFlightRef.current = true;
        setErrorMsg(null);
        setInfoMsg('Signing into VIBE...');
        setBusyAction('google');
        try {
          const signedIn = await signInWithNativeGoogleIdToken(result.idToken);
          if (active && signedIn) {
            setInfoMsg(null);
            notify('Signed in with Google', 'success');
          }
        } catch (err) {
          if (!active) return;
          setInfoMsg(null);
          setErrorMsg(mapAuthError(err).message);
        } finally {
          nativeAuthInFlightRef.current = false;
          if (active) setBusyAction(null);
        }
        return;
      }

      if (result.errorCode === 'fallback_browser') {
        setBusyAction(null);
        setErrorMsg(null);
        setInfoMsg(
          result.errorMessage ||
            'Finish choosing your Google account in the browser — you will return to VIBE automatically.'
        );
        return;
      }

      // Defensive re-classification: ensures genuine Play Services / SHA-1 / network errors
      // are never misreported as user cancellations even on older APK builds
      setBusyAction(null);
      setInfoMsg(null);
      const extractSigningInfo = (): ApkSigningInfo | null => {
        if (result.sha1 || result.sha256) {
          return {
            packageName: result.packageName || 'com.vibe.messaging',
            buildType: result.buildType || 'unknown',
            sha1: result.sha1 || '',
            sha256: result.sha256 || '',
          };
        }
        return getNativeApkSigningInfo();
      };

      if (result.errorCode === 'cancelled') {
        const reclassified = classifyNativeGoogleError('cancellation', result.errorMessage || '');
        setApkCertDiagnostic(
          reclassified.code === 'sha1_not_configured' ? extractSigningInfo() : null
        );
        setErrorMsg(reclassified.message);
        return;
      }
      if (result.errorCode === 'sha1_not_configured' && result.errorMessage) {
        setApkCertDiagnostic(extractSigningInfo());
        setErrorMsg(result.errorMessage);
        return;
      }
      if (result.errorMessage || result.errorCode) {
        const reclassified = classifyNativeGoogleError(
          result.errorCode || '',
          result.errorMessage || ''
        );
        setApkCertDiagnostic(
          reclassified.code === 'sha1_not_configured' ? extractSigningInfo() : null
        );
        setErrorMsg(
          reclassified.code === 'auth_failed' && result.errorMessage
            ? result.errorMessage
            : reclassified.message
        );
      }
    };

    const processPendingAuth = async () => {
      if (nativeAuthInFlightRef.current) return;
      const hash = consumePendingNativeAuthHash();
      if (!hash) return;
      nativeAuthInFlightRef.current = true;
      setErrorMsg(null);
      setInfoMsg('Completing Google sign-in...');
      setBusyAction('google');
      try {
        const signedIn = await completeNativeGoogleSignIn(hash);
        if (active && signedIn) {
          setInfoMsg(null);
          notify('Signed in with Google', 'success');
        }
      } catch (err) {
        if (!active) return;
        setInfoMsg(null);
        setErrorMsg(mapAuthError(err).message);
      } finally {
        nativeAuthInFlightRef.current = false;
        if (active) setBusyAction(null);
      }
    };

    void processPendingNativeGoogle();
    void processPendingAuth();

    const onNativeGoogleResult = () => {
      void processPendingNativeGoogle();
    };
    const onNativeAuth = () => {
      void processPendingAuth();
    };
    window.addEventListener('vibe-native-google-result', onNativeGoogleResult);
    window.addEventListener('vibe-native-auth', onNativeAuth);
    return () => {
      active = false;
      window.removeEventListener('vibe-native-google-result', onNativeGoogleResult);
      window.removeEventListener('vibe-native-auth', onNativeAuth);
    };
  }, [notify]);

  // Handle any pending web redirect result (e.g., mobile browser fallback)
  useEffect(() => {
    if (isNativeAndroidApp()) return;
    let active = true;
    void getRedirectResult(auth).catch((err) => {
      if (!active) return;
      setErrorMsg(mapAuthError(err).message);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isBusy) return;
    setErrorMsg(null);
    setInfoMsg(null);
    setApkCertDiagnostic(null);

    const emailValidation = validateEmail(email);
    if (!emailValidation.valid) {
      setErrorMsg(emailValidation.error || 'Please enter a valid email address.');
      return;
    }
    const normalizedEmail = emailValidation.normalized;

    if (authMode === 'reset') {
      if (resetCooldown > 0) {
        setErrorMsg(`Please wait ${resetCooldown}s before requesting another reset link.`);
        return;
      }
      setBusyAction('reset');
      try {
        await sendPasswordResetEmail(auth, normalizedEmail);
        setResetCooldown(60);
        setInfoMsg(
          `If an account exists for ${normalizedEmail}, a password reset link has been sent. Check your inbox and spam folder.`
        );
      } catch (err) {
        setErrorMsg(mapAuthError(err).message);
      } finally {
        setBusyAction(null);
      }
      return;
    }

    if (authMode === 'signup') {
      if (!fullName.trim()) {
        setErrorMsg('Please enter your name so friends can recognize you.');
        return;
      }
      const pwCheck = validatePasswordForSignup(password, confirmPassword);
      if (!pwCheck.valid) {
        setErrorMsg(pwCheck.error || 'Please check your password.');
        return;
      }
    } else if (!password) {
      setErrorMsg('Please enter your password.');
      return;
    }

    setBusyAction('email');
    try {
      if (authMode === 'signup') {
        const cred = await createUserWithEmailAndPassword(auth, normalizedEmail, password);
        const cleanName = fullName.trim().slice(0, 50);
        if (cleanName) {
          await updateProfile(cred.user, { displayName: cleanName });
        }
        try {
          await sendEmailVerification(cred.user);
          setVerifyCooldown(60);
        } catch {
          // Verification screen allows resending if initial send is throttled
        }
        setPassword('');
        setConfirmPassword('');
        notify('Account created! Please verify your email.', 'success');
      } else {
        await signInWithEmailAndPassword(auth, normalizedEmail, password);
        setPassword('');
        notify('Welcome back to VIBE', 'success');
      }
    } catch (err) {
      setErrorMsg(mapAuthError(err).message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleGoogleSignIn = async () => {
    if (isBusy) return;
    setErrorMsg(null);
    setInfoMsg(null);
    setApkCertDiagnostic(null);
    if (isNativeAndroidApp()) {
      setBusyAction('google');
      const { launched, mode } = startNativeGoogleSignIn();
      if (launched && mode === 'native') {
        setInfoMsg('Choose your Google account to continue.');
      } else if (launched && mode === 'browser') {
        setBusyAction(null);
        setInfoMsg(
          'Finish choosing your Google account in the browser — you will return to VIBE automatically.'
        );
      } else {
        setBusyAction(null);
        setErrorMsg(
          'Native Google Sign-In bridge is unavailable in this build. Use Email & Password below or update to the latest VIBE APK.'
        );
      }
      return;
    }
    setBusyAction('google');
    try {
      await signInWithPopup(auth, googleProvider);
      notify('Signed in with Google', 'success');
    } catch (err) {
      const code = String((err as { code?: string })?.code || '');
      const raw = err instanceof Error ? err.message : '';
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment' ||
        raw.includes('popup-blocked') ||
        raw.includes('operation-not-supported-in-this-environment')
      ) {
        try {
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch (redirectErr) {
          setErrorMsg(mapAuthError(redirectErr).message);
        }
      } else {
        setErrorMsg(mapAuthError(err).message);
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleCheckUsername = async (raw: string) => {
    const clean = sanitizeUsername(raw);
    setUsername(clean);
    if (clean.length < 3) {
      setUsernameStatus('idle');
      return;
    }
    setUsernameStatus('checking');
    try {
      const ok = await isUsernameAvailable(clean);
      setUsernameStatus(ok ? 'available' : 'taken');
    } catch {
      setUsernameStatus('idle');
    }
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !firebaseUser) return;
    setUploadingPhoto(true);
    try {
      const compressed = await compressImage(file, 512, 0.85);
      const url = await uploadMediaToStorage(
        compressed,
        `avatars/${firebaseUser.uid}/profile_${Date.now()}.jpg`,
        'image/jpeg'
      );
      setPhotoURL(url);
      notify('Profile photo uploaded', 'success');
    } catch (err) {
      setErrorMsg(
        err instanceof Error && err.message
          ? err.message
          : 'Photo upload failed. You can continue and add a photo anytime in Settings.'
      );
    } finally {
      e.target.value = '';
      setUploadingPhoto(false);
    }
  };

  const handleCompleteProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || isBusy) return;
    setErrorMsg(null);
    const clean = sanitizeUsername(username);
    if (clean.length < 3) {
      setErrorMsg('Choose a unique username (at least 3 letters, numbers, or underscores).');
      return;
    }
    setBusyAction('profile');
    try {
      await completeUserOnboarding({
        uid: firebaseUser.uid,
        email: firebaseUser.email || '',
        username: clean,
        displayName: displayName.trim() || firebaseUser.displayName || clean,
        photoURL: photoURL || firebaseUser.photoURL || '',
        bio: bio.trim(),
        initialMode: colorMode,
      });
      notify('Welcome to VIBE', 'success');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not create profile.');
    } finally {
      setBusyAction(null);
    }
  };

  // Case 1: Signed in via Email/Password, awaiting email verification
  if (firebaseUser && !firebaseUser.emailVerified) {
    return (
      <div className="relative min-h-screen flex items-center justify-center p-6 pt-safe pb-safe bg-[var(--vibe-app-bg)] text-[var(--vibe-text)] overflow-hidden">
        <ThemeDecorations themeId={activeThemeId} mode={resolvedColorMode} variant="auth" />
        <div className="relative z-10 max-w-md w-full rounded-3xl p-8 bg-[var(--vibe-surface)] border border-[var(--vibe-border)] shadow-xl">
          <div className="flex items-center justify-between gap-3 mb-6">
            <div className="flex items-center gap-3">
              <VibeMark size={40} />
              <span className="text-xl font-extrabold font-display tracking-tight">VIBE</span>
            </div>
            <button
              type="button"
              onClick={() => void toggleColorMode()}
              className="min-w-[40px] min-h-[40px] rounded-xl border border-[var(--vibe-border)] bg-[var(--vibe-app-bg)] hover:bg-[var(--vibe-surface-elevated)] flex items-center justify-center transition cursor-pointer"
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {isDark ? <Sun className="w-4 h-4 text-amber-300" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
          <h1 className="text-2xl font-bold font-display">Verify your email</h1>
          <p className="mt-2 text-sm text-[var(--vibe-text-muted)] leading-relaxed">
            We sent a verification link to{' '}
            <strong className="text-[var(--vibe-text)]">{firebaseUser.email}</strong>. Open the
            link in your inbox (or spam folder) to secure your account, then tap below.
          </p>

          {infoMsg && (
            <div className="mt-4 rounded-xl p-3 text-xs bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 flex items-start gap-2 font-medium">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{infoMsg}</span>
            </div>
          )}
          {errorMsg && (
            <div
              role="alert"
              className="mt-4 rounded-xl p-3 text-xs bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-start gap-2 font-medium"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="mt-6 space-y-3">
            <button
              type="button"
              onClick={async () => {
                if (isBusy) return;
                setErrorMsg(null);
                setInfoMsg(null);
                setBusyAction('verify');
                try {
                  await reload(firebaseUser);
                  if (auth.currentUser?.emailVerified) {
                    // Force fresh JWT so Firestore security rules immediately see email_verified == true
                    await auth.currentUser.getIdToken(true);
                    window.location.reload();
                  } else {
                    setErrorMsg(
                      'Email is not verified yet. Open the verification link in your inbox and try again.'
                    );
                  }
                } catch (err) {
                  setErrorMsg(mapAuthError(err).message);
                } finally {
                  setBusyAction(null);
                }
              }}
              disabled={isBusy}
              className="w-full h-12 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              style={{ backgroundColor: 'var(--vibe-accent)', color: 'var(--vibe-accent-text)' }}
            >
              <RefreshCw className={`w-4 h-4 ${busyAction === 'verify' ? 'animate-spin' : ''}`} />
              {busyAction === 'verify' ? 'Checking verification...' : 'I have verified — Continue'}
            </button>
            <button
              type="button"
              disabled={isBusy || verifyCooldown > 0}
              onClick={async () => {
                if (isBusy || verifyCooldown > 0) return;
                setErrorMsg(null);
                setInfoMsg(null);
                setBusyAction('resend');
                try {
                  await sendEmailVerification(firebaseUser);
                  setVerifyCooldown(60);
                  setInfoMsg('Verification email resent. Check your inbox and spam folder.');
                } catch (err) {
                  setErrorMsg(mapAuthError(err).message);
                } finally {
                  setBusyAction(null);
                }
              }}
              className="w-full h-11 rounded-xl text-sm font-medium border border-[var(--vibe-border)] hover:bg-[var(--vibe-surface-elevated)] transition cursor-pointer disabled:opacity-50"
            >
              {busyAction === 'resend'
                ? 'Sending...'
                : verifyCooldown > 0
                  ? `Resend available in ${verifyCooldown}s`
                  : 'Resend verification email'}
            </button>
            <button
              type="button"
              onClick={() => void logout()}
              disabled={isBusy}
              className="w-full py-2 text-xs text-[var(--vibe-text-muted)] hover:text-[var(--vibe-text)] cursor-pointer disabled:opacity-50"
            >
              Sign out and use another account
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Case 2: Authenticated & verified, needs to claim unique @username & set up profile
  if (firebaseUser && profileLoaded && !profile) {
    return (
      <div className="relative min-h-screen flex items-center justify-center p-5 pt-safe pb-safe bg-[var(--vibe-app-bg)] text-[var(--vibe-text)] overflow-hidden">
        <ThemeDecorations themeId={activeThemeId} mode={resolvedColorMode} variant="auth" />
        <div className="relative z-10 max-w-md w-full rounded-3xl p-7 sm:p-8 bg-[var(--vibe-surface)] border border-[var(--vibe-border)] shadow-xl">
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-3">
              <VibeMark size={38} />
              <span className="text-lg font-extrabold font-display tracking-tight">VIBE</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void toggleColorMode()}
                className="min-w-[38px] min-h-[38px] rounded-xl border border-[var(--vibe-border)] bg-[var(--vibe-app-bg)] hover:bg-[var(--vibe-surface-elevated)] flex items-center justify-center transition cursor-pointer"
                aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              >
                {isDark ? <Sun className="w-4 h-4 text-amber-300" /> : <Moon className="w-4 h-4" />}
              </button>
              <button
                onClick={logout}
                className="text-xs font-medium text-[var(--vibe-text-muted)] hover:text-[var(--vibe-text)] px-2 py-1.5 cursor-pointer"
              >
                Sign out
              </button>
            </div>
          </div>

          <h1 className="text-2xl font-bold font-display">Create your identity</h1>
          <p className="mt-1.5 text-sm text-[var(--vibe-text-muted)]">
            Pick a unique handle so close friends can find you instantly.
          </p>

          <form onSubmit={handleCompleteProfile} className="mt-6 space-y-4">
            <div className="flex items-center gap-4">
              <div className="relative">
                {resolvedAvatarPreview ? (
                  <img
                    src={resolvedAvatarPreview}
                    alt="Profile preview"
                    referrerPolicy="no-referrer"
                    className="w-16 h-16 rounded-full object-cover ring-2 ring-[var(--vibe-border)]"
                  />
                ) : (
                  <div
                    className="w-16 h-16 rounded-full flex items-center justify-center text-lg font-bold"
                    style={{
                      backgroundColor: 'var(--vibe-accent-soft)',
                      color: 'var(--vibe-accent)',
                    }}
                  >
                    {(displayName || firebaseUser.email || 'V')[0].toUpperCase()}
                  </div>
                )}
                <label className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full flex items-center justify-center shadow cursor-pointer" style={{ backgroundColor: 'var(--vibe-accent)', color: 'var(--vibe-accent-text)' }}>
                  <Camera className="w-3.5 h-3.5" />
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleAvatarUpload}
                    disabled={uploadingPhoto}
                  />
                </label>
              </div>
              <div className="text-xs text-[var(--vibe-text-muted)]">
                <p className="font-semibold text-[var(--vibe-text)]">Profile photo</p>
                <p>{uploadingPhoto ? 'Uploading...' : 'Optional — tap camera to upload'}</p>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1.5">Username</label>
              <div className="relative">
                <AtSign className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--vibe-text-muted)]" />
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => void handleCheckUsername(e.target.value)}
                  placeholder="yourname"
                  maxLength={24}
                  className="w-full h-12 pl-10 pr-24 rounded-xl border border-[var(--vibe-border)] bg-[var(--vibe-app-bg)] text-sm focus:outline-none focus:ring-2 focus:ring-[var(--vibe-accent)]"
                />
                <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-medium">
                  {usernameStatus === 'checking' && (
                    <span className="text-[var(--vibe-text-muted)]">Checking...</span>
                  )}
                  {usernameStatus === 'available' && (
                    <span className="text-emerald-600 dark:text-emerald-400">Available</span>
                  )}
                  {usernameStatus === 'taken' && <span className="text-rose-500">Taken</span>}
                </span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1.5">Display name</label>
              <div className="relative">
                <UserIcon className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--vibe-text-muted)]" />
                <input
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="How friends see you"
                  maxLength={50}
                  className="w-full h-12 pl-10 pr-4 rounded-xl border border-[var(--vibe-border)] bg-[var(--vibe-app-bg)] text-sm focus:outline-none focus:ring-2 focus:ring-[var(--vibe-accent)]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1.5">Bio / status line</label>
              <input
                type="text"
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Quietly building good days"
                maxLength={180}
                className="w-full h-12 px-4 rounded-xl border border-[var(--vibe-border)] bg-[var(--vibe-app-bg)] text-sm focus:outline-none focus:ring-2 focus:ring-[var(--vibe-accent)]"
              />
            </div>

            {errorMsg && <p className="text-xs text-rose-500 font-medium">{errorMsg}</p>}

            <button
              type="submit"
              disabled={isBusy || usernameStatus === 'taken' || username.length < 3}
              className="w-full h-12 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition hover:opacity-90 disabled:opacity-50 cursor-pointer"
              style={{ backgroundColor: 'var(--vibe-accent)', color: 'var(--vibe-accent-text)' }}
            >
              {busyAction === 'profile' ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Setting up VIBE...</span>
                </>
              ) : (
                <>
                  <span>Enter VIBE</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // Case 3: Unauthenticated Onboarding & Sign In / Sign Up screen
  return (
    <div className="min-h-screen grid lg:grid-cols-12 bg-[var(--vibe-app-bg)] text-[var(--vibe-text)]">
      {/* Left editorial showcase (desktop) */}
      <div
        className={`hidden lg:flex lg:col-span-7 relative overflow-hidden p-12 flex-col justify-between transition-colors ${
          isDark ? 'bg-[#060913] text-white' : 'bg-slate-900 text-white'
        }`}
      >
        <img
          src="/src/assets/images/vibe_onboarding_hero_1797181412673.jpg"
          alt="Minimalist calm ceramic vessels in morning light"
          referrerPolicy="no-referrer"
          className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-300 ${
            isDark ? 'opacity-30' : 'opacity-55'
          }`}
        />
        <div
          className="absolute inset-0"
          style={{
            background: isDark
              ? 'linear-gradient(160deg, rgba(6,9,19,0.72) 0%, rgba(11,15,25,0.86) 55%, rgba(6,9,19,0.96) 100%)'
              : 'linear-gradient(180deg, rgba(15,23,42,0.35) 0%, rgba(15,23,42,0.5) 45%, rgba(15,23,42,0.92) 100%)',
          }}
        />
        <ThemeDecorations themeId={activeThemeId} mode="dark" variant="auth" />

        <div className="relative z-10 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <VibeMark size={40} />
            <span className="text-xl font-extrabold tracking-tight font-display">VIBE</span>
          </div>
        </div>

        <div className="relative z-10 max-w-xl">
          <h1 className="text-5xl font-extrabold tracking-tight leading-[1.08] font-display text-balance">
            Messaging made for the people who matter most.
          </h1>
          <p className="mt-5 text-base text-slate-200 leading-relaxed max-w-lg">
            Real-time conversations, bespoke chat themes, romantic Love Mode, shared memories, and
            crystal-clear voice and video calls — built to feel calm, fast, and personal.
          </p>

          <div className="mt-10 grid grid-cols-3 gap-6 pt-8 border-t border-white/15">
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Sparkles className="w-4 h-4 text-sky-300" />
                <span>10 Live Themes</span>
              </div>
              <p className="mt-1.5 text-xs text-slate-300 leading-relaxed">
                Global or per-chat palettes, homescreen art & wallpapers.
              </p>
            </div>
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Heart className="w-4 h-4 text-rose-300" />
                <span>Love Mode</span>
              </div>
              <p className="mt-1.5 text-xs text-slate-300 leading-relaxed">
                Countdowns, shared memories & animated hearts.
              </p>
            </div>
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold">
                <ShieldCheck className="w-4 h-4 text-emerald-300" />
                <span>Private by Design</span>
              </div>
              <p className="mt-1.5 text-xs text-slate-300 leading-relaxed">
                Disappearing messages, read controls & strict rules.
              </p>
            </div>
          </div>
        </div>

        <div className="relative z-10 text-xs text-slate-400">
          VIBE Personal Messaging · Real-time Firebase Sync · Installable PWA
        </div>
      </div>

      {/* Right auth card (Full dark/light mode with ambient theme accent & quick toggle) */}
      <div className="relative lg:col-span-5 flex flex-col justify-between px-6 py-8 sm:px-12 pt-safe pb-safe bg-[var(--vibe-surface)] overflow-hidden">
        <ThemeDecorations themeId={activeThemeId} mode={resolvedColorMode} variant="header" />

        {/* Top Bar: Mobile Brand + Theme Mode Toggle */}
        <div className="relative z-10 flex items-center justify-between gap-2 mb-6">
          <div className="flex items-center gap-2.5 lg:invisible">
            <VibeMark size={34} />
            <span className="text-lg font-extrabold tracking-tight font-display">VIBE</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void toggleColorMode()}
              className="h-10 px-3 rounded-xl border border-[var(--vibe-border)] bg-[var(--vibe-app-bg)]/90 hover:bg-[var(--vibe-surface-elevated)] text-xs font-semibold flex items-center gap-2 transition cursor-pointer whitespace-nowrap"
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {isDark ? (
                <>
                  <Sun className="w-4 h-4 text-amber-300" />
                  <span>Light</span>
                </>
              ) : (
                <>
                  <Moon className="w-4 h-4" />
                  <span>Dark</span>
                </>
              )}
            </button>
          </div>
        </div>

        <div className="relative z-10 w-full max-w-sm mx-auto my-auto">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl border border-[var(--vibe-border)] bg-[var(--vibe-app-bg)] mb-5 shadow-sm lg:hidden">
            <VibeMark size={34} />
          </div>

          <h2 className="text-3xl font-bold tracking-tight font-display">
            {authMode === 'signup'
              ? 'Create your account'
              : authMode === 'reset'
                ? 'Reset password'
                : 'Welcome to VIBE'}
          </h2>
          <p className="mt-2 text-sm text-[var(--vibe-text-muted)] leading-relaxed">
            {authMode === 'signup'
              ? 'Sign up with email or Google to sync chats, custom themes, and shared memories.'
              : authMode === 'reset'
                ? 'Enter your email address and we will send you a password reset link.'
                : 'Sign in with Google or email & password to pick up right where you left off.'}
          </p>

          {/* Primary Google Sign-In button */}
          {authMode !== 'reset' && (
            <>
              <button
                type="button"
                onClick={() => void handleGoogleSignIn()}
                disabled={isBusy}
                className="mt-6 w-full h-12 rounded-2xl font-semibold text-sm flex items-center justify-center gap-3 shadow-md transition hover:opacity-95 active:scale-[0.99] cursor-pointer disabled:opacity-50"
                style={{ backgroundColor: 'var(--vibe-accent)', color: 'var(--vibe-accent-text)' }}
              >
                {busyAction === 'google' ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Connecting to Google...</span>
                  </>
                ) : (
                  <>
                    <span className="w-7 h-7 rounded-lg bg-white flex items-center justify-center shrink-0">
                      <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                        <path
                          fill="#4285F4"
                          d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                        />
                        <path
                          fill="#34A853"
                          d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                        />
                        <path
                          fill="#EA4335"
                          d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                        />
                      </svg>
                    </span>
                    <span>Continue with Google</span>
                  </>
                )}
              </button>

              <div className="my-5 flex items-center gap-3">
                <div className="h-px flex-1 bg-[var(--vibe-border)]" />
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--vibe-text-muted)]">
                  or with email
                </span>
                <div className="h-px flex-1 bg-[var(--vibe-border)]" />
              </div>
            </>
          )}

          {/* Mode Toggle Tabs */}
          {authMode !== 'reset' && (
            <div className="grid grid-cols-2 p-1 rounded-xl bg-[var(--vibe-app-bg)] border border-[var(--vibe-border)] mb-4">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => {
                  setAuthMode('signin');
                  setErrorMsg(null);
                  setInfoMsg(null);
                  setApkCertDiagnostic(null);
                }}
                className={`h-9 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  authMode === 'signin'
                    ? 'bg-[var(--vibe-surface)] text-[var(--vibe-text)] shadow-sm'
                    : 'text-[var(--vibe-text-muted)]'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => {
                  setAuthMode('signup');
                  setErrorMsg(null);
                  setInfoMsg(null);
                  setApkCertDiagnostic(null);
                }}
                className={`h-9 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  authMode === 'signup'
                    ? 'bg-[var(--vibe-surface)] text-[var(--vibe-text)] shadow-sm'
                    : 'text-[var(--vibe-text-muted)]'
                }`}
              >
                Create Account
              </button>
            </div>
          )}

          {/* Email & Password Form */}
          <form
            onSubmit={handleEmailAuth}
            noValidate
            className={`space-y-3.5 ${authMode === 'reset' ? 'mt-6' : ''}`}
          >
            {authMode === 'signup' && (
              <div>
                <label htmlFor="vibe-auth-name" className="block text-xs font-semibold mb-1">
                  Full Name
                </label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--vibe-text-muted)]" />
                  <input
                    id="vibe-auth-name"
                    type="text"
                    required
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => {
                      setFullName(e.target.value);
                      if (errorMsg) setErrorMsg(null);
                    }}
                    placeholder="Your name"
                    maxLength={50}
                    className="w-full h-11 pl-10 pr-3.5 rounded-xl border border-[var(--vibe-border)] bg-[var(--vibe-input-bg)] text-[var(--vibe-input-text)] text-sm focus:outline-none focus:ring-2 focus:ring-[var(--vibe-accent)]"
                  />
                </div>
              </div>
            )}

            <div>
              <label htmlFor="vibe-auth-email" className="block text-xs font-semibold mb-1">
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--vibe-text-muted)]" />
                <input
                  id="vibe-auth-email"
                  type="email"
                  required
                  autoComplete="email"
                  inputMode="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  placeholder="you@example.com"
                  className="w-full h-11 pl-10 pr-3.5 rounded-xl border border-[var(--vibe-border)] bg-[var(--vibe-input-bg)] text-[var(--vibe-input-text)] text-sm focus:outline-none focus:ring-2 focus:ring-[var(--vibe-accent)]"
                />
              </div>
            </div>

            {authMode !== 'reset' && (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="vibe-auth-password" className="text-xs font-semibold">
                    Password
                  </label>
                  {authMode === 'signin' && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        setAuthMode('reset');
                        setErrorMsg(null);
                        setInfoMsg(null);
                      }}
                      className="text-[11px] font-semibold hover:underline cursor-pointer"
                      style={{ color: 'var(--vibe-accent)' }}
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--vibe-text-muted)]" />
                  <input
                    id="vibe-auth-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    autoComplete={authMode === 'signup' ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (errorMsg) setErrorMsg(null);
                    }}
                    placeholder={authMode === 'signup' ? 'At least 6 characters (8+ recommended)' : 'Enter your password'}
                    className="w-full h-11 pl-10 pr-11 rounded-xl border border-[var(--vibe-border)] bg-[var(--vibe-input-bg)] text-[var(--vibe-input-text)] text-sm focus:outline-none focus:ring-2 focus:ring-[var(--vibe-accent)]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-[var(--vibe-text-muted)] hover:text-[var(--vibe-text)] cursor-pointer"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>

                {/* Live password strength & requirements during Create Account */}
                {authMode === 'signup' && password.length > 0 && (
                  <div className="mt-2 space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-[var(--vibe-text-muted)]">Password strength</span>
                      <span
                        className={`font-semibold ${
                          passwordCheck.score === 3
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : passwordCheck.score === 2
                              ? 'text-sky-600 dark:text-sky-400'
                              : passwordCheck.score === 1
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-rose-500'
                        }`}
                      >
                        {passwordCheck.label}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {[1, 2, 3].map((lvl) => (
                        <div
                          key={lvl}
                          className={`h-1 rounded-full transition-colors ${
                            passwordCheck.score >= lvl
                              ? passwordCheck.score === 3
                                ? 'bg-emerald-500'
                                : passwordCheck.score === 2
                                  ? 'bg-sky-500'
                                  : 'bg-amber-500'
                              : 'bg-[var(--vibe-border)]'
                          }`}
                        />
                      ))}
                    </div>
                    <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-[var(--vibe-text-muted)]">
                      <span
                        className={`inline-flex items-center gap-1 ${
                          passwordCheck.minLength ? 'text-emerald-600 dark:text-emerald-400' : ''
                        }`}
                      >
                        <Check className="w-3 h-3" /> 6+ chars
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 ${
                          passwordCheck.recommendedLength
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : ''
                        }`}
                      >
                        <Check className="w-3 h-3" /> 8+ ideal
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 ${
                          passwordCheck.hasLetter && passwordCheck.hasNumber
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : ''
                        }`}
                      >
                        <Check className="w-3 h-3" /> Letters &amp; numbers
                      </span>
                    </div>
                  </div>
                )}
              </div>
            )}

            {authMode === 'signup' && (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="vibe-auth-confirm" className="text-xs font-semibold">
                    Confirm Password
                  </label>
                  {confirmPassword.length > 0 && (
                    <span
                      className={`text-[11px] font-semibold ${
                        passwordsMatch
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-500'
                      }`}
                    >
                      {passwordsMatch ? 'Matches' : 'Does not match'}
                    </span>
                  )}
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--vibe-text-muted)]" />
                  <input
                    id="vibe-auth-confirm"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => {
                      setConfirmPassword(e.target.value);
                      if (errorMsg) setErrorMsg(null);
                    }}
                    placeholder="Re-enter your password"
                    className="w-full h-11 pl-10 pr-3.5 rounded-xl border border-[var(--vibe-border)] bg-[var(--vibe-input-bg)] text-[var(--vibe-input-text)] text-sm focus:outline-none focus:ring-2 focus:ring-[var(--vibe-accent)]"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={isBusy || (authMode === 'reset' && resetCooldown > 0)}
              className="w-full h-11 rounded-xl text-sm font-semibold border border-[var(--vibe-border)] bg-[var(--vibe-app-bg)] hover:bg-[var(--vibe-surface-elevated)] transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {busyAction === 'email' || busyAction === 'reset' ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>
                    {authMode === 'signup'
                      ? 'Creating account...'
                      : authMode === 'reset'
                        ? 'Sending reset link...'
                        : 'Signing in...'}
                  </span>
                </>
              ) : (
                <>
                  <span>
                    {authMode === 'signup'
                      ? 'Create Account with Email'
                      : authMode === 'reset'
                        ? resetCooldown > 0
                          ? `Resend available in ${resetCooldown}s`
                          : 'Send Password Reset Link'
                        : 'Sign In with Email'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>

            {authMode === 'reset' && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => {
                  setAuthMode('signin');
                  setErrorMsg(null);
                  setInfoMsg(null);
                }}
                className="w-full py-2 text-xs font-semibold text-[var(--vibe-text-muted)] hover:text-[var(--vibe-text)] cursor-pointer"
              >
                Back to Sign In
              </button>
            )}
          </form>

          {errorMsg && (
            <div
              role="alert"
              className="mt-4 rounded-xl p-3.5 text-xs bg-rose-500/10 text-rose-600 dark:text-rose-400 space-y-2.5 leading-relaxed"
            >
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
              {apkCertDiagnostic && (apkCertDiagnostic.sha1 || apkCertDiagnostic.sha256) && (
                <div className="rounded-lg bg-black/5 dark:bg-white/5 border border-rose-500/20 p-2.5 space-y-1.5 text-[11px] text-[var(--vibe-text)]">
                  <div className="flex items-center justify-between gap-2 font-semibold">
                    <span>Installed APK Certificate ({apkCertDiagnostic.packageName})</span>
                    <span className="uppercase text-[10px] opacity-80">
                      {apkCertDiagnostic.buildType}
                    </span>
                  </div>
                  {apkCertDiagnostic.sha1 && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono break-all text-[10px]">
                        SHA-1: {apkCertDiagnostic.sha1}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(apkCertDiagnostic.sha1);
                          notify('SHA-1 copied', 'success');
                        }}
                        className="shrink-0 px-2 py-1 rounded-md border border-[var(--vibe-border)] bg-[var(--vibe-surface)] text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Copy className="w-3 h-3" /> Copy
                      </button>
                    </div>
                  )}
                  {apkCertDiagnostic.sha256 && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono break-all text-[10px]">
                        SHA-256: {apkCertDiagnostic.sha256}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(apkCertDiagnostic.sha256);
                          notify('SHA-256 copied', 'success');
                        }}
                        className="shrink-0 px-2 py-1 rounded-md border border-[var(--vibe-border)] bg-[var(--vibe-surface)] text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Copy className="w-3 h-3" /> Copy
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
          {infoMsg && (
            <div className="mt-4 rounded-xl p-3.5 text-xs bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 flex items-start gap-2 leading-relaxed">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{infoMsg}</span>
            </div>
          )}
        </div>

        <div className="relative z-10 mt-8 text-center lg:hidden text-[11px] text-[var(--vibe-text-muted)]">
          VIBE Personal Messaging · Dark &amp; Light Themes · Real-Time Sync
        </div>
      </div>
    </div>
  );
};
