import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Heart,
  Monitor,
  Moon,
  Palette,
  RotateCcw,
  Sliders,
  Sparkles,
  Sun,
  Type,
  Volume2,
} from 'lucide-react';
import { useVibe } from '../../context/VibeContext';
import { playNotificationChime } from '../../lib/media';
import {
  auditCustomThemeContrast,
  DEFAULT_CUSTOM_DARK_TOKENS,
  DEFAULT_CUSTOM_LIGHT_TOKENS,
  DEFAULT_CUSTOM_THEME,
  FONT_OPTIONS,
  FONT_SIZE_OPTIONS,
  getEffectiveCustomTokens,
  resolveColorMode,
  resolvePalette,
  VIBE_THEMES,
  WALLPAPER_PRESETS,
} from '../../lib/themes';
import { updateConversationSettings, updatePrivateSettings } from '../../lib/vibeService';
import {
  ColorMode,
  CustomThemeConfig,
  CustomThemeTokens,
  FontFamilyId,
  FontSizeScale,
  ResolvedColorMode,
  ThemeId,
} from '../../types/vibe';
import { THEME_DECOR_META, ThemeDecorations } from './ThemeDecorations';

interface ThemeStoreViewProps {
  onBack?: () => void;
}

const CUSTOM_TOKEN_GROUPS: {
  title: string;
  items: { key: keyof CustomThemeTokens; label: string }[];
}[] = [
  {
    title: 'Backgrounds, Surfaces & Text',
    items: [
      { key: 'appBg', label: 'Main App Background' },
      { key: 'surface', label: 'Secondary Surface / Panels' },
      { key: 'chatBg', label: 'Chat Background' },
      { key: 'text', label: 'Primary Text' },
      { key: 'mutedText', label: 'Secondary / Muted Text' },
      { key: 'borderColor', label: 'Borders & Dividers' },
    ],
  },
  {
    title: 'Messages & Input Composer',
    items: [
      { key: 'myBubble', label: 'Sent Bubble (Primary)' },
      { key: 'myBubbleText', label: 'Sent Message Text' },
      { key: 'theirBubble', label: 'Received Bubble' },
      { key: 'theirBubbleText', label: 'Received Message Text' },
      { key: 'inputBg', label: 'Input Field Background' },
      { key: 'inputText', label: 'Input Field Text' },
    ],
  },
  {
    title: 'Homepage, Header & Controls',
    items: [
      { key: 'accent', label: 'Accent Color' },
      { key: 'headerBg', label: 'Header / Status Bar Bg' },
      { key: 'headerText', label: 'Header Text & Icons' },
      { key: 'navBg', label: 'Navigation Bar' },
      { key: 'cardBg', label: 'Homepage Chat Cards' },
      { key: 'buttonBg', label: 'Buttons / FAB Background' },
      { key: 'buttonText', label: 'Buttons / FAB Text' },
      { key: 'iconColor', label: 'Icons Color' },
      { key: 'onlineColor', label: 'Online Indicator' },
    ],
  },
];

