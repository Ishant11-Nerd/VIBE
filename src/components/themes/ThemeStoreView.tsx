import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BookmarkPlus,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Heart,
  Image as ImageIcon,
  MessageCircle,
  Monitor,
  Moon,
  Palette,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Save,
  Search,
  Send,
  ShieldCheck,
  Sliders,
  Sparkles,
  Sun,
  Trash2,
  Type,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { useVibe } from '../../context/VibeContext';
import { compressImage, uploadMediaToStorage, useResolvedMediaUrl } from '../../lib/media';
import {
  applyAllContrastFixesForMode,
  auditCustomThemeContrast,
  DEFAULT_CUSTOM_DARK_TOKENS,
  DEFAULT_CUSTOM_LIGHT_TOKENS,
  DEFAULT_CUSTOM_THEME,
  DEFAULT_TYPOGRAPHY,
  extractCustomTokensForMode,
  FONT_OPTIONS,
  FONT_SIZE_OPTIONS,
  resetCustomThemeForMode,
  resetSingleCustomTokenForMode,
  resolveTypography,
  seedCustomThemeFromPreset,
  updateCustomThemeTokenForMode,
  VIBE_THEMES,
} from '../../lib/themes';
import { updatePrivateSettings } from '../../lib/vibeService';
import {
  ColorMode,
  CustomColorPalette,
  CustomThemeConfig,
  CustomThemeTokens,
  FontFamilyId,
  FontSizeScale,
  FontWeightOption,
  ResolvedColorMode,
  SavedCustomTheme,
  ThemeId,
  TypographyConfig,
} from '../../types/vibe';
import { ColorPickerControl } from './ColorPickerControl';
import { THEME_DECOR_META, ThemeDecorations } from './ThemeDecorations';

type StudioTab = 'presets' | 'editor' | 'typography';
type EditorCategory = 'essential' | 'global' | 'interactive' | 'messaging' | 'wallpaper';

interface TokenDescriptor {
  key: keyof CustomThemeTokens;
  label: string;
  description: string;
  supportsAlpha?: boolean;
}

const GLOBAL_TOKEN_FIELDS: TokenDescriptor[] = [
  { key: 'appBg', label: 'Main App Background', description: 'Root canvas across all screens' },
  { key: 'secondaryBg', label: 'Secondary Background', description: 'Subtle alternate section backdrop' },
  { key: 'surface', label: 'Primary Surface', description: 'Panels, sheets, and chat lists' },
  { key: 'surfaceElevated', label: 'Elevated Surface', description: 'Hover states, segmented bars, chips' },
  { key: 'cardBg', label: 'Cards & List Rows', description: 'Chat rows, memory cards, settings cards' },
  { key: 'headerBg', label: 'Header & Toolbar', description: 'Top bars across Chats, Memories & Friends' },
  { key: 'headerText', label: 'Header Text', description: 'Titles & greeting text in top headers' },
  { key: 'navBg', label: 'Bottom Navigation', description: 'Mobile bottom tab bar background' },
  { key: 'sidebarBg', label: 'Desktop Sidebar', description: 'Left navigation rail on larger screens' },
  { key: 'navActiveColor', label: 'Selected Nav Item', description: 'Active tab icon and label color' },
  { key: 'navInactiveColor', label: 'Unselected Nav Item', description: 'Inactive tab icon and label color' },
  { key: 'searchBg', label: 'Search Bar', description: 'Conversation & memory search inputs' },
  { key: 'dialogBg', label: 'Dialogs & Popups', description: 'Modals, bottom sheets, and popovers' },
  { key: 'border', label: 'Borders & Dividers', description: 'Card outlines and section dividers', supportsAlpha: true },
  { key: 'scrollbarThumb', label: 'Scrollbar Thumb', description: 'Scroll handle color where supported', supportsAlpha: true },
];

const INTERACTIVE_TOKEN_FIELDS: TokenDescriptor[] = [
  { key: 'accent', label: 'Brand Accent', description: 'Highlights, active rings & badges' },
  { key: 'accentText', label: 'Accent Text', description: 'Text placed over accent backgrounds' },
  { key: 'buttonBg', label: 'Primary Buttons', description: 'Main call-to-action buttons' },
  { key: 'buttonText', label: 'Primary Button Text', description: 'Labels inside primary buttons' },
  { key: 'fabBg', label: 'Floating Action Button', description: 'Floating create & jump actions' },
  { key: 'fabText', label: 'FAB Icon & Text', description: 'Icon color on floating buttons' },
  { key: 'iconColor', label: 'Icons', description: 'Toolbar, search, and utility icons' },
  { key: 'text', label: 'Primary Text', description: 'Headings, names, and body copy' },
  { key: 'textMuted', label: 'Secondary / Muted Text', description: 'Subtitles, helper notes & metadata' },
  { key: 'inputBg', label: 'Input Fields', description: 'Text boxes and form inputs' },
  { key: 'inputText', label: 'Input Text', description: 'Typed text inside input fields' },
];

const MESSAGING_TOKEN_FIELDS: TokenDescriptor[] = [
  { key: 'chatBg', label: 'Chat Canvas Background', description: 'Base background behind messages' },
  { key: 'bubbleMe', label: 'Sent Message Bubble', description: 'Your outgoing message bubble' },
  { key: 'bubbleMeText', label: 'Sent Message Text', description: 'Text inside your sent messages' },
  { key: 'bubbleThem', label: 'Received Message Bubble', description: 'Incoming friend message bubble' },
  { key: 'bubbleThemText', label: 'Received Message Text', description: 'Text inside received messages' },
  { key: 'timestampColor', label: 'Message Timestamps', description: 'Time labels inside bubbles' },
  { key: 'replyBg', label: 'Reply Preview Background', description: 'Quoted reply container', supportsAlpha: true },
  { key: 'replyBorder', label: 'Reply Preview Accent', description: 'Reply highlight marker' },
  { key: 'reactionBg', label: 'Reaction Chips', description: 'Emoji reaction container background' },
  { key: 'voiceBg', label: 'Voice Message Player', description: 'Voice note card background', supportsAlpha: true },
  { key: 'voiceWaveColor', label: 'Audio Waveform', description: 'Active waveform & playback accent' },
  { key: 'mediaBg', label: 'Image / Media Container', description: 'Photo & video framing backdrop', supportsAlpha: true },
  { key: 'fileCardBg', label: 'File Attachment Card', description: 'Document attachment background', supportsAlpha: true },
  { key: 'composerBg', label: 'Message Composer Bar', description: 'Bottom input bar in active chats' },
  { key: 'sendBtnBg', label: 'Send Button', description: 'Send action button fill' },
  { key: 'sendBtnText', label: 'Send Button Icon', description: 'Send icon foreground color' },
  { key: 'typingColor', label: 'Typing Indicator', description: 'Live typing status & dots color' },
  { key: 'readReceiptColor', label: 'Read Receipts', description: 'Double-check seen icon color' },
];

const ESSENTIAL_TOKEN_FIELDS: TokenDescriptor[] = [
  { key: 'appBg', label: 'Main App Background', description: 'Root canvas across all screens' },
  { key: 'surface', label: 'Primary Surface', description: 'Panels, sheets, and chat lists' },
  { key: 'cardBg', label: 'Cards & List Rows', description: 'Chat rows, memory cards & settings' },
  { key: 'accent', label: 'Brand Accent', description: 'Highlights, active rings & links' },
  { key: 'buttonBg', label: 'Primary Buttons', description: 'Main call-to-action button fill' },
  { key: 'text', label: 'Primary Text', description: 'Headings, names, and body copy' },
  { key: 'textMuted', label: 'Secondary Text', description: 'Subtitles, timestamps & metadata' },
  { key: 'chatBg', label: 'Chat Background', description: 'Base background behind messages' },
  { key: 'bubbleMe', label: 'Sent Message Bubble', description: 'Your outgoing message bubble' },
  { key: 'bubbleThem', label: 'Received Message Bubble', description: 'Incoming friend message bubble' },
];

const DEFAULT_PALETTES: CustomColorPalette[] = [
  { id: 'pal_midnight', name: 'Midnight', colors: ['#0b0f19', '#1e293b', '#3b82f6', '#38bdf8', '#f8fafc'] },
  { id: 'pal_rose', name: 'Blush', colors: ['#180910', '#e11d48', '#fb7185', '#ffe4e6', '#fff7f9'] },
  { id: 'pal_forest', name: 'Botanical', colors: ['#08140d', '#15803d', '#4ade80', '#dcfce7', '#f3faf5'] },
];

interface ThemeStoreViewProps {
  onBack?: () => void;
}

