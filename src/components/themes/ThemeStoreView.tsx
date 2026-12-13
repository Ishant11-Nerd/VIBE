import React, { useState } from 'react';
import { Check, Heart, Moon, Palette, Sliders, Sun, Type, Volume2 } from 'lucide-react';
import { useVibe } from '../../context/VibeContext';
import { playNotificationChime } from '../../lib/media';
import {
  DEFAULT_CUSTOM_THEME,
  FONT_OPTIONS,
  resolvePalette,
  VIBE_THEMES,
  WALLPAPER_PRESETS,
} from '../../lib/themes';
import { updateConversationSettings, updatePrivateSettings } from '../../lib/vibeService';
import { ColorMode, CustomThemeConfig, FontFamilyId, ThemeId } from '../../types/vibe';
import { THEME_DECOR_META, ThemeDecorations } from './ThemeDecorations';

export const ThemeStoreView: React.FC = () => {
  const { profile, settings, conversations, profilesCache, colorMode, setColorMode, notify } =
    useVibe();

  const currentThemeId: ThemeId = settings?.activeThemeId || 'default';
  const currentMode: ColorMode = colorMode;
  const currentFont: FontFamilyId = settings?.fontFamily || 'jakarta';

  const [customDraft, setCustomDraft] = useState<CustomThemeConfig>(
    settings?.customTheme || DEFAULT_CUSTOM_THEME
  );
  const [targetChatId, setTargetChatId] = useState<string>('global');

  const applyTheme = async (themeId: ThemeId) => {
    if (!profile) return;
    if (targetChatId === 'global') {
      await updatePrivateSettings(profile.uid, { activeThemeId: themeId });
      notify(
        `Applied ${VIBE_THEMES.find((t) => t.id === themeId)?.name || themeId} globally`,
        themeId === 'love' ? 'love' : 'success'
      );
    } else {
      await updateConversationSettings(targetChatId, { themeId });
      notify('Applied theme to selected conversation', themeId === 'love' ? 'love' : 'success');
    }
  };

  const toggleMode = async (mode: ColorMode) => {
    await setColorMode(mode);
  };

  const selectFont = async (fontFamily: FontFamilyId) => {
    if (!profile) return;
    await updatePrivateSettings(profile.uid, { fontFamily });
    notify('Typography updated', 'success');
  };

  const saveCustomTheme = async () => {
    if (!profile) return;
    await updatePrivateSettings(profile.uid, {
      activeThemeId: 'custom',
      customTheme: customDraft,
    });
    notify('Custom theme saved and applied', 'success');
  };

  const getChatName = (convId: string) => {
    const conv = conversations.find((c) => c.id === convId);
    if (!conv) return 'Chat';
    if (conv.type === 'self') return 'Notes to Self';
    if (conv.type === 'group') return conv.name || 'Group';
    const otherId = conv.memberIds.find((id) => id !== profile?.uid) || '';
    return profilesCache[otherId]?.displayName || 'Direct Chat';
  };

  return (
    <div className="h-full overflow-y-auto px-4 sm:px-8 py-6 max-w-5xl mx-auto space-y-8 pb-24 lg:pb-8">
      {/* Header + Mode Switch + Scope Selector */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold font-display tracking-tight">Theme Store</h1>
          <p className="text-sm text-[var(--vibe-text-muted)] mt-1">
            Personalize your entire interface or style individual conversations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Scope Selector */}
          <select
            value={targetChatId}
            onChange={(e) => setTargetChatId(e.target.value)}
            aria-label="Apply theme scope"
            className="h-10 px-3 rounded-xl bg-[var(--vibe-surface)] border border-[var(--vibe-border)] text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[var(--vibe-accent)] cursor-pointer"
          >
            <option value="global">Apply Globally</option>
            {conversations.map((c) => (
              <option key={c.id} value={c.id}>
                Chat: {getChatName(c.id)}
              </option>
            ))}
          </select>

          {/* Light / Dark Segmented Control */}
          <div className="inline-flex p-1 rounded-xl bg-[var(--vibe-surface)] border border-[var(--vibe-border)]">
            <button
              onClick={() => void toggleMode('light')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                currentMode === 'light'
                  ? 'bg-[var(--vibe-accent)] text-[var(--vibe-accent-text)]'
                  : 'text-[var(--vibe-text-muted)]'
              }`}
            >
              <Sun className="w-3.5 h-3.5" />
              Light
            </button>
            <button
              onClick={() => void toggleMode('dark')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                currentMode === 'dark'
                  ? 'bg-[var(--vibe-accent)] text-[var(--vibe-accent-text)]'
                  : 'text-[var(--vibe-text-muted)]'
              }`}
            >
              <Moon className="w-3.5 h-3.5" />
              Dark
            </button>
          </div>
        </div>
      </div>

      {/* 10 Curated Themes Grid */}
      <section className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {VIBE_THEMES.map((theme) => {
          const preview = resolvePalette(
            theme.id,
            currentMode,
            theme.id === 'custom' ? customDraft : undefined
          );
          const isSelected =
            targetChatId === 'global'
              ? currentThemeId === theme.id
              : conversations.find((c) => c.id === targetChatId)?.themeId === theme.id;

          return (
            <button
              key={theme.id}
              onClick={() => void applyTheme(theme.id)}
              className={`group text-left rounded-3xl overflow-hidden border transition cursor-pointer flex flex-col ${
                isSelected
                  ? 'border-[var(--vibe-accent)] ring-2 ring-[var(--vibe-accent)]/25'
                  : 'border-[var(--vibe-border)] hover:border-[var(--vibe-accent)]/50'
              } bg-[var(--vibe-surface)]`}
            >
              {/* Live Mini Chat Preview */}
              <div
                className="relative h-32 p-3.5 flex flex-col justify-end gap-2 overflow-hidden"
                style={{ backgroundColor: preview.chatBg }}
              >
                {preview.wallpaper && (
                  <div
                    className="absolute inset-0 bg-cover bg-center"
                    style={{
                      backgroundImage: `url(${preview.wallpaper})`,
                      opacity: preview.wallpaperOpacity ?? 0.35,
                    }}
                  />
                )}
                {preview.gradientBg && (
                  <div className="absolute inset-0" style={{ background: preview.gradientBg }} />
                )}
                <ThemeDecorations themeId={theme.id} mode={currentMode} variant="preview" />

                <div className="relative z-10 flex justify-start">
                  <span
                    className="px-3 py-1.5 rounded-2xl rounded-bl-sm text-[11px] font-medium shadow-xs"
                    style={{
                      backgroundColor: preview.bubbleThem,
                      color: preview.bubbleThemText,
                    }}
                  >
                    {theme.isRomantic ? 'Thinking of you today' : 'Still on for coffee?'}
                  </span>
                </div>
                <div className="relative z-10 flex justify-end">
                  <span
                    className="px-3 py-1.5 rounded-2xl rounded-br-sm text-[11px] font-medium shadow-xs"
                    style={{
                      backgroundColor: preview.bubbleMe,
                      color: preview.bubbleMeText,
                    }}
                  >
                    {theme.isRomantic ? 'Always. See you at 7!' : 'Leaving right now!'}
                  </span>
                </div>

                {isSelected && (
                  <span
                    className="absolute top-3 right-3 z-10 w-6 h-6 rounded-full flex items-center justify-center shadow"
                    style={{ backgroundColor: preview.accent, color: preview.accentText }}
                  >
                    <Check className="w-3.5 h-3.5" />
                  </span>
                )}
              </div>

              <div className="p-4 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <h3 className="text-sm font-bold truncate">{theme.name}</h3>
                    {theme.isRomantic && (
                      <Heart className="w-3.5 h-3.5 text-rose-500 fill-rose-500 shrink-0" />
                    )}
                  </div>
                  <p className="text-xs text-[var(--vibe-text-muted)] truncate mt-0.5">
                    {THEME_DECOR_META[theme.id]?.decorLabel || theme.tagline}
                  </p>
                </div>
                <div className="flex items-center -space-x-1 shrink-0">
                  {theme.swatches.map((hex, i) => (
                    <span
                      key={i}
                      className="w-4 h-4 rounded-full ring-2 ring-[var(--vibe-surface)]"
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>
            </button>
          );
        })}
      </section>

      {/* Love Mode Global Preferences */}
      <section className="rounded-3xl p-5 bg-[var(--vibe-surface)] border border-[var(--vibe-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-2xl bg-rose-500/12 text-rose-500 flex items-center justify-center shrink-0">
            <Heart className="w-5 h-5 fill-rose-500/20" />
          </div>
          <div>
            <h2 className="text-sm font-bold">Love Mode Experience</h2>
            <p className="text-xs text-[var(--vibe-text-muted)] mt-0.5 leading-relaxed">
              Subtle floating hearts in romantic chats and a warm acoustic harp chime. Open any
              chat&rsquo;s Info drawer to set nicknames & anniversary countdowns.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => playNotificationChime('love')}
            className="h-10 px-3.5 rounded-xl border border-[var(--vibe-border)] hover:bg-[var(--vibe-surface-elevated)] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Volume2 className="w-3.5 h-3.5" />
            Preview Chime
          </button>
          <button
            onClick={() =>
              profile &&
              updatePrivateSettings(profile.uid, {
                floatingHeartsEnabled: !(settings?.floatingHeartsEnabled !== false),
              })
            }
            className="h-10 px-3.5 rounded-xl text-xs font-semibold cursor-pointer"
            style={{
              backgroundColor:
                settings?.floatingHeartsEnabled !== false
                  ? '#e11d48'
                  : 'var(--vibe-surface-elevated)',
              color: settings?.floatingHeartsEnabled !== false ? '#ffffff' : 'var(--vibe-text)',
            }}
          >
            Floating Hearts: {settings?.floatingHeartsEnabled !== false ? 'On' : 'Off'}
          </button>
        </div>
      </section>

      {/* Font Selection */}
      <section className="rounded-3xl p-5 sm:p-6 bg-[var(--vibe-surface)] border border-[var(--vibe-border)] space-y-4">
        <div className="flex items-center gap-2">
          <Type className="w-4 h-4" style={{ color: 'var(--vibe-accent)' }} />
          <h2 className="text-base font-bold font-display">Typography</h2>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {FONT_OPTIONS.map((font) => {
            const active = currentFont === font.id;
            return (
              <button
                key={font.id}
                onClick={() => void selectFont(font.id)}
                className={`p-4 rounded-2xl border text-left transition cursor-pointer ${
                  active
                    ? 'border-[var(--vibe-accent)] bg-[var(--vibe-accent-soft)]'
                    : 'border-[var(--vibe-border)] hover:bg-[var(--vibe-surface-elevated)]'
                }`}
              >
                <p className="text-sm font-bold" style={{ fontFamily: font.displayCss }}>
                  {font.label}
                </p>
                <p
                  className="text-xs text-[var(--vibe-text-muted)] mt-1"
                  style={{ fontFamily: font.css }}
                >
                  {font.sample}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Custom Theme Builder */}
      <section className="rounded-3xl p-5 sm:p-6 bg-[var(--vibe-surface)] border border-[var(--vibe-border)] space-y-5">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4" style={{ color: 'var(--vibe-accent)' }} />
            <h2 className="text-base font-bold font-display">Custom Theme Studio</h2>
          </div>
          <button
            onClick={saveCustomTheme}
            className="h-10 px-4 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            style={{ backgroundColor: 'var(--vibe-accent)', color: 'var(--vibe-accent-text)' }}
          >
            <Palette className="w-3.5 h-3.5" />
            Save & Apply Custom
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
          {[
            { key: 'accent', label: 'Accent Color' },
            { key: 'myBubble', label: 'My Bubble' },
            { key: 'theirBubble', label: 'Their Bubble' },
            { key: 'chatBg', label: 'Chat Background' },
            { key: 'appBg', label: 'App Background' },
            { key: 'text', label: 'Primary Text' },
          ].map(({ key, label }) => (
            <label
              key={key}
              className="flex items-center justify-between gap-2 p-3 rounded-2xl border border-[var(--vibe-border)] bg-[var(--vibe-app-bg)] cursor-pointer"
            >
              <span className="text-xs font-semibold">{label}</span>
              <input
                type="color"
                value={customDraft[key as keyof CustomThemeConfig] || '#2563eb'}
                onChange={(e) =>
                  setCustomDraft((prev) => ({ ...prev, [key]: e.target.value }))
                }
                className="w-8 h-8 rounded-lg border-0 bg-transparent cursor-pointer"
              />
            </label>
          ))}
        </div>

        {/* Chat Wallpaper Picker */}
        <div>
          <p className="text-xs font-semibold mb-2.5">Custom Chat Wallpaper</p>
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-2.5">
            {WALLPAPER_PRESETS.map((wp) => {
              const selected = customDraft.wallpaper === wp.url;
              return (
                <button
                  key={wp.id}
                  type="button"
                  onClick={() => setCustomDraft((prev) => ({ ...prev, wallpaper: wp.url }))}
                  className={`relative h-24 rounded-2xl overflow-hidden border text-left transition cursor-pointer ${
                    selected
                      ? 'border-[var(--vibe-accent)] ring-2 ring-[var(--vibe-accent)]/30'
                      : 'border-[var(--vibe-border)]'
                  }`}
                >
                  {wp.url ? (
                    <img
                      src={wp.url}
                      alt={wp.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full bg-[var(--vibe-surface-elevated)]" />
                  )}
                  <div className="absolute inset-x-0 bottom-0 px-2 py-1 bg-gradient-to-t from-black/75 to-transparent">
                    <span className="text-[10px] font-semibold text-white truncate block">
                      {wp.name}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
};
