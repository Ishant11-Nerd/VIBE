import React, { useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  updateProfile,
} from 'firebase/auth';
import {
  AlertCircle,
  ArrowRight,
  AtSign,
  Camera,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Heart,
  Link2,
  Loader2,
  Lock,
  Mail,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Sun,
  User as UserIcon,
  X,
} from 'lucide-react';
import {
  evaluatePasswordRequirements,
  mapAuthError,
  validateEmail,
  validatePasswordForSignup,
} from '../../lib/authHelpers';
import { auth } from '../../lib/firebase';
import { uploadMediaToStorage, useResolvedMediaUrl } from '../../lib/media';
import {
  completeUserOnboarding,
  extractUsernameFromInput,
  isUsernameAvailable,
  sanitizeUsername,
} from '../../lib/vibeService';
import { useVibe } from '../../context/VibeContext';
import { AvatarCropModal } from '../common/AvatarCropModal';
import { VibeMark } from '../common/VibeLogo';
import { ThemeDecorations } from '../themes/ThemeDecorations';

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
    inviteUsername,
    setInviteUsername,
    clearInviteUsername,
  } = useVibe();

  const isDark = resolvedColorMode === 'dark';

  const [authMode, setAuthMode] = useState<'signin' | 'signup' | 'reset'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [busyAction, setBusyAction] = useState<
    'email' | 'reset' | 'verify' | 'resend' | 'profile' | null
  >(null);
  const isBusy = busyAction !== null;
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [resetCooldown, setResetCooldown] = useState(0);
  const [verifyCooldown, setVerifyCooldown] = useState(0);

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

  // Profile setup & invite attribution state
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState(firebaseUser?.displayName || '');
  const [bio, setBio] = useState('');
  const [photoURL, setPhotoURL] = useState(firebaseUser?.photoURL || '');
  const [inviteInput, setInviteInput] = useState<string>(inviteUsername || '');
  const [referralSource, setReferralSource] = useState<'invite_link' | 'manual_code'>(
    inviteUsername ? 'invite_link' : 'manual_code'
  );
  const [usernameStatus, setUsernameStatus] = useState<'idle' | 'checking' | 'available' | 'taken'>(
    'idle'
  );
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [cropFile, setCropFile] = useState<File | null>(null);
  const resolvedAvatarPreview = useResolvedMediaUrl(photoURL);

  useEffect(() => {
    if (inviteUsername) {
      setInviteInput((prev) => (prev ? prev : inviteUsername));
    }
  }, [inviteUsername]);

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isBusy) return;
    setErrorMsg(null);
    setInfoMsg(null);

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

  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !firebaseUser) return;
    setCropFile(file);
  };

  const handleConfirmOnboardingAvatar = async (croppedBlob: Blob) => {
    if (!firebaseUser) return;
    setUploadingPhoto(true);
    try {
      const url = await uploadMediaToStorage(
        croppedBlob,
        `avatars/${firebaseUser.uid}/profile_${Date.now()}.jpg`,
        'image/jpeg'
      );
      setPhotoURL(url);
      setCropFile(null);
      notify('Profile photo uploaded', 'success');
    } catch (err) {
      setErrorMsg(
        err instanceof Error && err.message
          ? err.message
          : 'Photo upload failed. You can continue and add a photo anytime in Settings.'
      );
      throw err;
    } finally {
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
    const resolvedInvite = extractUsernameFromInput(inviteInput);
    const validReferrer =
      resolvedInvite && resolvedInvite.length >= 3 && resolvedInvite !== clean
        ? resolvedInvite
        : null;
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
        invitedByUsername: validReferrer,
        referralSource:
          validReferrer && inviteUsername && validReferrer === inviteUsername
            ? referralSource
            : 'manual_code',
      });
      if (validReferrer) {
        clearInviteUsername();
      }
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
      <div className="relative h-app-screen overflow-y-auto touch-scroll flex items-center justify-center p-6 pt-safe pb-safe bg-[var(--vibe-app-bg)] text-[var(--vibe-text)]">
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

          {inviteUsername && (
            <div className="mt-4 rounded-xl px-3.5 py-2.5 text-xs bg-[var(--vibe-accent-soft)] border border-[var(--vibe-accent)]/30 flex items-center gap-2 font-medium">
              <Link2 className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--vibe-accent)' }} />
              <span>
                Invite from <strong>@{inviteUsername}</strong> saved for onboarding.
              </span>
            </div>
          )}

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
      <div className="relative h-app-screen overflow-y-auto touch-scroll flex items-center justify-center p-5 pt-safe pb-safe bg-[var(--vibe-app-bg)] text-[var(--vibe-text)]">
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
              <div className="text-xs text-[var(--vibe-text-muted)] space-y-1">
                <p className="font-semibold text-[var(--vibe-text)]">Profile photo</p>
                <p>{uploadingPhoto ? 'Uploading...' : 'Optional — tap camera to crop & upload'}</p>
                {photoURL && (
                  <button
                    type="button"
                    onClick={() => setPhotoURL('')}
                    className="text-rose-500 font-semibold hover:underline cursor-pointer"
                  >
                    Remove photo
                  </button>
                )}
              </div>
            </div>

            {cropFile && (
              <AvatarCropModal
                file={cropFile}
                onCancel={() => setCropFile(null)}
                onConfirm={handleConfirmOnboardingAvatar}
              />
            )}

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

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-semibold">
                  Invite code or link <span className="text-[var(--vibe-text-muted)] font-normal">(optional)</span>
                </label>
                {inviteInput && (
                  <button
                    type="button"
                    onClick={() => {
                      setInviteInput('');
                      clearInviteUsername();
                    }}
                    className="text-[11px] font-medium text-[var(--vibe-text-muted)] hover:text-[var(--vibe-text)] cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
              <div className="relative">
                <Link2 className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--vibe-text-muted)]" />
                <input
                  type="text"
                  value={inviteInput}
                  onChange={(e) => {
                    setInviteInput(e.target.value);
                    setReferralSource('manual_code');
                  }}
                  onBlur={() => {
                    const extracted = extractUsernameFromInput(inviteInput);
                    if (extracted) {
                      setInviteInput(extracted);
                      setInviteUsername(extracted);
                    }
                  }}
                  placeholder="@friend_username or invite link"
                  maxLength={180}
                  className="w-full h-11 pl-10 pr-4 rounded-xl border border-[var(--vibe-border)] bg-[var(--vibe-app-bg)] text-sm focus:outline-none focus:ring-2 focus:ring-[var(--vibe-accent)]"
                />
              </div>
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
    <div className="h-app-screen overflow-y-auto touch-scroll grid lg:grid-cols-12 bg-[var(--vibe-app-bg)] text-[var(--vibe-text)]">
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
              ? 'Create your account with email and password to sync chats, custom themes, and shared memories.'
              : authMode === 'reset'
                ? 'Enter your email address and we will send you a password reset link.'
                : 'Sign in with your email and password to pick up right where you left off.'}
          </p>

          {inviteUsername && authMode !== 'reset' && (
            <div className="mt-4 rounded-2xl px-3.5 py-2.5 border border-[var(--vibe-accent)]/40 bg-[var(--vibe-accent-soft)] flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <Link2 className="w-4 h-4 shrink-0" style={{ color: 'var(--vibe-accent)' }} />
                <span className="truncate font-medium">
                  Invited by <strong>@{inviteUsername}</strong>
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {authMode === 'signin' && (
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('signup');
                      setErrorMsg(null);
                      setInfoMsg(null);
                    }}
                    className="font-bold hover:underline cursor-pointer"
                    style={{ color: 'var(--vibe-accent)' }}
                  >
                    Join
                  </button>
                )}
                <button
                  type="button"
                  onClick={clearInviteUsername}
                  className="w-6 h-6 rounded-lg hover:bg-black/10 dark:hover:bg-white/10 flex items-center justify-center text-[var(--vibe-text-muted)] cursor-pointer"
                  aria-label="Dismiss invite"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Mode Toggle Tabs */}
          {authMode !== 'reset' && (
            <div className="mt-6 grid grid-cols-2 p-1 rounded-xl bg-[var(--vibe-app-bg)] border border-[var(--vibe-border)] mb-4">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => {
                  setAuthMode('signin');
                  setErrorMsg(null);
                  setInfoMsg(null);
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
              className="w-full h-12 rounded-2xl text-sm font-semibold shadow-md transition hover:opacity-95 active:scale-[0.99] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              style={{ backgroundColor: 'var(--vibe-accent)', color: 'var(--vibe-accent-text)' }}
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
                      ? 'Create Account'
                      : authMode === 'reset'
                        ? resetCooldown > 0
                          ? `Resend available in ${resetCooldown}s`
                          : 'Send Password Reset Link'
                        : 'Sign In'}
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
              className="mt-4 rounded-xl p-3.5 text-xs bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-start gap-2 leading-relaxed"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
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