export const ThemeStoreView: React.FC<ThemeStoreViewProps> = ({ onBack }) => {
  const {
    profile,
    settings,
    conversations,
    profilesCache,
    colorMode,
    resolvedColorMode,
    setColorMode,
    notify,
  } = useVibe();

  const currentThemeId: ThemeId = settings?.activeThemeId || 'default';
  const currentFont: FontFamilyId = settings?.fontFamily || 'jakarta';
  const currentFontSize: FontSizeScale = settings?.fontSize || 'md';
  const homeEffectsEnabled = settings?.homeEffectsEnabled !== false;

  const [editMode, setEditMode] = useState<ResolvedColorMode>(resolvedColorMode);
  const [customDraft, setCustomDraft] = useState<CustomThemeConfig>(() => ({
    ...DEFAULT_CUSTOM_THEME,
    ...(settings?.customTheme || {}),
    lightOverrides: getEffectiveCustomTokens(settings?.customTheme, 'light'),
    darkOverrides: getEffectiveCustomTokens(settings?.customTheme, 'dark'),
  }));
  const [targetChatId, setTargetChatId] = useState<string>('global');

  const activeEditTokens: CustomThemeTokens = useMemo(() => {
    const base =
      editMode === 'dark' ? DEFAULT_CUSTOM_DARK_TOKENS : DEFAULT_CUSTOM_LIGHT_TOKENS;
    const overrides =
      editMode === 'dark' ? customDraft.darkOverrides : customDraft.lightOverrides;
    return {
      ...base,
      ...(overrides || {}),
      wallpaper: customDraft.wallpaper || '',
    };
  }, [customDraft, editMode]);

  const contrastWarnings = useMemo(
    () => auditCustomThemeContrast(activeEditTokens),
    [activeEditTokens]
  );

  const updateCustomToken = (key: keyof CustomThemeTokens, value: string) => {
    setCustomDraft((prev) => {
      const targetField = editMode === 'dark' ? 'darkOverrides' : 'lightOverrides';
      const currentBucket =
        (prev[targetField] as Partial<CustomThemeTokens> | undefined) ||
        (editMode === 'dark' ? DEFAULT_CUSTOM_DARK_TOKENS : DEFAULT_CUSTOM_LIGHT_TOKENS);
      const nextBucket = { ...currentBucket, [key]: value };
      return {
        ...prev,
        // Keep root fields synced with currently edited mode for backwards compatibility
        [key]: value,
        [targetField]: nextBucket,
      };
    });
  };

  const resetCustomModePalette = () => {
    const defaults =
      editMode === 'dark' ? { ...DEFAULT_CUSTOM_DARK_TOKENS } : { ...DEFAULT_CUSTOM_LIGHT_TOKENS };
    setCustomDraft((prev) => ({
      ...prev,
      ...defaults,
      [editMode === 'dark' ? 'darkOverrides' : 'lightOverrides']: defaults,
    }));
    notify(`Reset custom ${editMode} palette to defaults`, 'info');
  };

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

  const handleModeChange = async (mode: ColorMode) => {
    await setColorMode(mode);
    setEditMode(resolveColorMode(mode));
  };

  const selectFont = async (fontFamily: FontFamilyId) => {
    if (!profile) return;
    await updatePrivateSettings(profile.uid, { fontFamily });
    notify('Global font updated', 'success');
  };

  const selectFontSize = async (fontSize: FontSizeScale) => {
    if (!profile) return;
    await updatePrivateSettings(profile.uid, { fontSize });
    notify('Global text size updated', 'success');
  };

  const saveCustomTheme = async () => {
    if (!profile) return;
    const payload: CustomThemeConfig = {
      ...activeEditTokens,
      wallpaper: customDraft.wallpaper || '',
      lightOverrides: customDraft.lightOverrides || DEFAULT_CUSTOM_LIGHT_TOKENS,
      darkOverrides: customDraft.darkOverrides || DEFAULT_CUSTOM_DARK_TOKENS,
    };
    await updatePrivateSettings(profile.uid, {
      activeThemeId: 'custom',
      customTheme: payload,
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
    <div className="h-full overflow-y-auto px-4 sm:px-8 py-6 max-w-5xl mx-auto space-y-8 pb-24 lg:pb-10">
      {/* Header + 3-way Mode Switch + Scope Selector */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="flex items-start gap-3">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="mt-0.5 min-w-[40px] min-h-[40px] rounded-xl border border-[var(--vibe-border)] bg-[var(--vibe-surface)] hover:bg-[var(--vibe-surface-elevated)] flex items-center justify-center shrink-0 cursor-pointer transition"
              aria-label="Back to Settings"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
          <div>
            {onBack && (
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--vibe-text-muted)]">
                Settings · Appearance &amp; Personalization
              </p>
            )}
            <h1 className="text-2xl font-bold font-display tracking-tight">Themes &amp; Studio</h1>
            <p className="text-sm text-[var(--vibe-text-muted)] mt-0.5">
              Customize Light, Dark, or System appearance, typography, homepage effects, and per-chat styles.
            </p>
          </div>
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

          {/* Light / Dark / System Segmented Control */}
          <div
            className="inline-flex p-1 rounded-xl bg-[var(--vibe-surface)] border border-[var(--vibe-border)]"
            role="radiogroup"
            aria-label="Color mode"
          >
            {(
              [
                { id: 'light', label: 'Light', Icon: Sun },
                { id: 'dark', label: 'Dark', Icon: Moon },
                { id: 'system', label: 'System', Icon: Monitor },
              ] as const
            ).map(({ id, label, Icon }) => {
              const active = colorMode === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => void handleModeChange(id)}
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
      </div>

      {/* 10 Curated Themes Grid */}
      <section className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {VIBE_THEMES.map((theme) => {
          const preview = resolvePalette(
            theme.id,
            resolvedColorMode,
            theme.id === 'custom' ? customDraft : undefined
          );
          const isSelected =
            targetChatId === 'global'
              ? currentThemeId === theme.id
              : conversations.find((c) => c.id === targetChatId)?.themeId === theme.id;

          return (
            <button
              key={theme.id}
              type="button"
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
                <ThemeDecorations
                  themeId={theme.id}
                  mode={resolvedColorMode}
                  variant="preview"
                  effectsEnabled={homeEffectsEnabled}
                />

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

      {/* Homepage Effects & Love Mode Preferences */}
      <section className="grid md:grid-cols-2 gap-4">
        <div className="rounded-3xl p-5 bg-[var(--vibe-surface)] border border-[var(--vibe-border)] flex items-center justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <div
              className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0"
              style={{ backgroundColor: 'var(--vibe-accent-soft)', color: 'var(--vibe-accent)' }}
            >
              <Sparkles className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold">Homepage Ambient Effects</h2>
              <p className="text-xs text-[var(--vibe-text-muted)] mt-0.5 leading-relaxed">
                Aurora glow, luminous floating particles, glass header shimmer &amp; animated story rings.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() =>
              profile &&
              void updatePrivateSettings(profile.uid, {
                homeEffectsEnabled: !homeEffectsEnabled,
              })
            }
            className="h-9 px-3.5 rounded-xl text-xs font-semibold shrink-0 cursor-pointer transition"
            style={
              homeEffectsEnabled
                ? { backgroundColor: 'var(--vibe-button-bg)', color: 'var(--vibe-button-text)' }
                : { backgroundColor: 'var(--vibe-surface-elevated)', color: 'var(--vibe-text)' }
            }
          >
            {homeEffectsEnabled ? 'On' : 'Off'}
          </button>
        </div>

        <div className="rounded-3xl p-5 bg-[var(--vibe-surface)] border border-[var(--vibe-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-2xl bg-rose-500/12 text-rose-500 flex items-center justify-center shrink-0">
              <Heart className="w-5 h-5 fill-rose-500/20" />
            </div>
            <div>
              <h2 className="text-sm font-bold">Love Mode Experience</h2>
              <p className="text-xs text-[var(--vibe-text-muted)] mt-0.5">
                Floating hearts &amp; warm acoustic harp chimes.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => playNotificationChime('love')}
              className="h-9 px-3 rounded-xl border border-[var(--vibe-border)] hover:bg-[var(--vibe-surface-elevated)] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Volume2 className="w-3.5 h-3.5" />
              Chime
            </button>
            <button
              type="button"
              onClick={() =>
                profile &&
                void updatePrivateSettings(profile.uid, {
                  floatingHeartsEnabled: !(settings?.floatingHeartsEnabled !== false),
                })
              }
              className="h-9 px-3 rounded-xl text-xs font-semibold cursor-pointer"
              style={{
                backgroundColor:
                  settings?.floatingHeartsEnabled !== false
                    ? '#e11d48'
                    : 'var(--vibe-surface-elevated)',
                color: settings?.floatingHeartsEnabled !== false ? '#ffffff' : 'var(--vibe-text)',
              }}
            >
              Hearts: {settings?.floatingHeartsEnabled !== false ? 'On' : 'Off'}
            </button>
          </div>
        </div>
      </section>

      {/* Global Typography & Font Size Scale */}
      <section className="rounded-3xl p-5 sm:p-6 bg-[var(--vibe-surface)] border border-[var(--vibe-border)] space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Type className="w-4 h-4" style={{ color: 'var(--vibe-accent)' }} />
            <div>
              <h2 className="text-base font-bold font-display">Global Typography</h2>
              <p className="text-xs text-[var(--vibe-text-muted)]">
                Applies across every screen, chat bubble, composer, menu, and dialog.
              </p>
            </div>
          </div>

          {/* Font Size Scale Switcher */}
          <div className="inline-flex p-1 rounded-xl bg-[var(--vibe-app-bg)] border border-[var(--vibe-border)]">
            {FONT_SIZE_OPTIONS.map((opt) => {
              const active = currentFontSize === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => void selectFontSize(opt.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                    active ? 'shadow-xs' : 'text-[var(--vibe-text-muted)]'
                  }`}
                  style={
                    active
                      ? { backgroundColor: 'var(--vibe-button-bg)', color: 'var(--vibe-button-text)' }
                      : undefined
                  }
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {FONT_OPTIONS.map((font) => {
            const active = currentFont === font.id;
            return (
              <button
                key={font.id}
                type="button"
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

      {/* Full 16+ Token Custom Theme Studio with WCAG Contrast Validation */}
      <section className="rounded-3xl p-5 sm:p-6 bg-[var(--vibe-surface)] border border-[var(--vibe-border)] space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4" style={{ color: 'var(--vibe-accent)' }} />
            <div>
              <h2 className="text-base font-bold font-display">Custom Theme Studio</h2>
              <p className="text-xs text-[var(--vibe-text-muted)]">
                Customize Light and Dark palettes independently with live contrast validation.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Light / Dark custom palette sub-tabs */}
            <div className="inline-flex p-1 rounded-xl bg-[var(--vibe-app-bg)] border border-[var(--vibe-border)]">
              <button
                type="button"
                onClick={() => setEditMode('light')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                  editMode === 'light'
                    ? 'bg-[var(--vibe-surface)] text-[var(--vibe-text)] shadow-xs'
                    : 'text-[var(--vibe-text-muted)]'
                }`}
              >
                <Sun className="w-3.5 h-3.5" />
                Light Palette
              </button>
              <button
                type="button"
                onClick={() => setEditMode('dark')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                  editMode === 'dark'
                    ? 'bg-[var(--vibe-surface)] text-[var(--vibe-text)] shadow-xs'
                    : 'text-[var(--vibe-text-muted)]'
                }`}
              >
                <Moon className="w-3.5 h-3.5" />
                Dark Palette
              </button>
            </div>

            <button
              type="button"
              onClick={resetCustomModePalette}
              className="h-10 px-3 rounded-xl border border-[var(--vibe-border)] hover:bg-[var(--vibe-surface-elevated)] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              title="Reset palette to defaults"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>

            <button
              type="button"
              onClick={() => void saveCustomTheme()}
              className="h-10 px-4 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              style={{ backgroundColor: 'var(--vibe-button-bg)', color: 'var(--vibe-button-text)' }}
            >
              <Palette className="w-3.5 h-3.5" />
              Save &amp; Apply Custom
            </button>
          </div>
        </div>

        {/* Live Custom Preview (Homepage + Chat Card) */}
        <div
          className="rounded-2xl overflow-hidden border grid sm:grid-cols-2"
          style={{
            backgroundColor: activeEditTokens.appBg,
            borderColor: activeEditTokens.borderColor,
            color: activeEditTokens.text,
          }}
        >
          {/* Mini Homepage Preview */}
          <div className="p-3.5 space-y-2.5 border-b sm:border-b-0 sm:border-r" style={{ borderColor: activeEditTokens.borderColor }}>
            <div
              className="px-3 py-2 rounded-xl flex items-center justify-between"
              style={{ backgroundColor: activeEditTokens.headerBg, color: activeEditTokens.headerText }}
            >
              <span className="text-xs font-bold">Chats</span>
              <span
                className="px-2 py-0.5 rounded-md text-[10px] font-semibold"
                style={{ backgroundColor: activeEditTokens.buttonBg, color: activeEditTokens.buttonText }}
              >
                New
              </span>
            </div>
            <div
              className="p-2.5 rounded-xl flex items-center gap-2.5"
              style={{ backgroundColor: activeEditTokens.cardBg }}
            >
              <div className="relative w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold" style={{ backgroundColor: `${activeEditTokens.accent}25`, color: activeEditTokens.accent }}>
                A
                <span
                  className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full ring-2"
                  style={{ backgroundColor: activeEditTokens.onlineColor, borderColor: activeEditTokens.cardBg }}
                />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold truncate">Alex Rivera</p>
                <p className="text-[10px] truncate" style={{ color: activeEditTokens.mutedText }}>
                  Online now · Looking forward to tonight!
                </p>
              </div>
            </div>
            <div
              className="px-3 py-1.5 rounded-xl flex items-center justify-around text-[10px] font-semibold"
              style={{ backgroundColor: activeEditTokens.navBg, color: activeEditTokens.iconColor }}
            >
              <span style={{ color: activeEditTokens.accent }}>Chats</span>
              <span>Friends</span>
              <span>Memories</span>
              <span>Settings</span>
            </div>
          </div>

          {/* Mini Chat Preview */}
          <div
            className="p-3.5 flex flex-col justify-between gap-2.5"
            style={{ backgroundColor: activeEditTokens.chatBg }}
          >
            <div className="space-y-1.5">
              <div className="flex justify-start">
                <span
                  className="px-3 py-1.5 rounded-2xl rounded-bl-sm text-[11px] font-medium"
                  style={{
                    backgroundColor: activeEditTokens.theirBubble,
                    color: activeEditTokens.theirBubbleText,
                  }}
                >
                  How does this custom theme feel?
                </span>
              </div>
              <div className="flex justify-end">
                <span
                  className="px-3 py-1.5 rounded-2xl rounded-br-sm text-[11px] font-medium"
                  style={{
                    backgroundColor: activeEditTokens.myBubble,
                    color: activeEditTokens.myBubbleText,
                  }}
                >
                  Crisp, balanced, and super readable!
                </span>
              </div>
            </div>
            <div
              className="px-3 py-2 rounded-xl text-[11px] flex items-center justify-between"
              style={{ backgroundColor: activeEditTokens.inputBg, color: activeEditTokens.inputText }}
            >
              <span className="opacity-75">Message...</span>
              <span
                className="px-2 py-0.5 rounded-lg text-[10px] font-bold"
                style={{ backgroundColor: activeEditTokens.buttonBg, color: activeEditTokens.buttonText }}
              >
                Send
              </span>
            </div>
          </div>
        </div>

        {/* Automatic WCAG Contrast Validation Panel */}
        {contrastWarnings.length > 0 ? (
          <div className="rounded-2xl p-4 bg-amber-500/10 border border-amber-500/30 space-y-2.5">
            <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <p className="text-xs font-bold">
                Readability Warning ({contrastWarnings.length}{' '}
                {contrastWarnings.length === 1 ? 'pair has' : 'pairs have'} low contrast)
              </p>
            </div>
            <p className="text-[11px] text-[var(--vibe-text-muted)]">
              Text should have at least a 4.5:1 contrast ratio. Your chosen colors are kept as-is, or
              tap a recommended accessible fix below:
            </p>
            <div className="space-y-1.5">
              {contrastWarnings.map((w) => (
                <div
                  key={w.id}
                  className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-[var(--vibe-surface)] border border-[var(--vibe-border)] text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold">{w.label}</p>
                    <p className="text-[11px] text-amber-600 dark:text-amber-400 tabular-nums">
                      Contrast {w.ratio}:1 (recommended ≥ {w.minRatio}:1)
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => updateCustomToken(w.fgKey, w.suggestedFg)}
                    className="px-3 py-1.5 rounded-lg text-[11px] font-semibold border border-[var(--vibe-border)] hover:bg-[var(--vibe-surface-elevated)] flex items-center gap-1.5 cursor-pointer"
                  >
                    <span
                      className="w-3 h-3 rounded-full border border-black/20"
                      style={{ backgroundColor: w.suggestedFg }}
                    />
                    Use suggested ({w.suggestedFg})
                  </button>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="rounded-2xl px-4 py-3 bg-emerald-500/10 border border-emerald-500/25 flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400 font-medium">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>All text, bubble, button, and input pairs pass WCAG AA contrast standards.</span>
          </div>
        )}

        {/* Grouped 16+ Color Token Pickers */}
        <div className="space-y-5">
          {CUSTOM_TOKEN_GROUPS.map((group) => (
            <div key={group.title} className="space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--vibe-text-muted)]">
                {group.title}
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {group.items.map(({ key, label }) => {
                  const val = (activeEditTokens[key] as string) || '#2563eb';
                  return (
                    <label
                      key={key}
                      className="flex items-center justify-between gap-2 p-3 rounded-2xl border border-[var(--vibe-border)] bg-[var(--vibe-app-bg)] cursor-pointer"
                    >
                      <div className="min-w-0">
                        <span className="text-xs font-semibold block truncate">{label}</span>
                        <span className="text-[10px] font-mono text-[var(--vibe-text-muted)] uppercase">
                          {val}
                        </span>
                      </div>
                      <input
                        type="color"
                        value={/^#[0-9a-fA-F]{6}$/.test(val) ? val : '#2563eb'}
                        onChange={(e) => updateCustomToken(key, e.target.value)}
                        className="w-8 h-8 rounded-lg border-0 bg-transparent cursor-pointer shrink-0"
                      />
                    </label>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {/* Chat Wallpaper Picker */}
        <div>
          <p className="text-xs font-semibold mb-2.5">Custom Chat Wallpaper</p>
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-2.5">
            {WALLPAPER_PRESETS.map((wp) => {
              const selected = (customDraft.wallpaper || '') === wp.url;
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
                      loading="lazy"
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