export const ThemeStoreView: React.FC<ThemeStoreViewProps> = ({ onBack }) => {
  const { profile, settings, activeThemeId, colorMode, resolvedColorMode, setColorMode, notify } =
    useVibe();

  const [studioTab, setStudioTab] = useState<StudioTab>('presets');
  const [editorCategory, setEditorCategory] = useState<EditorCategory>('essential');
  const [editingMode, setEditingMode] = useState<ResolvedColorMode>(resolvedColorMode);
  const [uploadingWallpaper, setUploadingWallpaper] = useState(false);
  const [tokenSearch, setTokenSearch] = useState('');
  const [contrastExpanded, setContrastExpanded] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);

  // Saved Custom Theme Library state
  const [newThemeName, setNewThemeName] = useState('');
  const [renamingThemeId, setRenamingThemeId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [newPaletteName, setNewPaletteName] = useState('');
  const importFileRef = useRef<HTMLInputElement | null>(null);

  const [customDraft, setCustomDraft] = useState<CustomThemeConfig>(
    settings?.customTheme || DEFAULT_CUSTOM_THEME
  );
  const lastSyncedCustomJsonRef = useRef<string>(
    JSON.stringify(settings?.customTheme || DEFAULT_CUSTOM_THEME)
  );
  const [typoDraft, setTypoDraft] = useState<TypographyConfig>(() =>
    resolveTypography(settings?.typography, settings?.fontFamily, settings?.fontSize)
  );

  // Sync external customTheme updates ONLY when the customTheme payload itself changed
  // and the user doesn't have uncommitted local edits (prevents recentColors writes from wiping edits).
  useEffect(() => {
    if (!settings?.customTheme) return;
    const serialized = JSON.stringify(settings.customTheme);
    if (serialized !== lastSyncedCustomJsonRef.current) {
      lastSyncedCustomJsonRef.current = serialized;
      if (!hasUnsavedChanges) {
        setCustomDraft(settings.customTheme);
      }
    }
  }, [settings?.customTheme, hasUnsavedChanges]);

  useEffect(() => {
    setTypoDraft(resolveTypography(settings?.typography, settings?.fontFamily, settings?.fontSize));
  }, [settings?.typography, settings?.fontFamily, settings?.fontSize]);

  useEffect(() => {
    setEditingMode(resolvedColorMode);
  }, [resolvedColorMode]);

  const homeEffectsEnabled = settings?.homeEffectsEnabled !== false;
  const savedThemes: SavedCustomTheme[] = settings?.savedThemes || [];
  const recentColors: string[] = settings?.recentColors || ['#2563eb', '#e11d48', '#10b981', '#7c3aed', '#f59e0b'];
  const savedPalettes: CustomColorPalette[] =
    settings?.savedPalettes && settings.savedPalettes.length > 0
      ? settings.savedPalettes
      : DEFAULT_PALETTES;

  const activeTokens = useMemo(
    () => extractCustomTokensForMode(customDraft, editingMode),
    [customDraft, editingMode]
  );

  const resolvedDraftWallpaper = useResolvedMediaUrl(customDraft.wallpaper || '');

  const defaultTokensForEditMode =
    editingMode === 'dark' ? DEFAULT_CUSTOM_DARK_TOKENS : DEFAULT_CUSTOM_LIGHT_TOKENS;

  const contrastWarnings = useMemo(() => auditCustomThemeContrast(activeTokens), [activeTokens]);

  // Persist helper
  const saveSettingsPatch = async (patch: Record<string, unknown>) => {
    if (!profile) return;
    await updatePrivateSettings(profile.uid, patch);
  };

  const applyTheme = async (themeId: ThemeId) => {
    if (!profile) return;
    try {
      localStorage.setItem('vibe_theme_id', themeId);
    } catch {
      // ignore
    }
    await saveSettingsPatch({ activeThemeId: themeId });
    notify(`Applied ${VIBE_THEMES.find((t) => t.id === themeId)?.name || 'Theme'}`, 'success');
  };

  const handleModeChange = async (next: ColorMode) => {
    await setColorMode(next);
    if (next === 'light' || next === 'dark') {
      setEditingMode(next);
    }
    notify(
      next === 'system'
        ? 'Theme mode set to System Default'
        : `Switched to ${next === 'dark' ? 'Dark' : 'Light'} Mode`
    );
  };

  const recordRecentColor = (hex: string) => {
    const clean = hex.toLowerCase();
    const nextRecent = [clean, ...recentColors.filter((c) => c.toLowerCase() !== clean)].slice(0, 14);
    void saveSettingsPatch({ recentColors: nextRecent });
  };

  const handleUpdateToken = (key: keyof CustomThemeTokens, value: string) => {
    setHasUnsavedChanges(true);
    setCustomDraft((prev) => updateCustomThemeTokenForMode(prev, editingMode, key, value));
  };

  const handleResetSingleToken = (key: keyof CustomThemeTokens) => {
    setHasUnsavedChanges(true);
    setCustomDraft((prev) => resetSingleCustomTokenForMode(prev, editingMode, key));
  };

  const handleSeedFromPreset = (presetId: ThemeId) => {
    setHasUnsavedChanges(true);
    setCustomDraft((prev) => seedCustomThemeFromPreset(presetId, prev, editingMode));
    const presetName = VIBE_THEMES.find((t) => t.id === presetId)?.name || 'Preset';
    notify(`Loaded ${presetName} (${editingMode === 'dark' ? 'Dark' : 'Light'}) into editor`);
  };

  const handleFixAllContrast = () => {
    setHasUnsavedChanges(true);
    setCustomDraft((prev) => applyAllContrastFixesForMode(prev, editingMode));
    setContrastExpanded(false);
    notify('Adjusted text colors for crisp readability', 'success');
  };

  const handleDiscardDraft = () => {
    setCustomDraft(settings?.customTheme || DEFAULT_CUSTOM_THEME);
    setHasUnsavedChanges(false);
    notify('Reverted unsaved editor changes');
  };

  const handleSaveCustomThemeLive = async () => {
    if (!profile) return;
    try {
      localStorage.setItem('vibe_theme_id', 'custom');
      localStorage.setItem('vibe_custom_theme', JSON.stringify(customDraft));
    } catch {
      // ignore
    }
    lastSyncedCustomJsonRef.current = JSON.stringify(customDraft);
    setHasUnsavedChanges(false);
    await saveSettingsPatch({
      activeThemeId: 'custom',
      customTheme: customDraft,
    });
    notify('Custom theme applied across VIBE', 'success');
  };

  const handleResetCustomMode = async () => {
    const reset = resetCustomThemeForMode(customDraft, editingMode);
    setCustomDraft(reset);
    if (activeThemeId === 'custom') {
      lastSyncedCustomJsonRef.current = JSON.stringify(reset);
      setHasUnsavedChanges(false);
      await saveSettingsPatch({ customTheme: reset });
    } else {
      setHasUnsavedChanges(true);
    }
    notify(`Reset ${editingMode === 'dark' ? 'Dark' : 'Light'} custom colors to defaults`);
  };

  const handleResetAllCustom = async () => {
    setCustomDraft(DEFAULT_CUSTOM_THEME);
    if (activeThemeId === 'custom') {
      lastSyncedCustomJsonRef.current = JSON.stringify(DEFAULT_CUSTOM_THEME);
      setHasUnsavedChanges(false);
      await saveSettingsPatch({ customTheme: DEFAULT_CUSTOM_THEME });
    } else {
      setHasUnsavedChanges(true);
    }
    notify('Reset entire Custom Studio to defaults');
  };

  // Custom Theme Library CRUD (Save, Apply, Duplicate, Rename, Delete, Export JSON, Import JSON)
  const handleSaveToLibrary = async () => {
    if (!profile) return;
    const trimmed = newThemeName.trim() || `My Theme ${savedThemes.length + 1}`;
    const entry: SavedCustomTheme = {
      id: `ct_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: trimmed.slice(0, 48),
      createdAt: Date.now(),
      updatedAt: Date.now(),
      config: customDraft,
    };
    const nextList = [entry, ...savedThemes].slice(0, 20);
    setNewThemeName('');
    lastSyncedCustomJsonRef.current = JSON.stringify(customDraft);
    setHasUnsavedChanges(false);
    await saveSettingsPatch({
      activeThemeId: 'custom',
      customTheme: customDraft,
      savedThemes: nextList,
      activeCustomThemeId: entry.id,
    });
    notify(`Saved "${entry.name}" to your theme library`, 'success');
  };

  const handleApplySavedTheme = async (saved: SavedCustomTheme) => {
    setCustomDraft(saved.config);
    lastSyncedCustomJsonRef.current = JSON.stringify(saved.config);
    setHasUnsavedChanges(false);
    try {
      localStorage.setItem('vibe_theme_id', 'custom');
      localStorage.setItem('vibe_custom_theme', JSON.stringify(saved.config));
    } catch {
      // ignore
    }
    await saveSettingsPatch({
      activeThemeId: 'custom',
      customTheme: saved.config,
      activeCustomThemeId: saved.id,
    });
    notify(`Applied "${saved.name}"`, 'success');
  };

  const handleDuplicateSavedTheme = async (saved: SavedCustomTheme) => {
    const copy: SavedCustomTheme = {
      id: `ct_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: `${saved.name} Copy`.slice(0, 48),
      createdAt: Date.now(),
      updatedAt: Date.now(),
      config: JSON.parse(JSON.stringify(saved.config)) as CustomThemeConfig,
    };
    const nextList = [copy, ...savedThemes].slice(0, 20);
    await saveSettingsPatch({ savedThemes: nextList });
    notify(`Duplicated "${saved.name}"`, 'success');
  };

  const handleCommitRename = async (themeId: string) => {
    const clean = renameDraft.trim().slice(0, 48);
    setRenamingThemeId(null);
    if (!clean) return;
    const nextList = savedThemes.map((t) =>
      t.id === themeId ? { ...t, name: clean, updatedAt: Date.now() } : t
    );
    await saveSettingsPatch({ savedThemes: nextList });
    notify('Theme renamed', 'success');
  };

  const handleDeleteSavedTheme = async (themeId: string) => {
    const nextList = savedThemes.filter((t) => t.id !== themeId);
    await saveSettingsPatch({
      savedThemes: nextList,
      ...(settings?.activeCustomThemeId === themeId ? { activeCustomThemeId: '' } : {}),
    });
    notify('Custom theme deleted');
  };

  const handleExportThemeJson = (targetConfig: CustomThemeConfig, name = 'vibe-custom-theme') => {
    const payload = {
      schema: 'vibe-theme-v2',
      name,
      exportedAt: new Date().toISOString(),
      config: targetConfig,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${name.toLowerCase().replace(/[^a-z0-9-_]+/g, '-')}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify('Exported theme JSON', 'success');
  };

  const handleImportThemeJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as { name?: string; config?: Partial<CustomThemeConfig> };
      const rawCfg = parsed.config || (parsed as unknown as Partial<CustomThemeConfig>);
      if (!rawCfg || typeof rawCfg !== 'object') {
        throw new Error('Invalid theme file');
      }
      const merged: CustomThemeConfig = {
        ...DEFAULT_CUSTOM_THEME,
        ...rawCfg,
        lightOverrides: {
          ...DEFAULT_CUSTOM_LIGHT_TOKENS,
          ...(rawCfg.lightOverrides || {}),
        },
        darkOverrides: {
          ...DEFAULT_CUSTOM_DARK_TOKENS,
          ...(rawCfg.darkOverrides || {}),
        },
      };
      setCustomDraft(merged);
      const imported: SavedCustomTheme = {
        id: `ct_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: (parsed.name || file.name.replace(/\.json$/i, '') || 'Imported Theme').slice(0, 48),
        createdAt: Date.now(),
        updatedAt: Date.now(),
        config: merged,
      };
      await saveSettingsPatch({
        activeThemeId: 'custom',
        customTheme: merged,
        savedThemes: [imported, ...savedThemes].slice(0, 20),
        activeCustomThemeId: imported.id,
      });
      notify(`Imported "${imported.name}"`, 'success');
    } catch {
      notify('Could not import theme JSON — check the file format.', 'error');
    }
  };

  const handleSaveCurrentPalette = async () => {
    const name = newPaletteName.trim() || `Palette ${savedPalettes.length + 1}`;
    const colors = [
      activeTokens.appBg,
      activeTokens.surface,
      activeTokens.accent,
      activeTokens.bubbleMe,
      activeTokens.text,
    ];
    const next: CustomColorPalette[] = [
      { id: `pal_${Date.now()}`, name: name.slice(0, 24), colors },
      ...savedPalettes,
    ].slice(0, 12);
    setNewPaletteName('');
    await saveSettingsPatch({ savedPalettes: next });
    notify(`Saved palette "${name}"`, 'success');
  };

  const handleWallpaperUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !profile) return;
    setUploadingWallpaper(true);
    try {
      const compressed = await compressImage(file, 1600, 0.8);
      const url = await uploadMediaToStorage(
        compressed,
        `avatars/${profile.uid}/wallpaper_${Date.now()}.jpg`,
        'image/jpeg'
      );
      const next = { ...customDraft, wallpaper: url };
      setCustomDraft(next);
      lastSyncedCustomJsonRef.current = JSON.stringify(next);
      setHasUnsavedChanges(false);
      await saveSettingsPatch({ activeThemeId: 'custom', customTheme: next });
      notify('Custom wallpaper applied', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Wallpaper upload failed.', 'error');
    } finally {
      setUploadingWallpaper(false);
    }
  };

  // Typography commit helper
  const updateTypography = async (patch: Partial<TypographyConfig>, toastLabel?: string) => {
    const next: TypographyConfig = { ...typoDraft, ...patch };
    setTypoDraft(next);
    try {
      localStorage.setItem('vibe_typography', JSON.stringify(next));
      localStorage.setItem('vibe_font_family', next.bodyFont);
      localStorage.setItem('vibe_font_size', next.fontSizePreset);
    } catch {
      // ignore
    }
    await saveSettingsPatch({
      typography: next,
      fontFamily: next.bodyFont,
      fontSize: next.fontSizePreset,
    });
    if (toastLabel) notify(toastLabel, 'success');
  };

  const handleFontSizePreset = (preset: FontSizeScale) => {
    const meta = FONT_SIZE_OPTIONS.find((f) => f.id === preset) || FONT_SIZE_OPTIONS[1];
    void updateTypography({ fontSizePreset: preset, baseScale: meta.scalePct }, `Text size: ${meta.label}`);
  };

  const handleResetTypography = () => {
    void updateTypography(DEFAULT_TYPOGRAPHY, 'Typography reset to defaults');
  };

  const allTokenFields = useMemo(
    () => [...GLOBAL_TOKEN_FIELDS, ...INTERACTIVE_TOKEN_FIELDS, ...MESSAGING_TOKEN_FIELDS],
    []
  );

  const currentFields = useMemo(() => {
    const q = tokenSearch.trim().toLowerCase();
    if (q) {
      return allTokenFields.filter(
        (f) =>
          f.label.toLowerCase().includes(q) ||
          f.description.toLowerCase().includes(q) ||
          f.key.toLowerCase().includes(q)
      );
    }
    if (editorCategory === 'essential') return ESSENTIAL_TOKEN_FIELDS;
    if (editorCategory === 'global') return GLOBAL_TOKEN_FIELDS;
    if (editorCategory === 'interactive') return INTERACTIVE_TOKEN_FIELDS;
    return MESSAGING_TOKEN_FIELDS;
  }, [allTokenFields, editorCategory, tokenSearch]);

  const activeBodyFontCss =
    FONT_OPTIONS.find((f) => f.id === typoDraft.bodyFont)?.css || FONT_OPTIONS[0].css;
  const activeHeadingFontCss =
    FONT_OPTIONS.find((f) => f.id === typoDraft.headingFont)?.displayCss || FONT_OPTIONS[0].displayCss;
  const activeMsgFontCss =
    FONT_OPTIONS.find((f) => f.id === typoDraft.messageFont)?.css || FONT_OPTIONS[0].css;

  return (
    <div className="h-full overflow-y-auto px-4 sm:px-6 lg:px-8 py-5 pb-28 lg:pb-10">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Studio Header & Global Mode Switcher */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="w-10 h-10 rounded-xl border border-[var(--vibe-border)] bg-[var(--vibe-surface)] hover:bg-[var(--vibe-surface-elevated)] flex items-center justify-center shrink-0 cursor-pointer"
                aria-label="Back to Settings"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <div>
              <h1 className="text-2xl font-extrabold font-display tracking-tight">
                Theme &amp; Typography Studio
              </h1>
              <p className="text-xs text-[var(--vibe-text-muted)] mt-1">
                Customize every surface, bubble, icon, and font independently for Light and Dark modes.
              </p>
            </div>
          </div>

          {/* 3-way Global Mode Selector */}
          <div className="inline-flex items-center gap-1 p-1 rounded-2xl bg-[var(--vibe-surface)] border border-[var(--vibe-border)] self-start">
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
                  className={`h-9 px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                    active
                      ? 'shadow-xs'
                      : 'text-[var(--vibe-text-muted)] hover:text-[var(--vibe-text)]'
                  }`}
                  style={
                    active
                      ? {
                          backgroundColor: 'var(--vibe-accent)',
                          color: 'var(--vibe-accent-text)',
                        }
                      : undefined
                  }
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Primary Studio Section Tabs */}
        <div className="flex items-center gap-1.5 p-1.5 rounded-2xl bg-[var(--vibe-surface)] border border-[var(--vibe-border)] overflow-x-auto no-scrollbar">
          {(
            [
              { id: 'presets', label: 'Themes & Library', Icon: Sparkles },
              { id: 'editor', label: 'Custom Theme Editor', Icon: Palette },
              { id: 'typography', label: 'Typography Studio', Icon: Type },
            ] as const
          ).map(({ id, label, Icon }) => {
            const active = studioTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setStudioTab(id)}
                className={`flex-1 min-w-[140px] h-10 px-3.5 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap ${
                  active
                    ? 'shadow-xs'
                    : 'text-[var(--vibe-text-muted)] hover:text-[var(--vibe-text)]'
                }`}
                style={
                  active
                    ? { backgroundColor: 'var(--vibe-accent)', color: 'var(--vibe-accent-text)' }
                    : undefined
                }
              >
                <Icon className="w-4 h-4" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        {/* ================================================================= */}
        {/* TAB 1: PRESETS & SAVED CUSTOM THEME LIBRARY                       */}
        {/* ================================================================= */}
        {studioTab === 'presets' && (
          <div className="space-y-6">
            {/* Ambient Homescreen Art Toggle */}
            <div className="rounded-2xl p-4 bg-[var(--vibe-surface)] border border-[var(--vibe-border)] flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold">Ambient Homescreen Art &amp; Motion</p>
                <p className="text-[11px] text-[var(--vibe-text-muted)]">
                  Subtle petals, starlight, ripples, and theme glow on the Chats screen.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  void saveSettingsPatch({ homeEffectsEnabled: !homeEffectsEnabled })
                }
                className={`h-9 px-3.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                  homeEffectsEnabled
                    ? 'border-[var(--vibe-accent)] bg-[var(--vibe-accent-soft)]'
                    : 'border-[var(--vibe-border)] text-[var(--vibe-text-muted)]'
                }`}
              >
                {homeEffectsEnabled ? 'Enabled' : 'Disabled'}
              </button>
            </div>

            {/* Saved Custom Themes Library */}
            <section className="rounded-3xl p-5 bg-[var(--vibe-surface)] border border-[var(--vibe-border)] space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold font-display">Your Saved Custom Themes</h2>
                  <p className="text-xs text-[var(--vibe-text-muted)]">
                    Save, duplicate, rename, import, or export your own color creations.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => importFileRef.current?.click()}
                    className="h-9 px-3 rounded-xl border border-[var(--vibe-border)] text-xs font-semibold flex items-center gap-1.5 hover:bg-[var(--vibe-surface-elevated)] cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Import JSON</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExportThemeJson(customDraft, 'vibe-custom-theme')}
                    className="h-9 px-3 rounded-xl border border-[var(--vibe-border)] text-xs font-semibold flex items-center gap-1.5 hover:bg-[var(--vibe-surface-elevated)] cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export JSON</span>
                  </button>
                  <input
                    ref={importFileRef}
                    type="file"
                    accept="application/json,.json"
                    className="hidden"
                    onChange={(e) => void handleImportThemeJson(e)}
                  />
                </div>
              </div>

              {savedThemes.length === 0 ? (
                <div className="rounded-2xl p-5 bg-[var(--vibe-app-bg)] border border-dashed border-[var(--vibe-border)] text-center">
                  <p className="text-xs font-semibold">No saved custom themes yet</p>
                  <p className="text-[11px] text-[var(--vibe-text-muted)] mt-1">
                    Open Custom Theme Editor to craft your colors and save named themes here.
                  </p>
                  <button
                    type="button"
                    onClick={() => setStudioTab('editor')}
                    className="mt-3 h-9 px-4 rounded-xl text-xs font-semibold cursor-pointer"
                    style={{
                      backgroundColor: 'var(--vibe-button-bg)',
                      color: 'var(--vibe-button-text)',
                    }}
                  >
                    Open Custom Theme Editor
                  </button>
                </div>
              ) : (
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {savedThemes.map((st) => {
                    const lt = extractCustomTokensForMode(st.config, 'light');
                    const dk = extractCustomTokensForMode(st.config, 'dark');
                    const isCurrent =
                      activeThemeId === 'custom' && settings?.activeCustomThemeId === st.id;
                    return (
                      <div
                        key={st.id}
                        className={`rounded-2xl p-3.5 border transition flex flex-col justify-between gap-3 ${
                          isCurrent
                            ? 'border-[var(--vibe-accent)] bg-[var(--vibe-accent-soft)]'
                            : 'border-[var(--vibe-border)] bg-[var(--vibe-app-bg)]/75'
                        }`}
                      >
                        <div className="space-y-2">
                          <div className="grid grid-cols-2 gap-1.5 h-12 rounded-xl overflow-hidden border border-[var(--vibe-border)]">
                            <div
                              className="p-1.5 flex items-end justify-between"
                              style={{ backgroundColor: lt.chatBg }}
                            >
                              <span className="w-6 h-2.5 rounded-full" style={{ backgroundColor: lt.bubbleThem }} />
                              <span className="w-7 h-2.5 rounded-full" style={{ backgroundColor: lt.bubbleMe }} />
                            </div>
                            <div
                              className="p-1.5 flex items-end justify-between"
                              style={{ backgroundColor: dk.chatBg }}
                            >
                              <span className="w-6 h-2.5 rounded-full" style={{ backgroundColor: dk.bubbleThem }} />
                              <span className="w-7 h-2.5 rounded-full" style={{ backgroundColor: dk.bubbleMe }} />
                            </div>
                          </div>

                          {renamingThemeId === st.id ? (
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                autoFocus
                                value={renameDraft}
                                onChange={(e) => setRenameDraft(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') void handleCommitRename(st.id);
                                  if (e.key === 'Escape') setRenamingThemeId(null);
                                }}
                                maxLength={48}
                                className="flex-1 h-8 px-2 rounded-lg border border-[var(--vibe-accent)] bg-[var(--vibe-surface)] text-xs"
                              />
                              <button
                                type="button"
                                onClick={() => void handleCommitRename(st.id)}
                                className="h-8 px-2.5 rounded-lg text-xs font-semibold cursor-pointer"
                                style={{
                                  backgroundColor: 'var(--vibe-accent)',
                                  color: 'var(--vibe-accent-text)',
                                }}
                              >
                                Save
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-xs font-bold truncate">{st.name}</p>
                              {isCurrent && (
                                <span
                                  className="text-[10px] font-bold shrink-0"
                                  style={{ color: 'var(--vibe-accent)' }}
                                >
                                  Active
                                </span>
                              )}
                            </div>
                          )}
                        </div>

                        <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-[var(--vibe-border)]/70">
                          <button
                            type="button"
                            onClick={() => void handleApplySavedTheme(st)}
                            className="h-8 px-2.5 rounded-lg text-[11px] font-semibold cursor-pointer"
                            style={{
                              backgroundColor: 'var(--vibe-button-bg)',
                              color: 'var(--vibe-button-text)',
                            }}
                          >
                            Apply
                          </button>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setRenamingThemeId(st.id);
                                setRenameDraft(st.name);
                              }}
                              className="w-7 h-7 rounded-lg hover:bg-[var(--vibe-surface-elevated)] flex items-center justify-center cursor-pointer"
                              title="Rename theme"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDuplicateSavedTheme(st)}
                              className="w-7 h-7 rounded-lg hover:bg-[var(--vibe-surface-elevated)] flex items-center justify-center cursor-pointer"
                              title="Duplicate theme"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleExportThemeJson(st.config, st.name)}
                              className="w-7 h-7 rounded-lg hover:bg-[var(--vibe-surface-elevated)] flex items-center justify-center cursor-pointer"
                              title="Export JSON"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteSavedTheme(st.id)}
                              className="w-7 h-7 rounded-lg text-rose-500 hover:bg-rose-500/10 flex items-center justify-center cursor-pointer"
                              title="Delete custom theme"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* 10 Curated Preset Themes Grid */}
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {VIBE_THEMES.map((theme) => {
                const pal = resolvedColorMode === 'dark' ? theme.dark : theme.light;
                const decor = THEME_DECOR_META[theme.id] || THEME_DECOR_META.default;
                const isActive = activeThemeId === theme.id;

                return (
                  <button
                    key={theme.id}
                    type="button"
                    onClick={() => {
                      if (theme.id === 'custom') {
                        setStudioTab('editor');
                        void applyTheme('custom');
                      } else {
                        void applyTheme(theme.id);
                      }
                    }}
                    className={`group text-left rounded-3xl overflow-hidden border transition hover:-translate-y-0.5 cursor-pointer ${
                      isActive
                        ? 'border-[var(--vibe-accent)] ring-2 ring-[var(--vibe-accent)]/30'
                        : 'border-[var(--vibe-border)] hover:border-[var(--vibe-accent)]/50'
                    }`}
                    style={{ backgroundColor: 'var(--vibe-surface)' }}
                  >
                    <div
                      className="relative h-36 p-3.5 flex flex-col justify-between overflow-hidden"
                      style={{ backgroundColor: pal.chatBg }}
                    >
                      {pal.wallpaper && (
                        <div
                          className="absolute inset-0 bg-cover bg-center"
                          style={{
                            backgroundImage: `url(${pal.wallpaper})`,
                            opacity: pal.wallpaperOpacity ?? 0.35,
                          }}
                        />
                      )}
                      {pal.gradientBg && (
                        <div className="absolute inset-0" style={{ background: pal.gradientBg }} />
                      )}
                      <ThemeDecorations
                        themeId={theme.id}
                        mode={resolvedColorMode}
                        variant="preview"
                        floatingHeartsEnabled={theme.id === 'love'}
                        effectsEnabled={homeEffectsEnabled}
                      />

                      <div className="relative z-10 flex items-center justify-between">
                        <span
                          className="text-[11px] font-bold flex items-center gap-1"
                          style={{ color: pal.text }}
                        >
                          {theme.id === 'love' && (
                            <Heart className="w-3 h-3 text-rose-500 fill-rose-500" />
                          )}
                          {decor.decorLabel}
                        </span>
                        {isActive && (
                          <span
                            className="w-6 h-6 rounded-full flex items-center justify-center shadow"
                            style={{ backgroundColor: pal.accent, color: pal.accentText }}
                          >
                            <Check className="w-3.5 h-3.5" />
                          </span>
                        )}
                      </div>

                      <div className="relative z-10 space-y-1.5">
                        <div
                          className="w-3/5 px-2.5 py-1.5 rounded-xl rounded-bl-sm text-[11px] font-medium shadow-xs"
                          style={{ backgroundColor: pal.bubbleThem, color: pal.bubbleThemText }}
                        >
                          Love this vibe
                        </div>
                        <div
                          className="w-3/5 ml-auto px-2.5 py-1.5 rounded-xl rounded-br-sm text-[11px] font-medium shadow-xs"
                          style={{ backgroundColor: pal.bubbleMe, color: pal.bubbleMeText }}
                        >
                          Looks so clean!
                        </div>
                      </div>
                    </div>

                    <div className="p-4">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-sm font-bold font-display truncate">{theme.name}</h3>
                        <div className="flex items-center gap-1 shrink-0">
                          {theme.previewSwatches.map((sw, i) => (
                            <span
                              key={i}
                              className="w-3.5 h-3.5 rounded-full border border-black/10"
                              style={{ backgroundColor: sw }}
                            />
                          ))}
                        </div>
                      </div>
                      <p className="text-xs text-[var(--vibe-text-muted)] mt-1 line-clamp-2">
                        {theme.tagline}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* ================================================================= */}
        {/* TAB 2: COMPLETE CUSTOM THEME EDITOR                               */}
        {/* ================================================================= */}
        {studioTab === 'editor' && (
          <div className="space-y-5">
            {/* Independent Mode Switcher + Save / Reset Actions */}
            <div className="rounded-3xl p-4 sm:p-5 bg-[var(--vibe-surface)] border border-[var(--vibe-border)] space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold font-display">
                    Editing {editingMode === 'dark' ? 'Dark Mode' : 'Light Mode'} Palette
                  </h2>
                  <p className="text-xs text-[var(--vibe-text-muted)]">
                    Light and Dark customizations are stored separately so switching modes never erases your palette.
                  </p>
                </div>

                <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--vibe-surface-elevated)]">
                  <button
                    type="button"
                    onClick={() => setEditingMode('light')}
                    className={`h-8 px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition ${
                      editingMode === 'light'
                        ? 'bg-[var(--vibe-card-bg)] text-[var(--vibe-text)] shadow-xs'
                        : 'text-[var(--vibe-text-muted)]'
                    }`}
                  >
                    <Sun className="w-3.5 h-3.5" />
                    Light Colors
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingMode('dark')}
                    className={`h-8 px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition ${
                      editingMode === 'dark'
                        ? 'bg-[var(--vibe-card-bg)] text-[var(--vibe-text)] shadow-xs'
                        : 'text-[var(--vibe-text-muted)]'
                    }`}
                  >
                    <Moon className="w-3.5 h-3.5" />
                    Dark Colors
                  </button>
                </div>
              </div>

              {/* Live Multi-Screen Preview */}
              <div className="grid md:grid-cols-2 gap-3">
                {/* Preview 1: Home / Chats + Nav */}
                <div
                  className="rounded-2xl overflow-hidden border flex flex-col"
                  style={{
                    backgroundColor: activeTokens.appBg,
                    borderColor: activeTokens.border,
                    color: activeTokens.text,
                  }}
                >
                  <div
                    className="px-3.5 py-2.5 flex items-center justify-between border-b"
                    style={{
                      backgroundColor: activeTokens.headerBg,
                      color: activeTokens.headerText,
                      borderColor: activeTokens.border,
                    }}
                  >
                    <span className="text-xs font-extrabold font-display">Chats</span>
                    <span
                      className="px-2.5 py-1 rounded-lg text-[10px] font-bold"
                      style={{
                        backgroundColor: activeTokens.buttonBg,
                        color: activeTokens.buttonText,
                      }}
                    >
                      + New
                    </span>
                  </div>
                  <div className="p-3 space-y-2 flex-1">
                    <div
                      className="h-8 px-2.5 rounded-lg flex items-center gap-2 text-[11px]"
                      style={{
                        backgroundColor: activeTokens.searchBg,
                        color: activeTokens.inputText,
                      }}
                    >
                      <Search className="w-3.5 h-3.5" style={{ color: activeTokens.iconColor }} />
                      <span style={{ color: activeTokens.textMuted }}>Search chats...</span>
                    </div>
                    <div
                      className="p-2.5 rounded-xl border flex items-center justify-between"
                      style={{
                        backgroundColor: activeTokens.cardBg,
                        borderColor: activeTokens.border,
                      }}
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold truncate" style={{ color: activeTokens.text }}>
                          Maya Lin
                        </p>
                        <p className="text-[10px] truncate" style={{ color: activeTokens.textMuted }}>
                          See you tonight!
                        </p>
                      </div>
                      <span
                        className="w-5 h-5 rounded-full text-[10px] font-bold flex items-center justify-center shrink-0"
                        style={{
                          backgroundColor: activeTokens.accent,
                          color: activeTokens.accentText,
                        }}
                      >
                        2
                      </span>
                    </div>
                  </div>
                  <div
                    className="px-4 py-2 border-t flex items-center justify-around"
                    style={{
                      backgroundColor: activeTokens.navBg,
                      borderColor: activeTokens.border,
                    }}
                  >
                    <MessageCircle className="w-4 h-4" style={{ color: activeTokens.navActiveColor }} />
                    <Heart className="w-4 h-4" style={{ color: activeTokens.navInactiveColor }} />
                    <Sliders className="w-4 h-4" style={{ color: activeTokens.navInactiveColor }} />
                  </div>
                </div>

                {/* Preview 2: Active Chat Stream + Reply + Voice + Composer */}
                <div
                  className="rounded-2xl overflow-hidden border flex flex-col relative"
                  style={{
                    backgroundColor: activeTokens.chatBg,
                    borderColor: activeTokens.border,
                  }}
                >
                  {resolvedDraftWallpaper && (
                    <div
                      className="absolute inset-0 bg-cover bg-center pointer-events-none"
                      style={{
                        backgroundImage: `url(${resolvedDraftWallpaper})`,
                        opacity: customDraft.wallpaperOpacity ?? 0.32,
                      }}
                    />
                  )}
                  <div
                    className="relative z-10 px-3 py-2 flex items-center justify-between border-b"
                    style={{
                      backgroundColor: activeTokens.headerBg,
                      color: activeTokens.headerText,
                      borderColor: activeTokens.border,
                    }}
                  >
                    <div>
                      <p className="text-xs font-bold leading-tight">Maya Lin</p>
                      <p className="text-[10px] font-medium" style={{ color: activeTokens.typingColor }}>
                        typing...
                      </p>
                    </div>
                    <span
                      className="w-6 h-6 rounded-full flex items-center justify-center"
                      style={{ backgroundColor: activeTokens.fabBg, color: activeTokens.fabText }}
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </span>
                  </div>

                  <div className="relative z-10 p-3 space-y-2 flex-1">
                    {/* Received Bubble with Voice Note */}
                    <div
                      className="max-w-[82%] px-3 py-2 rounded-2xl rounded-bl-sm space-y-1.5"
                      style={{
                        backgroundColor: activeTokens.bubbleThem,
                        color: activeTokens.bubbleThemText,
                      }}
                    >
                      <div
                        className="px-2 py-1.5 rounded-lg flex items-center gap-2"
                        style={{ backgroundColor: activeTokens.voiceBg }}
                      >
                        <Play className="w-3 h-3" style={{ color: activeTokens.voiceWaveColor }} />
                        <div className="flex-1 flex items-center gap-0.5 h-3">
                          {[35, 70, 50, 90, 40, 75, 60, 85, 45].map((h, idx) => (
                            <span
                              key={idx}
                              className="flex-1 rounded-full"
                              style={{
                                height: `${h}%`,
                                backgroundColor: activeTokens.voiceWaveColor,
                              }}
                            />
                          ))}
                        </div>
                        <span className="text-[9px] tabular-nums">0:14</span>
                      </div>
                      <p className="text-xs">Dinner at 7 still good?</p>
                      <span
                        className="block text-right text-[9px]"
                        style={{ color: activeTokens.timestampColor }}
                      >
                        6:41 PM
                      </span>
                    </div>

                    {/* Sent Bubble with Reply & Read Receipt */}
                    <div
                      className="max-w-[82%] ml-auto px-3 py-2 rounded-2xl rounded-br-sm space-y-1"
                      style={{
                        backgroundColor: activeTokens.bubbleMe,
                        color: activeTokens.bubbleMeText,
                      }}
                    >
                      <div
                        className="px-2 py-1 rounded-lg text-[10px] border-l-2"
                        style={{
                          backgroundColor: activeTokens.replyBg,
                          borderColor: activeTokens.replyBorder,
                        }}
                      >
                        Dinner at 7 still good?
                      </div>
                      <p className="text-xs">100%! On my way soon.</p>
                      <div className="flex items-center justify-end gap-1 text-[9px] opacity-85">
                        <span>6:42 PM</span>
                        <CheckCheck
                          className="w-3 h-3"
                          style={{ color: activeTokens.readReceiptColor }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Composer */}
                  <div
                    className="relative z-10 px-2.5 py-2 border-t flex items-center gap-1.5"
                    style={{
                      backgroundColor: activeTokens.composerBg,
                      borderColor: activeTokens.border,
                    }}
                  >
                    <div
                      className="flex-1 h-7 px-2.5 rounded-lg flex items-center text-[10px]"
                      style={{
                        backgroundColor: activeTokens.inputBg,
                        color: activeTokens.inputText,
                      }}
                    >
                      Message...
                    </div>
                    <span
                      className="w-7 h-7 rounded-lg flex items-center justify-center"
                      style={{
                        backgroundColor: activeTokens.sendBtnBg,
                        color: activeTokens.sendBtnText,
                      }}
                    >
                      <Send className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </div>
              </div>

              {/* Quick-Start from Preset + Compact Readability Check */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
                <div className="flex items-center gap-2 min-w-0">
                  <label
                    htmlFor="preset-seed-select"
                    className="text-xs font-semibold text-[var(--vibe-text-muted)] shrink-0"
                  >
                    Start from:
                  </label>
                  <select
                    id="preset-seed-select"
                    defaultValue=""
                    onChange={(e) => {
                      const val = e.target.value as ThemeId | '';
                      if (val) {
                        handleSeedFromPreset(val);
                        e.target.value = '';
                      }
                    }}
                    className="h-9 px-3 rounded-xl border border-[var(--vibe-border)] bg-[var(--vibe-input-bg)] text-[var(--vibe-input-text)] text-xs font-medium cursor-pointer"
                  >
                    <option value="">Choose a built-in preset...</option>
                    {VIBE_THEMES.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({editingMode === 'dark' ? 'Dark' : 'Light'})
                      </option>
                    ))}
                  </select>
                </div>

                {/* Compact Collapsible Contrast Status Bar */}
                {contrastWarnings.length === 0 ? (
                  <div className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                    <span>Great readability ({editingMode} mode)</span>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setContrastExpanded((v) => !v)}
                      className="h-8 px-2.5 rounded-xl bg-amber-500/12 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {contrastWarnings.length} contrast tip
                        {contrastWarnings.length === 1 ? '' : 's'}
                      </span>
                      {contrastExpanded ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={handleFixAllContrast}
                      className="h-8 px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      style={{
                        backgroundColor: 'var(--vibe-accent)',
                        color: 'var(--vibe-accent-text)',
                      }}
                    >
                      <Wand2 className="w-3.5 h-3.5" />
                      <span>Fix All</span>
                    </button>
                  </div>
                )}
              </div>

              {contrastWarnings.length > 0 && contrastExpanded && (
                <div className="rounded-2xl p-3 bg-[var(--vibe-app-bg)] border border-amber-500/30 space-y-1.5">
                  {contrastWarnings.map((w) => (
                    <div
                      key={w.id}
                      className="flex flex-wrap items-center justify-between gap-2 text-xs py-1"
                    >
                      <span className="text-[var(--vibe-text)]">
                        {w.label}{' '}
                        <span className="text-[var(--vibe-text-muted)]">
                          ({w.ratio}:1 · aim for {w.minRatio}:1+)
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => handleUpdateToken(w.fgKey, w.suggestedColor)}
                        className="px-2.5 py-1 rounded-lg bg-[var(--vibe-surface)] border border-[var(--vibe-border)] text-[11px] font-semibold hover:bg-[var(--vibe-surface-elevated)] cursor-pointer"
                      >
                        Set {w.suggestedColor.toUpperCase()}
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Category Filter Tabs + Token Search */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                  {(
                    [
                      { id: 'essential', label: 'Quick Essentials' },
                      { id: 'global', label: 'App & Surfaces' },
                      { id: 'interactive', label: 'Buttons & Text' },
                      { id: 'messaging', label: 'Messaging' },
                      { id: 'wallpaper', label: 'Wallpaper & Palettes' },
                    ] as const
                  ).map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        setEditorCategory(cat.id);
                        setTokenSearch('');
                      }}
                      className={`h-9 px-3 rounded-xl text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
                        editorCategory === cat.id && !tokenSearch.trim()
                          ? 'shadow-xs'
                          : 'bg-[var(--vibe-surface-elevated)] text-[var(--vibe-text-muted)] hover:text-[var(--vibe-text)]'
                      }`}
                      style={
                        editorCategory === cat.id && !tokenSearch.trim()
                          ? { backgroundColor: 'var(--vibe-accent)', color: 'var(--vibe-accent-text)' }
                          : undefined
                      }
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>

                {editorCategory !== 'wallpaper' && (
                  <div className="relative sm:w-52 shrink-0">
                    <Search className="w-3.5 h-3.5 text-[var(--vibe-text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={tokenSearch}
                      onChange={(e) => setTokenSearch(e.target.value)}
                      placeholder="Filter color elements..."
                      aria-label="Filter color elements"
                      className="w-full h-9 pl-8 pr-7 rounded-xl border border-[var(--vibe-border)] bg-[var(--vibe-search-bg)] text-[var(--vibe-text)] text-xs"
                    />
                    {tokenSearch && (
                      <button
                        type="button"
                        onClick={() => setTokenSearch('')}
                        className="absolute right-2 top-1/2 -translate-y-1/2 w-5 h-5 rounded-md hover:bg-[var(--vibe-surface-elevated)] flex items-center justify-center cursor-pointer"
                        aria-label="Clear filter"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Token Editor Grid */}
              {editorCategory !== 'wallpaper' || tokenSearch.trim() ? (
                currentFields.length === 0 ? (
                  <div className="rounded-2xl p-6 text-center bg-[var(--vibe-app-bg)] border border-[var(--vibe-border)]">
                    <p className="text-xs text-[var(--vibe-text-muted)]">
                      No color controls match “{tokenSearch}”.
                    </p>
                  </div>
                ) : (
                  <div className="grid sm:grid-cols-2 gap-2.5">
                    {currentFields.map((field) => (
                      <ColorPickerControl
                        key={`${editingMode}_${field.key}`}
                        label={field.label}
                        description={field.description}
                        value={activeTokens[field.key]}
                        defaultValue={defaultTokensForEditMode[field.key]}
                        supportsAlpha={field.supportsAlpha}
                        recentColors={recentColors}
                        savedPalettes={savedPalettes}
                        onChange={(val) => handleUpdateToken(field.key, val)}
                        onCommitColor={recordRecentColor}
                        onReset={() => handleResetSingleToken(field.key)}
                      />
                    ))}
                  </div>
                )
              ) : (
                <div className="space-y-4">
                  {/* Chat Wallpaper Controls */}
                  <div className="rounded-2xl p-4 bg-[var(--vibe-app-bg)] border border-[var(--vibe-border)] space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold">Custom Chat Wallpaper</p>
                        <p className="text-[11px] text-[var(--vibe-text-muted)]">
                          Upload any photo as your background across chats.
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="h-9 px-3.5 rounded-xl border border-[var(--vibe-border)] bg-[var(--vibe-surface)] hover:bg-[var(--vibe-surface-elevated)] text-xs font-semibold flex items-center gap-1.5 cursor-pointer">
                          <ImageIcon className="w-3.5 h-3.5" />
                          <span>{uploadingWallpaper ? 'Uploading...' : 'Upload Image'}</span>
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            disabled={uploadingWallpaper}
                            onChange={(e) => void handleWallpaperUpload(e)}
                          />
                        </label>
                        {customDraft.wallpaper && (
                          <button
                            type="button"
                            onClick={() => {
                              setHasUnsavedChanges(true);
                              setCustomDraft((c) => ({ ...c, wallpaper: '' }));
                            }}
                            className="h-9 px-3 rounded-xl text-xs font-semibold text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    </div>

                    {customDraft.wallpaper && (
                      <div className="space-y-3">
                        <div className="relative h-28 rounded-xl overflow-hidden border border-[var(--vibe-border)] bg-[var(--vibe-surface)]">
                          {resolvedDraftWallpaper ? (
                            <img
                              src={resolvedDraftWallpaper}
                              alt="Selected wallpaper preview"
                              className="w-full h-full object-cover"
                              style={{ opacity: customDraft.wallpaperOpacity ?? 0.32 }}
                            />
                          ) : (
                            <div className="w-full h-full skeleton-shimmer" />
                          )}
                        </div>
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-[var(--vibe-text-muted)]">Wallpaper Opacity</span>
                            <span className="font-semibold tabular-nums">
                              {Math.round((customDraft.wallpaperOpacity ?? 0.32) * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={5}
                            max={95}
                            value={Math.round((customDraft.wallpaperOpacity ?? 0.32) * 100)}
                            onChange={(e) => {
                              setHasUnsavedChanges(true);
                              setCustomDraft((c) => ({
                                ...c,
                                wallpaperOpacity: Number(e.target.value) / 100,
                              }));
                            }}
                            className="w-full accent-[var(--vibe-accent)]"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Save Current Swatch as Reusable Palette */}
                  <div className="rounded-2xl p-4 bg-[var(--vibe-app-bg)] border border-[var(--vibe-border)] space-y-3">
                    <p className="text-xs font-bold">Saved Color Palettes</p>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={newPaletteName}
                        onChange={(e) => setNewPaletteName(e.target.value)}
                        placeholder="Palette name (e.g. Dusk Rose)"
                        maxLength={24}
                        className="flex-1 h-9 px-3 rounded-xl border border-[var(--vibe-border)] bg-[var(--vibe-input-bg)] text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => void handleSaveCurrentPalette()}
                        className="h-9 px-3.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                        style={{
                          backgroundColor: 'var(--vibe-button-bg)',
                          color: 'var(--vibe-button-text)',
                        }}
                      >
                        <BookmarkPlus className="w-3.5 h-3.5" />
                        Save Swatches
                      </button>
                    </div>
                    <div className="grid sm:grid-cols-2 gap-2">
                      {savedPalettes.map((pal) => (
                        <div
                          key={pal.id}
                          className="p-2.5 rounded-xl bg-[var(--vibe-surface)] border border-[var(--vibe-border)] flex items-center justify-between gap-2"
                        >
                          <span className="text-xs font-semibold truncate">{pal.name}</span>
                          <div className="flex items-center gap-1">
                            {pal.colors.map((c, idx) => (
                              <span
                                key={idx}
                                className="w-5 h-5 rounded-md border border-black/10"
                                style={{ backgroundColor: c }}
                                title={c}
                              />
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Bottom Save / Save to Library / Reset Bar */}
              <div className="pt-4 border-t border-[var(--vibe-border)] space-y-3">
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={newThemeName}
                    onChange={(e) => setNewThemeName(e.target.value)}
                    placeholder="Name this custom theme to save to your library..."
                    maxLength={48}
                    className="flex-1 h-10 px-3.5 rounded-xl border border-[var(--vibe-border)] bg-[var(--vibe-input-bg)] text-[var(--vibe-input-text)] text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => void handleSaveToLibrary()}
                    className="h-10 px-4 rounded-xl border border-[var(--vibe-border)] hover:bg-[var(--vibe-surface-elevated)] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Save to Library</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleResetCustomMode()}
                      className="h-9 px-3 rounded-xl border border-[var(--vibe-border)] text-xs font-semibold flex items-center gap-1.5 hover:bg-[var(--vibe-surface-elevated)] cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Reset {editingMode === 'dark' ? 'Dark' : 'Light'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleResetAllCustom()}
                      className="h-9 px-3 rounded-xl border border-[var(--vibe-border)] text-xs font-semibold text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                    >
                      Reset Entire Theme
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    {hasUnsavedChanges && (
                      <button
                        type="button"
                        onClick={handleDiscardDraft}
                        className="h-10 px-3.5 rounded-xl border border-[var(--vibe-border)] text-xs font-semibold hover:bg-[var(--vibe-surface-elevated)] cursor-pointer"
                      >
                        Discard
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleSaveCustomThemeLive()}
                      className="h-10 px-5 rounded-xl text-xs font-bold flex items-center gap-2 transition hover:opacity-90 cursor-pointer shadow-sm"
                      style={{
                        backgroundColor: 'var(--vibe-button-bg)',
                        color: 'var(--vibe-button-text)',
                      }}
                    >
                      <Check className="w-4 h-4" />
                      <span>
                        {hasUnsavedChanges ? 'Apply Unsaved Changes' : 'Apply Custom Theme'}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ================================================================= */}
        {/* TAB 3: COMPLETE GLOBAL & MESSAGING TYPOGRAPHY STUDIO              */}
        {/* ================================================================= */}
        {studioTab === 'typography' && (
          <div className="space-y-5">
            {/* Live Stress-Test Typography Preview */}
            <section className="rounded-3xl p-5 bg-[var(--vibe-surface)] border border-[var(--vibe-border)] space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold font-display">Live Typography Preview</h2>
                  <p className="text-xs text-[var(--vibe-text-muted)]">
                    Includes long text wrapping, multilingual Devanagari script, emojis, replies &amp; timestamps.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleResetTypography}
                  className="h-9 px-3 rounded-xl border border-[var(--vibe-border)] text-xs font-semibold flex items-center gap-1.5 hover:bg-[var(--vibe-surface-elevated)] cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset Defaults</span>
                </button>
              </div>

              <div
                className="rounded-2xl p-4 border border-[var(--vibe-border)] space-y-3"
                style={{ backgroundColor: 'var(--vibe-chat-bg)' }}
              >
                <div className="flex items-center justify-between border-b border-[var(--vibe-border)] pb-2">
                  <span
                    className="font-bold truncate"
                    style={{
                      fontFamily: activeHeadingFontCss,
                      fontSize: `${typoDraft.chatHeaderSize}px`,
                    }}
                  >
                    Aarav Sharma · नमस्ते ✨
                  </span>
                  <span className="text-xs text-[var(--vibe-text-muted)]">Online now</span>
                </div>

                {/* Received sample */}
                <div
                  className="max-w-[88%] rounded-2xl rounded-bl-sm px-3.5 py-2.5"
                  style={{
                    backgroundColor: 'var(--vibe-bubble-them)',
                    color: 'var(--vibe-bubble-them-text)',
                  }}
                >
                  <p
                    style={{
                      fontFamily: activeMsgFontCss,
                      fontSize: `${typoDraft.recvMsgSize}px`,
                      lineHeight: typoDraft.msgLineHeight,
                      letterSpacing: `${typoDraft.msgLetterSpacing}em`,
                      overflowWrap: 'anywhere',
                    }}
                  >
                    Hey! Check out how clean long messages, multilingual text (नमस्ते दोस्त!), and emojis 🎉✨ render without clipping.
                  </p>
                  <div
                    className="mt-1 text-right opacity-75 tabular-nums"
                    style={{ fontSize: `${typoDraft.msgTimestampSize}px` }}
                  >
                    10:24 AM
                  </div>
                </div>

                {/* Sent sample with reply + voice label */}
                <div
                  className="max-w-[88%] ml-auto rounded-2xl rounded-br-sm px-3.5 py-2.5 space-y-1.5"
                  style={{
                    backgroundColor: 'var(--vibe-bubble-me)',
                    color: 'var(--vibe-bubble-me-text)',
                  }}
                >
                  <div
                    className="px-2.5 py-1 rounded-lg bg-black/15"
                    style={{
                      fontFamily: activeMsgFontCss,
                      fontSize: `${typoDraft.replyTextSize}px`,
                    }}
                  >
                    <p className="font-semibold opacity-90">Aarav Sharma</p>
                    <p className="opacity-80 truncate">Check out how clean long messages render...</p>
                  </div>
                  <p
                    style={{
                      fontFamily: activeMsgFontCss,
                      fontSize: `${typoDraft.sentMsgSize}px`,
                      lineHeight: typoDraft.msgLineHeight,
                      letterSpacing: `${typoDraft.msgLetterSpacing}em`,
                      overflowWrap: 'anywhere',
                    }}
                  >
                    Crisp, balanced, and super readable on every screen size!
                  </p>
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <span
                      className="opacity-85 tabular-nums"
                      style={{ fontSize: `${typoDraft.voiceLabelSize}px` }}
                    >
                      Voice · 0:28
                    </span>
                    <span
                      className="opacity-85 tabular-nums"
                      style={{ fontSize: `${typoDraft.msgTimestampSize}px` }}
                    >
                      10:25 AM ✓✓
                    </span>
                  </div>
                </div>

                {/* Composer preview */}
                <div
                  className="rounded-xl px-3 py-2 border border-[var(--vibe-border)]"
                  style={{
                    backgroundColor: 'var(--vibe-input-bg)',
                    color: 'var(--vibe-input-text)',
                    fontFamily: activeBodyFontCss,
                    fontSize: `${typoDraft.composerSize}px`,
                  }}
                >
                  Typing in message composer at {typoDraft.composerSize}px...
                </div>
              </div>
            </section>

            {/* Global Typography Settings */}
            <section className="rounded-3xl p-5 bg-[var(--vibe-surface)] border border-[var(--vibe-border)] space-y-5">
              <div>
                <h2 className="text-base font-bold font-display">Global Application Typography</h2>
                <p className="text-xs text-[var(--vibe-text-muted)]">
                  Applies across Chats, Friends, Memories, Profiles, Settings, and Dialogs.
                </p>
              </div>

              {/* Font Size Presets + Fine Scale Slider */}
              <div className="space-y-3">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {FONT_SIZE_OPTIONS.map((opt) => {
                    const active = typoDraft.fontSizePreset === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => handleFontSizePreset(opt.id)}
                        className={`p-3 rounded-2xl border text-left transition cursor-pointer ${
                          active
                            ? 'border-[var(--vibe-accent)] bg-[var(--vibe-accent-soft)]'
                            : 'border-[var(--vibe-border)] bg-[var(--vibe-app-bg)]/70 hover:bg-[var(--vibe-surface-elevated)]'
                        }`}
                      >
                        <p className="text-xs font-bold">{opt.label}</p>
                        <p className="text-[11px] text-[var(--vibe-text-muted)] mt-0.5">
                          {opt.scalePct}% · {opt.desc}
                        </p>
                      </button>
                    );
                  })}
                </div>

                <div className="grid sm:grid-cols-3 gap-4 pt-1">
                  <label className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold">Custom Scale</span>
                      <span className="tabular-nums text-[var(--vibe-text-muted)]">
                        {typoDraft.baseScale}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={85}
                      max={130}
                      step={1}
                      value={typoDraft.baseScale}
                      onChange={(e) => void updateTypography({ baseScale: Number(e.target.value) })}
                      className="w-full accent-[var(--vibe-accent)]"
                    />
                  </label>

                  <label className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold">Line Height</span>
                      <span className="tabular-nums text-[var(--vibe-text-muted)]">
                        {typoDraft.lineHeight.toFixed(2)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={1.25}
                      max={1.85}
                      step={0.05}
                      value={typoDraft.lineHeight}
                      onChange={(e) => void updateTypography({ lineHeight: Number(e.target.value) })}
                      className="w-full accent-[var(--vibe-accent)]"
                    />
                  </label>

                  <label className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold">Letter Spacing</span>
                      <span className="tabular-nums text-[var(--vibe-text-muted)]">
                        {typoDraft.letterSpacing.toFixed(3)}em
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-0.02}
                      max={0.06}
                      step={0.005}
                      value={typoDraft.letterSpacing}
                      onChange={(e) =>
                        void updateTypography({ letterSpacing: Number(e.target.value) })
                      }
                      className="w-full accent-[var(--vibe-accent)]"
                    />
                  </label>
                </div>
              </div>

              {/* Font Weight + System Scaling Toggle */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold">Body Weight</span>
                  <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--vibe-surface-elevated)]">
                    {(
                      [
                        { id: '400', label: 'Regular' },
                        { id: '500', label: 'Medium' },
                        { id: '600', label: 'Semi' },
                        { id: '700', label: 'Bold' },
                      ] as { id: FontWeightOption; label: string }[]
                    ).map((w) => (
                      <button
                        key={w.id}
                        type="button"
                        onClick={() => void updateTypography({ bodyWeight: w.id })}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                          typoDraft.bodyWeight === w.id
                            ? 'bg-[var(--vibe-card-bg)] text-[var(--vibe-text)] shadow-xs'
                            : 'text-[var(--vibe-text-muted)]'
                        }`}
                      >
                        {w.label}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={typoDraft.respectSystemFont}
                    onChange={(e) =>
                      void updateTypography({ respectSystemFont: e.target.checked })
                    }
                    className="w-4 h-4 accent-[var(--vibe-accent)]"
                  />
                  <span>Respect OS system font scaling</span>
                </label>
              </div>

              {/* Body Font Picker */}
              <div className="space-y-2">
                <p className="text-xs font-bold">Body Font Family</p>
                <div className="grid sm:grid-cols-3 gap-2">
                  {FONT_OPTIONS.map((f) => {
                    const active = typoDraft.bodyFont === f.id;
                    return (
                      <button
                        key={`body_${f.id}`}
                        type="button"
                        onClick={() =>
                          void updateTypography({ bodyFont: f.id as FontFamilyId }, `Body font: ${f.label}`)
                        }
                        className={`p-3 rounded-2xl border text-left transition cursor-pointer ${
                          active
                            ? 'border-[var(--vibe-accent)] bg-[var(--vibe-accent-soft)]'
                            : 'border-[var(--vibe-border)] bg-[var(--vibe-app-bg)]/60 hover:bg-[var(--vibe-surface-elevated)]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold truncate" style={{ fontFamily: f.css }}>
                            {f.label}
                          </span>
                          <span className="text-[10px] text-[var(--vibe-text-muted)] shrink-0">
                            {f.category}
                          </span>
                        </div>
                        <p
                          className="text-xs text-[var(--vibe-text-muted)] mt-1 truncate"
                          style={{ fontFamily: f.css }}
                        >
                          {f.sample}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Heading / Display Font Picker */}
              <div className="space-y-2">
                <p className="text-xs font-bold">Heading &amp; Display Font Family</p>
                <div className="flex flex-wrap gap-1.5">
                  {FONT_OPTIONS.map((f) => {
                    const active = typoDraft.headingFont === f.id;
                    return (
                      <button
                        key={`head_${f.id}`}
                        type="button"
                        onClick={() =>
                          void updateTypography(
                            { headingFont: f.id as FontFamilyId },
                            `Heading font: ${f.label}`
                          )
                        }
                        className={`h-9 px-3 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                          active
                            ? 'border-[var(--vibe-accent)] bg-[var(--vibe-accent-soft)]'
                            : 'border-[var(--vibe-border)] bg-[var(--vibe-app-bg)]/60 hover:bg-[var(--vibe-surface-elevated)]'
                        }`}
                        style={{ fontFamily: f.displayCss }}
                      >
                        {f.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* Independent Messaging Typography Controls */}
            <section className="rounded-3xl p-5 bg-[var(--vibe-surface)] border border-[var(--vibe-border)] space-y-5">
              <div>
                <h2 className="text-base font-bold font-display">Messaging Typography</h2>
                <p className="text-xs text-[var(--vibe-text-muted)]">
                  Fine-tune sent &amp; received bubbles, timestamps, replies, headers, composer, and voice notes independently.
                </p>
              </div>

              {/* Message Font Family */}
              <div className="space-y-2">
                <p className="text-xs font-bold">Message Bubble Font Family</p>
                <div className="flex flex-wrap gap-1.5">
                  {FONT_OPTIONS.map((f) => {
                    const active = typoDraft.messageFont === f.id;
                    return (
                      <button
                        key={`msg_${f.id}`}
                        type="button"
                        onClick={() =>
                          void updateTypography(
                            { messageFont: f.id as FontFamilyId },
                            `Message font: ${f.label}`
                          )
                        }
                        className={`h-9 px-3 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                          active
                            ? 'border-[var(--vibe-accent)] bg-[var(--vibe-accent-soft)]'
                            : 'border-[var(--vibe-border)] bg-[var(--vibe-app-bg)]/60 hover:bg-[var(--vibe-surface-elevated)]'
                        }`}
                        style={{ fontFamily: f.css }}
                      >
                        {f.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Granular Messaging Sliders */}
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {[
                  { key: 'sentMsgSize', label: 'Sent Message Size', min: 12, max: 24, step: 0.5, unit: 'px' },
                  { key: 'recvMsgSize', label: 'Received Message Size', min: 12, max: 24, step: 0.5, unit: 'px' },
                  { key: 'msgLineHeight', label: 'Message Line Height', min: 1.2, max: 1.85, step: 0.05, unit: '' },
                  { key: 'msgLetterSpacing', label: 'Message Letter Spacing', min: -0.02, max: 0.06, step: 0.005, unit: 'em' },
                  { key: 'msgTimestampSize', label: 'Timestamp Size', min: 9, max: 14, step: 0.5, unit: 'px' },
                  { key: 'replyTextSize', label: 'Reply Preview Size', min: 10, max: 16, step: 0.5, unit: 'px' },
                  { key: 'chatHeaderSize', label: 'Chat Header Title Size', min: 13, max: 22, step: 0.5, unit: 'px' },
                  { key: 'composerSize', label: 'Composer Input Size', min: 13, max: 20, step: 0.5, unit: 'px' },
                  { key: 'voiceLabelSize', label: 'Voice Note Label Size', min: 10, max: 15, step: 0.5, unit: 'px' },
                ].map((ctrl) => {
                  const val = typoDraft[ctrl.key as keyof TypographyConfig] as number;
                  return (
                    <label
                      key={ctrl.key}
                      className="p-3 rounded-2xl bg-[var(--vibe-app-bg)]/70 border border-[var(--vibe-border)] space-y-1.5"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold">{ctrl.label}</span>
                        <span className="tabular-nums text-[var(--vibe-text-muted)]">
                          {ctrl.unit === 'em' ? val.toFixed(3) : val}
                          {ctrl.unit}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={ctrl.min}
                        max={ctrl.max}
                        step={ctrl.step}
                        value={val}
                        onChange={(e) =>
                          void updateTypography({ [ctrl.key]: Number(e.target.value) })
                        }
                        className="w-full accent-[var(--vibe-accent)]"
                      />
                    </label>
                  );
                })}
              </div>
            </section>
          </div>
        )}
      </div>
    </div>
  );
};
