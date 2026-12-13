import React, { useEffect, useState } from 'react';
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  getRedirectResult,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
} from 'firebase/auth';
import {
  ArrowRight,
  AtSign,
  Camera,
  CheckCircle2,
  ExternalLink,
  Heart,
  Lock,
  Mail,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Sun,
  User as UserIcon,
} from 'lucide-react';
import { auth, googleProvider } from '../../lib/firebase';
import { compressImage, uploadMediaToStorage, useResolvedMediaUrl } from '../../lib/media';
import {
  buildApkAuthCallbackUrl,
  completeNativeGoogleSignIn,
  consumePendingNativeAuthHash,
  isNativeAndroidApp,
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

type AuthMode = 'login' | 'register' | 'reset';

export const ApkGoogleAuthBridge: React.FC<{ state: string }> = ({ state }) => {
  const { colorMode, activeThemeId } = useVibe();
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
      <ThemeDecorations themeId={activeThemeId} mode={colorMode} variant="auth" />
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
    toggleColorMode,
    activeThemeId,
    logout,
    notify,
  } = useVibe();

  const isDark = colorMode === 'dark';

  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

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

    const processPendingAuth = async () => {
      const hash = consumePendingNativeAuthHash();
      if (!hash) return;
      setErrorMsg(null);
      setInfoMsg('Completing Google sign-in...');
      setBusy(true);
      try {
        const signedIn = await completeNativeGoogleSignIn(hash);
        if (active && signedIn) {
          setInfoMsg(null);
          notify('Signed in with Google', 'success');
        }
      } catch (err) {
        if (!active) return;
        setInfoMsg(null);
        setErrorMsg(
          err instanceof Error && err.message ? err.message : 'Google sign-in failed. Please try again.'
        );
      } finally {
        if (active) setBusy(false);
      }
    };

    void processPendingAuth();
    const onNativeAuth = () => {
      void processPendingAuth();
    };
    window.addEventListener('vibe-native-auth', onNativeAuth);
    return () => {
      active = false;
      window.removeEventListener('vibe-native-auth', onNativeAuth);
    };
  }, [notify]);

  const handleGoogleSignIn = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    if (isNativeAndroidApp()) {
      startNativeGoogleSignIn();
      setInfoMsg(
        'Continue in your browser to choose your Google account — you will return to VIBE automatically.'
      );
      return;
    }
    setBusy(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in failed.';
      setErrorMsg(
        msg.includes('popup-closed-by-user')
          ? 'Sign-in window was closed. Try again whenever you are ready.'
          : msg
      );
    } finally {
      setBusy(false);
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setErrorMsg('Please enter your email address.');
      return;
    }

    setBusy(true);
    try {
      if (mode === 'reset') {
        await sendPasswordResetEmail(auth, trimmedEmail);
        setInfoMsg('Password reset link sent. Check your inbox and spam folder.');
      } else if (mode === 'register') {
        if (password.length < 6) {
          setErrorMsg('Password must be at least 6 characters.');
          setBusy(false);
          return;
        }
        const cred = await createUserWithEmailAndPassword(auth, trimmedEmail, password);
        await sendEmailVerification(cred.user);
        setInfoMsg('Account created! Please verify your email address to continue.');
      } else {
        await signInWithEmailAndPassword(auth, trimmedEmail, password);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Authentication failed.';
      if (msg.includes('operation-not-allowed')) {
        setErrorMsg(
          'Email/Password sign-in is not yet enabled in Firebase Console. Use "Continue with Google" right away, or enable Email/Password under Firebase Console → Authentication → Sign-in method.'
        );
      } else if (msg.includes('invalid-credential') || msg.includes('wrong-password')) {
        setErrorMsg('Incorrect email or password. Please check your credentials.');
      } else if (msg.includes('email-already-in-use')) {
        setErrorMsg('An account with this email already exists. Switch to Sign In.');
      } else {
        setErrorMsg(msg);
      }
    } finally {
      setBusy(false);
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
    if (!firebaseUser) return;
    setErrorMsg(null);
    const clean = sanitizeUsername(username);
    if (clean.length < 3) {
      setErrorMsg('Choose a unique username (at least 3 letters, numbers, or underscores).');
      return;
    }
    setBusy(true);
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
      setBusy(false);
    }
  };

  // Case 1: Signed in via Email/Password, awaiting email verification
  if (firebaseUser && !firebaseUser.emailVerified) {
    return (
      <div className="relative min-h-screen flex items-center justify-center p-6 pt-safe pb-safe bg-[var(--vibe-app-bg)] text-[var(--vibe-text)] overflow-hidden">
        <ThemeDecorations themeId={activeThemeId} mode={colorMode} variant="auth" />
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
            <strong className="text-[var(--vibe-text)]">{firebaseUser.email}</strong>. Click it to
            secure your private conversations, then tap below.
          </p>

          {infoMsg && (
            <p className="mt-4 text-xs text-emerald-600 dark:text-emerald-400 font-medium">
              {infoMsg}
            </p>
          )}
          {errorMsg && <p className="mt-4 text-xs text-rose-500 font-medium">{errorMsg}</p>}

          <div className="mt-6 space-y-3">
            <button
              onClick={async () => {
                setBusy(true);
                await reload(firebaseUser);
                if (auth.currentUser?.emailVerified) {
                  window.location.reload();
                } else {
                  setErrorMsg('Email is not verified yet. Check your inbox and try again.');
                }
                setBusy(false);
              }}
              disabled={busy}
              className="w-full h-12 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
              style={{ backgroundColor: 'var(--vibe-accent)', color: 'var(--vibe-accent-text)' }}
            >
              <RefreshCw className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} />
              I have verified — Continue
            </button>
            <button
              onClick={async () => {
                try {
                  await sendEmailVerification(firebaseUser);
                  setInfoMsg('Verification email resent.');
                } catch {
                  setErrorMsg('Please wait a moment before resending.');
                }
              }}
              className="w-full h-11 rounded-xl text-sm font-medium border border-[var(--vibe-border)] hover:bg-[var(--vibe-surface-elevated)] transition cursor-pointer"
            >
              Resend verification email
            </button>
            <button
              onClick={logout}
              className="w-full py-2 text-xs text-[var(--vibe-text-muted)] hover:text-[var(--vibe-text)] cursor-pointer"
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
        <ThemeDecorations themeId={activeThemeId} mode={colorMode} variant="auth" />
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
              disabled={busy || usernameStatus === 'taken' || username.length < 3}
              className="w-full h-12 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition hover:opacity-90 disabled:opacity-50 cursor-pointer"
              style={{ backgroundColor: 'var(--vibe-accent)', color: 'var(--vibe-accent-text)' }}
            >
              <span>{busy ? 'Setting up VIBE...' : 'Enter VIBE'}</span>
              <ArrowRight className="w-4 h-4" />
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
        <ThemeDecorations themeId={activeThemeId} mode={colorMode} variant="header" />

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

          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight font-display">
            {mode === 'login'
              ? 'Welcome back'
              : mode === 'register'
                ? 'Create your account'
                : 'Reset password'}
          </h2>
          <p className="mt-2 text-sm text-[var(--vibe-text-muted)]">
            {mode === 'login'
              ? 'Sign in to sync your chats, themes, and memories.'
              : mode === 'register'
                ? 'Join VIBE in seconds and invite your favorite people.'
                : 'Enter your email and we will send a recovery link.'}
          </p>

          {/* Primary Google Sign-In button */}
          <button
            type="button"
            onClick={handleGoogleSignIn}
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
            <span>Continue with Google</span>
          </button>

          <div className="my-6 flex items-center gap-3 text-xs text-[var(--vibe-text-muted)]">
            <div className="h-px flex-1 bg-[var(--vibe-border)]" />
            <span>or use email</span>
            <div className="h-px flex-1 bg-[var(--vibe-border)]" />
          </div>

          <form onSubmit={handleEmailAuth} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold mb-1.5">Email</label>
              <div className="relative">
                <Mail className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--vibe-text-muted)]" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full h-12 pl-10 pr-4 rounded-xl border border-[var(--vibe-border)] bg-[var(--vibe-app-bg)] text-sm focus:outline-none focus:ring-2 focus:ring-[var(--vibe-accent)]"
                />
              </div>
            </div>

            {mode !== 'reset' && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold">Password</label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => {
                        setMode('reset');
                        setErrorMsg(null);
                        setInfoMsg(null);
                      }}
                      className="text-xs font-medium hover:underline cursor-pointer"
                      style={{ color: 'var(--vibe-accent)' }}
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--vibe-text-muted)]" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    className="w-full h-12 pl-10 pr-4 rounded-xl border border-[var(--vibe-border)] bg-[var(--vibe-app-bg)] text-sm focus:outline-none focus:ring-2 focus:ring-[var(--vibe-accent)]"
                  />
                </div>
              </div>
            )}

            {errorMsg && (
              <div className="rounded-xl p-3 text-xs bg-rose-500/10 text-rose-600 dark:text-rose-400 leading-relaxed">
                {errorMsg}
              </div>
            )}
            {infoMsg && (
              <div className="rounded-xl p-3 text-xs bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 flex items-start gap-2 leading-relaxed">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{infoMsg}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full h-12 rounded-xl text-sm font-semibold transition hover:opacity-90 disabled:opacity-50 cursor-pointer"
              style={{ backgroundColor: 'var(--vibe-accent)', color: 'var(--vibe-accent-text)' }}
            >
              {busy
                ? 'Please wait...'
                : mode === 'login'
                  ? 'Sign In'
                  : mode === 'register'
                    ? 'Create Account'
                    : 'Send Reset Link'}
            </button>
          </form>

          <div className="mt-6 text-center text-xs text-[var(--vibe-text-muted)]">
            {mode === 'login' ? (
              <>
                New to VIBE?{' '}
                <button
                  onClick={() => {
                    setMode('register');
                    setErrorMsg(null);
                    setInfoMsg(null);
                  }}
                  className="font-semibold hover:underline cursor-pointer"
                  style={{ color: 'var(--vibe-accent)' }}
                >
                  Create an account
                </button>
              </>
            ) : (
              <>
                Already have an account?{' '}
                <button
                  onClick={() => {
                    setMode('login');
                    setErrorMsg(null);
                    setInfoMsg(null);
                  }}
                  className="font-semibold hover:underline cursor-pointer"
                  style={{ color: 'var(--vibe-accent)' }}
                >
                  Sign in
                </button>
              </>
            )}
          </div>
        </div>

        <div className="relative z-10 mt-8 text-center lg:hidden text-[11px] text-[var(--vibe-text-muted)]">
          VIBE Personal Messaging · Dark &amp; Light Themes · Real-Time Sync
        </div>
      </div>
    </div>
  );
};
