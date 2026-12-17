import React, { useEffect, useState } from 'react';
import { updateProfile } from 'firebase/auth';
import {
  AlertCircle,
  Ban,
  Bell,
  Camera,
  Check,
  CheckCircle2,
  ChevronRight,
  HardDrive,
  Info,
  LogOut,
  Mic,
  Monitor,
  Moon,
  Palette,
  RefreshCw,
  Settings,
  Shield,
  Sparkles,
  Sun,
  Trash2,
  User as UserIcon,
  Volume2,
} from 'lucide-react';
import { useVibe } from '../../context/VibeContext';
import { AppUpdaterState } from '../../hooks/useAppUpdater';
import { isTauriDesktopApp } from '../../lib/appVersion';
import { auth, firebaseProjectConfig } from '../../lib/firebase';
import {
  deleteAvatarMediaIfOwned,
  playNotificationChime,
  uploadMediaToStorage,
} from '../../lib/media';
import { isNativeAndroidApp, openAndroidAppSettings } from '../../lib/nativeAuth';
import {
  AppNotificationStatus,
  getNotificationStatus,
  openWindowsMicPrivacySettings,
  requestAppNotificationPermission,
  resetWindowsWebviewMicPermission,
  sendAppNotification,
} from '../../lib/notifications';
import { FONT_OPTIONS, FONT_SIZE_OPTIONS, VIBE_THEMES } from '../../lib/themes';
import { unblockUser, updatePrivateSettings, updateUserProfileFields } from '../../lib/vibeService';
import { MicrophoneDiagnosticResult, runMicrophoneDiagnosticTest } from '../../lib/webrtc';
import { ColorMode } from '../../types/vibe';
import { Avatar } from '../common/Avatar';
import { AvatarCropModal } from '../common/AvatarCropModal';
import { PWAInstallButton } from '../common/PWAInstallButton';
import { useVibeLogoId, VIBE_LOGOS, VibeLogoId, VibeMark } from '../common/VibeLogo';
import { ThemeStoreView } from '../themes/ThemeStoreView';
import { ApplicationUpdatesSection } from './ApplicationUpdatesSection';

interface SettingsViewProps {
  onSubViewChange?: (inSubView: boolean) => void;
  updater?: AppUpdaterState;
}

export const SettingsView: React.FC<SettingsViewProps> = ({ onSubViewChange, updater }) => {
  const {
    profile,
    settings,
    blockedIds,
    profilesCache,
    ensureProfilesLoaded,
    colorMode,
    setColorMode,
    logout,
    notify,
  } = useVibe();

  const [displayName, setDisplayName] = useState(profile?.displayName || '');
  const [bio, setBio] = useState(profile?.bio || '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [cropFile, setCropFile] = useState<File | null>(null);
  const [notifPerm, setNotifPerm] = useState<AppNotificationStatus>(() => getNotificationStatus());
  const [activeLogoId, setActiveLogoId] = useVibeLogoId();
  const [subView, setSubView] = useState<'root' | 'themes'>('root');
  const [confirmUnblockUid, setConfirmUnblockUid] = useState<string | null>(null);
  const [unblockingUid, setUnblockingUid] = useState(false);
  const [micTestRunning, setMicTestRunning] = useState(false);
  const [micTestResult, setMicTestResult] = useState<MicrophoneDiagnosticResult | null>(null);
  const [resettingMicPerm, setResettingMicPerm] = useState(false);

  useEffect(() => {
    onSubViewChange?.(subView !== 'root');
    return () => onSubViewChange?.(false);
  }, [subView, onSubViewChange]);

  useEffect(() => {
    const onSettingsBack = (e: Event) => {
      if (subView !== 'root') {
        e.preventDefault();
        setSubView('root');
      }
    };
    window.addEventListener('vibe-settings-back', onSettingsBack);
    return () => window.removeEventListener('vibe-settings-back', onSettingsBack);
  }, [subView]);

  useEffect(() => {
    const syncPerm = () => setNotifPerm(getNotificationStatus());
    window.addEventListener('vibe-notif-perm', syncPerm);
    window.addEventListener('focus', syncPerm);
    return () => {
      window.removeEventListener('vibe-notif-perm', syncPerm);
      window.removeEventListener('focus', syncPerm);
    };
  }, []);

  useEffect(() => {
    if (blockedIds.length > 0) {
      void ensureProfilesLoaded(blockedIds);
    }
  }, [blockedIds, ensureProfilesLoaded]);

  if (!profile) return null;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await updateUserProfileFields(profile.uid, {
        displayName: displayName.trim() || profile.username,
        bio: bio.trim(),
      });
      notify('Profile updated', 'success');
    } catch {
      notify('Could not update profile.', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAvatarSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/') && !/\.(jpe?g|png|webp|gif|heic|heif|avif|bmp)$/i.test(file.name)) {
      notify('Please choose an image file for your profile picture.', 'error');
      return;
    }
    setCropFile(file);
  };

  const handleConfirmCroppedAvatar = async (croppedBlob: Blob) => {
    const previousUrl = profile.photoURL;
    setUploadingAvatar(true);
    try {
      const url = await uploadMediaToStorage(
        croppedBlob,
        `avatars/${profile.uid}/avatar_${Date.now()}.jpg`,
        'image/jpeg'
      );
      await updateUserProfileFields(profile.uid, { photoURL: url });
      if (auth.currentUser) {
        await updateProfile(auth.currentUser, { photoURL: url.startsWith('https://') ? url : '' }).catch(() => {});
      }
      if (previousUrl && previousUrl !== url) {
        void deleteAvatarMediaIfOwned(previousUrl, profile.uid);
      }
      setCropFile(null);
      notify('Profile photo updated', 'success');
    } catch (err) {
      notify(
        err instanceof Error && err.message ? err.message : 'Photo upload failed. Please try another image.',
        'error'
      );
      throw err;
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleRemoveAvatar = async () => {
    if (!profile.photoURL || uploadingAvatar) return;
    const previousUrl = profile.photoURL;
    setUploadingAvatar(true);
    try {
      await updateUserProfileFields(profile.uid, { photoURL: '' });
      if (auth.currentUser) {
        await updateProfile(auth.currentUser, { photoURL: '' }).catch(() => {});
      }
      void deleteAvatarMediaIfOwned(previousUrl, profile.uid);
      notify('Profile photo removed', 'success');
    } catch {
      notify('Could not remove profile photo.', 'error');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const requestNotificationPermission = async () => {
    const perm = await requestAppNotificationPermission();
    setNotifPerm(perm);
    if (perm === 'granted') {
      await updatePrivateSettings(profile.uid, { notificationsEnabled: true });
      notify('Notifications enabled!', 'success');
      sendAppNotification({
        title: 'VIBE Notifications Active',
        body: 'You will get alerts for new messages and updates from friends.',
        kind: 'message',
      });
    } else if (perm === 'unsupported') {
      notify('Notifications are not supported on this device.', 'error');
    } else {
      notify('Notification permission was denied. Enable it in device settings.', 'error');
    }
  };

  const handleSelectLogo = (id: VibeLogoId, name: string) => {
    const { nativeUpdated } = setActiveLogoId(id);
    notify(
      nativeUpdated
        ? `App & homescreen icon switched to ${name}`
        : `App logo switched to ${name}`,
      'success'
    );
  };

  const handleClearCache = async () => {
    try {
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
      notify('Local offline cache cleared', 'success');
    } catch {
      notify('Could not clear cache.', 'error');
    }
  };

  const handleRunMicTest = async () => {
    if (micTestRunning) return;
    setMicTestRunning(true);
    try {
      const result = await runMicrophoneDiagnosticTest();
      setMicTestResult(result);
      notify(
        result.ok ? 'Microphone verified and ready for voice calls.' : result.summary,
        result.ok ? 'success' : 'error'
      );
    } finally {
      setMicTestRunning(false);
    }
  };

  const activeThemeName =
    VIBE_THEMES.find((t) => t.id === (settings?.activeThemeId || 'default'))?.name || 'Default';
  const activeFontLabel =
    FONT_OPTIONS.find((f) => f.id === (settings?.fontFamily || 'jakarta'))?.label || 'Plus Jakarta Sans';
  const activeSizeLabel =
    FONT_SIZE_OPTIONS.find((s) => s.id === (settings?.fontSize || 'md'))?.label || 'Default';

  if (subView === 'themes') {
    return <ThemeStoreView onBack={() => setSubView('root')} />;
  }

  return (
    <div className="h-full w-full overflow-y-auto overflow-x-hidden px-3.5 sm:px-8 py-5 sm:py-6 max-w-4xl mx-auto space-y-6 pb-24 lg:pb-8">
      <div>
        <h1 className="text-2xl font-bold font-display tracking-tight">Settings</h1>
        <p className="text-sm text-[var(--vibe-text-muted)] mt-1">
          Account, appearance &amp; themes, privacy, notifications, and storage preferences.
        </p>
      </div>

      {/* PWA Install Card */}
      <PWAInstallButton variant="card" />

      {/* Profile Customization */}
      <section className="rounded-3xl p-5 sm:p-6 bg-[var(--vibe-surface)] border border-[var(--vibe-border)] space-y-5">
        <div className="flex items-center gap-2 text-sm font-bold">
          <UserIcon className="w-4 h-4" style={{ color: 'var(--vibe-accent)' }} />
          <span>Profile & Account</span>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <div className="relative">
            <Avatar src={profile.photoURL} name={profile.displayName} size="xl" />
            <label
              className="absolute bottom-0 right-0 w-8 h-8 rounded-full flex items-center justify-center shadow cursor-pointer"
              style={{ backgroundColor: 'var(--vibe-accent)', color: 'var(--vibe-accent-text)' }}
              title="Change profile picture"
            >
              <Camera className="w-4 h-4" />
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleAvatarSelected}
                disabled={uploadingAvatar}
              />
            </label>
          </div>
          <div className="min-w-0 flex-1 space-y-1.5">
            <div>
              <p className="text-base font-bold truncate">{profile.displayName}</p>
              <p className="text-xs text-[var(--vibe-text-muted)]">@{profile.username}</p>
              {settings?.email && (
                <p className="text-xs text-[var(--vibe-text-muted)] mt-0.5 truncate">
                  {settings.email}
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <label className="inline-flex items-center gap-1.5 h-8 px-3 rounded-xl border border-[var(--vibe-border)] bg-[var(--vibe-app-bg)] hover:bg-[var(--vibe-surface-elevated)] text-xs font-semibold transition cursor-pointer">
                <Camera className="w-3.5 h-3.5" />
                <span>{profile.photoURL ? 'Change photo' : 'Upload photo'}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleAvatarSelected}
                  disabled={uploadingAvatar}
                />
              </label>
              {profile.photoURL && (
                <button
                  type="button"
                  onClick={() => void handleRemoveAvatar()}
                  disabled={uploadingAvatar}
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-xl border border-rose-500/25 bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/18 text-xs font-semibold transition cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Remove photo</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {cropFile && (
          <AvatarCropModal
            file={cropFile}
            onCancel={() => setCropFile(null)}
            onConfirm={handleConfirmCroppedAvatar}
          />
        )}

        <form onSubmit={handleSaveProfile} className="space-y-3">
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">Display name</label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                maxLength={50}
                className="w-full h-11 px-3.5 rounded-xl bg-[var(--vibe-app-bg)] border border-[var(--vibe-border)] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Bio / Status message</label>
              <input
                type="text"
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Say something about yourself"
                maxLength={180}
                className="w-full h-11 px-3.5 rounded-xl bg-[var(--vibe-app-bg)] border border-[var(--vibe-border)] text-sm"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={savingProfile}
            className="h-10 px-5 rounded-xl text-xs font-semibold cursor-pointer"
            style={{ backgroundColor: 'var(--vibe-accent)', color: 'var(--vibe-accent-text)' }}
          >
            {savingProfile ? 'Saving...' : 'Save Profile'}
          </button>
        </form>
      </section>

      {/* Appearance & Personalization (Themes, Mode, Typography & App Icon) */}
      <section className="rounded-3xl p-4 sm:p-6 bg-[var(--vibe-surface)] border border-[var(--vibe-border)] space-y-5">
        <div className="flex items-center gap-2 text-sm font-bold">
          <Palette className="w-4 h-4 shrink-0" style={{ color: 'var(--vibe-accent)' }} />
          <span>Appearance &amp; Personalization</span>
        </div>

        {/* Themes & Studio Entry Row */}
        <button
          type="button"
          onClick={() => setSubView('themes')}
          className="w-full p-4 rounded-2xl border border-[var(--vibe-border)] bg-[var(--vibe-app-bg)] hover:border-[var(--vibe-accent)]/60 flex items-center justify-between gap-3 text-left transition active:scale-[0.99] cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0"
              style={{ backgroundColor: 'var(--vibe-accent-soft)', color: 'var(--vibe-accent)' }}
            >
              <Palette className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold">Themes</p>
              <p className="text-xs text-[var(--vibe-text-muted)] truncate mt-0.5">
                {activeThemeName} · {colorMode === 'system' ? 'System' : colorMode === 'dark' ? 'Dark' : 'Light'} · {activeFontLabel} ({activeSizeLabel})
              </p>
            </div>
          </div>
          <ChevronRight className="w-5 h-5 text-[var(--vibe-text-muted)] shrink-0" />
        </button>

        {/* Quick Light / Dark / System Mode Switch */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div>
            <p className="text-sm font-semibold">Theme Mode</p>
            <p className="text-xs text-[var(--vibe-text-muted)]">
              Match your device automatically or pick Light / Dark
            </p>
          </div>
          <div className="inline-flex p-1 rounded-xl bg-[var(--vibe-app-bg)] border border-[var(--vibe-border)]">
            {(
              [
                { id: 'light', label: 'Light', Icon: Sun },
                { id: 'dark', label: 'Dark', Icon: Moon },
                { id: 'system', label: 'System', Icon: Monitor },
              ] as { id: ColorMode; label: string; Icon: React.FC<{ className?: string }> }[]
            ).map(({ id, label, Icon }) => {
              const active = colorMode === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => void setColorMode(id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                    active ? 'shadow-xs' : 'text-[var(--vibe-text-muted)]'
                  }`}
                  style={
                    active
                      ? { backgroundColor: 'var(--vibe-button-bg)', color: 'var(--vibe-button-text)' }
                      : undefined
                  }
                >
                  <Icon className="w-3.5 h-3.5" />
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Divider + App & Homescreen Icon Picker */}
        <div className="pt-4 border-t border-[var(--vibe-border)] space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-bold">
              <Sparkles className="w-4 h-4 shrink-0" style={{ color: 'var(--vibe-accent)' }} />
              <span>App &amp; Homescreen Icon</span>
            </div>
            <span className="text-xs font-medium text-[var(--vibe-text-muted)]">
              {VIBE_LOGOS.length} Chevron styles
            </span>
          </div>
          <p className="text-xs text-[var(--vibe-text-muted)] leading-relaxed">
            Choose your favorite Chevron art style. Updates both the in-app logo and your Android
            homescreen icon automatically.
          </p>

        <div className="grid grid-cols-3 sm:grid-cols-5 gap-2.5">
          {VIBE_LOGOS.map((logo) => {
            const selected = activeLogoId === logo.id;
            return (
              <button
                key={logo.id}
                type="button"
                onClick={() => handleSelectLogo(logo.id, logo.name)}
                className={`relative p-3 rounded-2xl border flex flex-col items-center gap-2 transition active:scale-95 cursor-pointer ${
                  selected
                    ? 'border-[var(--vibe-accent)] bg-[var(--vibe-accent-soft)]'
                    : 'border-[var(--vibe-border)] bg-[var(--vibe-app-bg)]/60 hover:bg-[var(--vibe-surface-elevated)]'
                }`}
                title={`${logo.name} — ${logo.tagline}`}
              >
                {selected && (
                  <span
                    className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full flex items-center justify-center"
                    style={{
                      backgroundColor: 'var(--vibe-accent)',
                      color: 'var(--vibe-accent-text)',
                    }}
                  >
                    <Check className="w-2.5 h-2.5" />
                  </span>
                )}
                <VibeMark size={40} logoId={logo.id} className="rounded-xl shadow-xs" />
                <span className="text-[11px] font-semibold truncate w-full text-center">
                  {logo.name}
                </span>
              </button>
            );
          })}
        </div>
        </div>
      </section>

      {/* Privacy Settings */}
      <section className="rounded-3xl p-5 sm:p-6 bg-[var(--vibe-surface)] border border-[var(--vibe-border)] space-y-4">
        <div className="flex items-center gap-2 text-sm font-bold">
          <Shield className="w-4 h-4" style={{ color: 'var(--vibe-accent)' }} />
          <span>Privacy & Safety</span>
        </div>

        <div className="divide-y divide-[var(--vibe-border)]">
          {[
            {
              label: 'Show online status',
              desc: 'Let friends see when you are currently active on VIBE',
              checked: profile.showOnlineStatus,
              onToggle: () =>
                updateUserProfileFields(profile.uid, {
                  showOnlineStatus: !profile.showOnlineStatus,
                }),
            },
            {
              label: 'Show last seen',
              desc: 'Display when you were last active',
              checked: profile.showLastSeen,
              onToggle: () =>
                updateUserProfileFields(profile.uid, { showLastSeen: !profile.showLastSeen }),
            },
            {
              label: 'Read receipts',
              desc: 'Send double-check read indicators when you open messages',
              checked: profile.showReadReceipts,
              onToggle: () =>
                updateUserProfileFields(profile.uid, {
                  showReadReceipts: !profile.showReadReceipts,
                }),
            },
          ].map((item) => (
            <div key={item.label} className="py-3 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-semibold">{item.label}</p>
                <p className="text-xs text-[var(--vibe-text-muted)]">{item.desc}</p>
              </div>
              <button
                onClick={() => void item.onToggle()}
                className={`w-11 h-6 rounded-full transition relative shrink-0 cursor-pointer ${
                  item.checked ? '' : 'bg-slate-300 dark:bg-slate-700'
                }`}
                style={item.checked ? { backgroundColor: 'var(--vibe-accent)' } : undefined}
                aria-label={item.label}
              >
                <span
                  className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                    item.checked ? 'left-[22px]' : 'left-0.5'
                  }`}
                />
              </button>
            </div>
          ))}

          <div className="pt-3 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold">Who can message me</p>
              <p className="text-xs text-[var(--vibe-text-muted)]">
                Limit new direct chats to accepted friends only
              </p>
            </div>
            <select
              value={profile.whoCanMessage}
              onChange={(e) =>
                updateUserProfileFields(profile.uid, {
                  whoCanMessage: e.target.value as 'everyone' | 'friends',
                })
              }
              className="h-9 px-3 rounded-xl bg-[var(--vibe-app-bg)] border border-[var(--vibe-border)] text-xs font-semibold"
            >
              <option value="everyone">Everyone</option>
              <option value="friends">Friends only</option>
            </select>
          </div>
        </div>
      </section>

      {/* Notifications */}
      <section className="rounded-3xl p-4 sm:p-6 bg-[var(--vibe-surface)] border border-[var(--vibe-border)] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 text-sm font-bold">
            <Bell className="w-4 h-4 shrink-0" style={{ color: 'var(--vibe-accent)' }} />
            <span>Notifications & Sounds</span>
          </div>
          <button
            onClick={requestNotificationPermission}
            className="px-3.5 py-1.5 rounded-xl text-xs font-semibold cursor-pointer shrink-0"
            style={{
              backgroundColor: notifPerm === 'granted' ? 'var(--vibe-accent-soft)' : 'var(--vibe-accent)',
              color: notifPerm === 'granted' ? 'var(--vibe-accent)' : 'var(--vibe-accent-text)',
            }}
          >
            {notifPerm === 'granted'
              ? 'Alerts Allowed'
              : notifPerm === 'denied'
                ? 'Notifications Blocked'
                : 'Allow Notifications'}
          </button>
        </div>

        <div className="divide-y divide-[var(--vibe-border)]">
          {[
            {
              label: 'Messages & friend updates',
              desc: 'Receive notifications for incoming messages and daily updates from friends',
              checked: settings?.notificationsEnabled !== false,
              key: 'notificationsEnabled',
            },
            {
              label: 'Message previews',
              desc: 'Show message or update text inside notifications',
              checked: settings?.showMessagePreview !== false,
              key: 'showMessagePreview',
            },
            {
              label: 'Notification sounds',
              desc: 'Play a soft chime when messages or updates arrive',
              checked: settings?.soundEnabled !== false,
              key: 'soundEnabled',
            },
            {
              label: 'Vibration feedback',
              desc: 'Gentle haptic tap on supported Android phones',
              checked: settings?.vibrationEnabled !== false,
              key: 'vibrationEnabled',
            },
          ].map((item) => (
            <div key={item.key} className="py-3 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm font-semibold">{item.label}</p>
                <p className="text-xs text-[var(--vibe-text-muted)]">{item.desc}</p>
              </div>
              <button
                onClick={() =>
                  updatePrivateSettings(profile.uid, { [item.key]: !item.checked })
                }
                className={`w-11 h-6 rounded-full transition relative shrink-0 cursor-pointer ${
                  item.checked ? '' : 'bg-slate-300 dark:bg-slate-700'
                }`}
                style={item.checked ? { backgroundColor: 'var(--vibe-accent)' } : undefined}
              >
                <span
                  className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                    item.checked ? 'left-[22px]' : 'left-0.5'
                  }`}
                />
              </button>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            onClick={() => {
              const sent = sendAppNotification({
                title: 'VIBE Test Alert',
                body: 'Notifications for messages and friend updates are working.',
                kind: 'message',
              });
              if (!sent) {
                notify('Allow notifications above first to test device alerts.', 'info');
              } else {
                notify('Test notification sent', 'success');
              }
            }}
            className="px-3 py-1.5 rounded-xl border border-[var(--vibe-border)] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Bell className="w-3.5 h-3.5" style={{ color: 'var(--vibe-accent)' }} />
            Test Alert
          </button>
          <button
            onClick={() => playNotificationChime('message')}
            className="px-3 py-1.5 rounded-xl border border-[var(--vibe-border)] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Volume2 className="w-3.5 h-3.5" />
            Test Message Tone
          </button>
          <button
            onClick={() => playNotificationChime('love')}
            className="px-3 py-1.5 rounded-xl border border-[var(--vibe-border)] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Volume2 className="w-3.5 h-3.5 text-rose-500" />
            Test Love Chime
          </button>
        </div>
      </section>

      {/* Voice Call Microphone Diagnostic Test */}
      <section className="rounded-3xl p-4 sm:p-6 bg-[var(--vibe-surface)] border border-[var(--vibe-border)] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 text-sm font-bold">
            <Mic className="w-4 h-4 shrink-0" style={{ color: 'var(--vibe-accent)' }} />
            <span>Voice Call Microphone Test</span>
          </div>
          <button
            type="button"
            disabled={micTestRunning}
            onClick={() => void handleRunMicTest()}
            className="px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60 shrink-0"
            style={{
              backgroundColor: 'var(--vibe-accent)',
              color: 'var(--vibe-accent-text)',
            }}
          >
            {micTestRunning ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Mic className="w-3.5 h-3.5" />
            )}
            <span>{micTestRunning ? 'Testing Mic...' : 'Test Microphone'}</span>
          </button>
        </div>
        <p className="text-xs text-[var(--vibe-text-muted)] leading-relaxed">
          Verify OS and WebView microphone access before placing a call. No audio is recorded or
          uploaded, and the test stream stops automatically right after verification.
        </p>

        {micTestResult && (
          <div
            className={`rounded-2xl p-3.5 border space-y-2.5 ${
              micTestResult.ok
                ? 'bg-emerald-500/10 border-emerald-500/30'
                : 'bg-rose-500/10 border-rose-500/30'
            }`}
          >
            <div className="flex items-start gap-2.5">
              {micTestResult.ok ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
              )}
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-xs font-semibold leading-relaxed">{micTestResult.summary}</p>
                {micTestResult.actionHint && (
                  <p className="text-[11px] text-[var(--vibe-text-muted)]">
                    {micTestResult.actionHint}
                  </p>
                )}
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-1.5 pt-1 border-t border-[var(--vibe-border)]/70 text-[11px] font-mono text-[var(--vibe-text-muted)]">
              <span>Platform: {micTestResult.diagnostics.platform}</span>
              <span>
                Secure Context: {micTestResult.diagnostics.isSecureContext ? 'yes' : 'no'}
              </span>
              <span>
                getUserMedia: {micTestResult.diagnostics.hasGetUserMedia ? 'supported' : 'missing'}
              </span>
              <span>Permissions API: {micTestResult.diagnostics.permissionsApiState}</span>
              {micTestResult.diagnostics.androidPermissionStatus && (
                <span>Android Mic Perm: {micTestResult.diagnostics.androidPermissionStatus}</span>
              )}
              {typeof micTestResult.diagnostics.androidHasMicHardware === 'boolean' && (
                <span>
                  Android Mic Hardware:{' '}
                  {micTestResult.diagnostics.androidHasMicHardware ? 'yes' : 'no'}
                </span>
              )}
              {micTestResult.diagnostics.windowsOsPrivacyStatus && (
                <span>
                  Windows OS Privacy: {micTestResult.diagnostics.windowsOsPrivacyStatus}
                  {micTestResult.diagnostics.windowsOsDenySource
                    ? ` (${micTestResult.diagnostics.windowsOsDenySource})`
                    : ''}
                </span>
              )}
              {micTestResult.diagnostics.windowsWebviewSetting && (
                <span>WebView2 Setting: {micTestResult.diagnostics.windowsWebviewSetting}</span>
              )}
              {typeof micTestResult.diagnostics.liveTrackCount === 'number' && (
                <span>
                  Audio Tracks: {micTestResult.diagnostics.liveTrackCount} live (stopped:{' '}
                  {micTestResult.diagnostics.streamStoppedCleanly ? 'yes' : 'no'})
                </span>
              )}
              {micTestResult.diagnostics.errorName && (
                <span className="sm:col-span-2 text-rose-500 dark:text-rose-400 break-words">
                  Error: {micTestResult.diagnostics.errorName}
                  {micTestResult.diagnostics.errorMessage
                    ? ` — ${micTestResult.diagnostics.errorMessage}`
                    : ''}
                </span>
              )}
            </div>

            {!micTestResult.ok &&
              (micTestResult.canOpenSettings || micTestResult.canResetWebViewMic) && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {isNativeAndroidApp() && micTestResult.canOpenSettings && (
                    <button
                      type="button"
                      onClick={() => openAndroidAppSettings()}
                      className="h-8 px-3 rounded-xl border border-[var(--vibe-border)] bg-[var(--vibe-app-bg)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Settings className="w-3.5 h-3.5" />
                      Open App Settings
                    </button>
                  )}
                  {isTauriDesktopApp() && micTestResult.canOpenSettings && (
                    <button
                      type="button"
                      onClick={() => void openWindowsMicPrivacySettings()}
                      className="h-8 px-3 rounded-xl border border-[var(--vibe-border)] bg-[var(--vibe-app-bg)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Settings className="w-3.5 h-3.5" />
                      Open Mic Settings
                    </button>
                  )}
                  {isTauriDesktopApp() && micTestResult.canResetWebViewMic && (
                    <button
                      type="button"
                      disabled={resettingMicPerm}
                      onClick={async () => {
                        setResettingMicPerm(true);
                        const ok = await resetWindowsWebviewMicPermission();
                        if (!ok) {
                          setResettingMicPerm(false);
                          notify('Could not reset WebView microphone permission.', 'error');
                        }
                      }}
                      className="h-8 px-3 rounded-xl border border-amber-500/35 bg-amber-500/15 text-amber-600 dark:text-amber-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${resettingMicPerm ? 'animate-spin' : ''}`}
                      />
                      {resettingMicPerm ? 'Restarting...' : 'Reset WebView Mic'}
                    </button>
                  )}
                </div>
              )}
          </div>
        )}
      </section>

      {/* Blocked Users */}
      <section className="rounded-3xl p-5 sm:p-6 bg-[var(--vibe-surface)] border border-[var(--vibe-border)] space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold">
          <Ban className="w-4 h-4 text-rose-500" />
          <span>Blocked Users ({blockedIds.length})</span>
        </div>
        {blockedIds.length === 0 ? (
          <p className="text-xs text-[var(--vibe-text-muted)]">You have not blocked anyone.</p>
        ) : (
          <div className="space-y-2">
            {blockedIds.map((bUid) => {
              const p = profilesCache[bUid];
              return (
                <div
                  key={bUid}
                  className="flex items-center justify-between p-3 rounded-2xl bg-[var(--vibe-app-bg)]"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold truncate">
                      {p ? `${p.displayName} (@${p.username})` : `User (${bUid.slice(0, 8)}…)`}
                    </p>
                  </div>
                  <button
                    onClick={() => setConfirmUnblockUid(bUid)}
                    className="text-xs font-semibold hover:underline cursor-pointer shrink-0 ml-3"
                    style={{ color: 'var(--vibe-accent)' }}
                  >
                    Unblock
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {confirmUnblockUid && (
        <div
          onClick={() => !unblockingUid && setConfirmUnblockUid(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl bg-[var(--vibe-surface)] border border-[var(--vibe-border)] p-5 shadow-2xl space-y-3"
          >
            <h4 className="text-base font-bold font-display">Unblock User?</h4>
            <p className="text-xs text-[var(--vibe-text-muted)] leading-relaxed">
              {profilesCache[confirmUnblockUid]
                ? `Allow ${profilesCache[confirmUnblockUid].displayName} (@${profilesCache[confirmUnblockUid].username}) to send you messages, calls, and friend requests again?`
                : 'Allow this user to send you messages, calls, and friend requests again?'}
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={unblockingUid}
                onClick={() => setConfirmUnblockUid(null)}
                className="h-10 px-4 rounded-xl border border-[var(--vibe-border)] text-xs font-semibold hover:bg-[var(--vibe-surface-elevated)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={unblockingUid}
                onClick={async () => {
                  setUnblockingUid(true);
                  try {
                    await unblockUser(profile.uid, confirmUnblockUid);
                    notify('User unblocked', 'success');
                    setConfirmUnblockUid(null);
                  } catch {
                    notify('Could not unblock user.', 'error');
                  } finally {
                    setUnblockingUid(false);
                  }
                }}
                className="h-10 px-4 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-60"
                style={{ backgroundColor: 'var(--vibe-accent)', color: 'var(--vibe-accent-text)' }}
              >
                {unblockingUid ? 'Unblocking...' : 'Confirm Unblock'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Application Updates */}
      {updater && <ApplicationUpdatesSection updater={updater} />}

      {/* Storage & About */}
      <div className="grid sm:grid-cols-2 gap-4">
        <section className="rounded-3xl p-5 bg-[var(--vibe-surface)] border border-[var(--vibe-border)] space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold">
            <HardDrive className="w-4 h-4" style={{ color: 'var(--vibe-accent)' }} />
            <span>Storage & Offline Cache</span>
          </div>
          <p className="text-xs text-[var(--vibe-text-muted)] leading-relaxed">
            VIBE compresses images before upload and caches app assets locally for fast startup on
            mobile networks.
          </p>
          <button
            onClick={handleClearCache}
            className="h-10 px-4 rounded-xl border border-[var(--vibe-border)] hover:bg-[var(--vibe-surface-elevated)] text-xs font-semibold cursor-pointer"
          >
            Clear Offline Cache
          </button>
        </section>

        <section className="rounded-3xl p-5 bg-[var(--vibe-surface)] border border-[var(--vibe-border)] space-y-2">
          <div className="flex items-center gap-2 text-sm font-bold">
            <Info className="w-4 h-4" style={{ color: 'var(--vibe-accent)' }} />
            <span>About VIBE</span>
          </div>
          <p className="text-xs text-[var(--vibe-text-muted)] leading-relaxed">
            Personal real-time messaging built on Cloud Firestore, Firebase Auth, Firebase Storage,
            WebRTC P2P voice calling, Android Capacitor, and Windows Tauri Desktop.
          </p>
          <p className="text-[11px] font-mono text-[var(--vibe-text-muted)]">
            Version: {updater?.installed.releaseLabel || 'VIBE 1.1'} (v{updater?.installed.versionName || '1.1.1'}) · Project:{' '}
            {firebaseProjectConfig.projectId}
          </p>
        </section>
      </div>

      {/* Sign Out */}
      <button
        onClick={logout}
        className="w-full h-12 rounded-2xl bg-rose-500/10 hover:bg-rose-500/15 text-rose-600 dark:text-rose-400 text-sm font-semibold flex items-center justify-center gap-2 transition cursor-pointer"
      >
        <LogOut className="w-4 h-4" />
        Sign Out of VIBE
      </button>
    </div>
  );
};
