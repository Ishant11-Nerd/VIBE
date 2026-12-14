import {
  ColorMode,
  CustomThemeConfig,
  CustomThemeTokens,
  FontFamilyId,
  FontSizeScale,
  ResolvedColorMode,
  ThemeId,
} from '../types/vibe';
import { syncAndroidSystemBars } from './nativeAuth';

export interface ThemePalette {
  appBg: string;
  surface: string;
  surfaceElevated: string;
  chatBg: string;
  border: string;
  text: string;
  textMuted: string;
  accent: string;
  accentSoft: string;
  accentText: string;
  bubbleMe: string;
  bubbleMeText: string;
  bubbleThem: string;
  bubbleThemText: string;
  inputBg: string;
  inputText: string;
  navBg: string;
  headerBg: string;
  headerText: string;
  buttonBg: string;
  buttonText: string;
  iconColor: string;
  cardBg: string;
  onlineColor: string;
  wallpaper?: string;
  wallpaperOpacity?: number;
  gradientBg?: string;
}

type PresetPalette = Omit<
  ThemePalette,
  | 'inputBg'
  | 'inputText'
  | 'navBg'
  | 'headerBg'
  | 'headerText'
  | 'buttonBg'
  | 'buttonText'
  | 'iconColor'
  | 'cardBg'
  | 'onlineColor'
> &
  Partial<
    Pick<
      ThemePalette,
      | 'inputBg'
      | 'inputText'
      | 'navBg'
      | 'headerBg'
      | 'headerText'
      | 'buttonBg'
      | 'buttonText'
      | 'iconColor'
      | 'cardBg'
      | 'onlineColor'
    >
  >;

export interface VibeTheme {
  id: ThemeId;
  name: string;
  tagline: string;
  isRomantic?: boolean;
  swatches: [string, string, string];
  light: PresetPalette;
  dark: PresetPalette;
}

export const WALLPAPER_PRESETS = [
  { id: 'none', name: 'Clean Canvas', url: '' },
  {
    id: 'love_silk',
    name: 'Rose Silk',
    url: '/src/assets/images/vibe_love_wallpaper_1797181400042.jpg',
  },
  {
    id: 'ocean_light',
    name: 'Turquoise Light',
    url: '/src/assets/images/vibe_ocean_wallpaper_1797181399886.jpg',
  },
  {
    id: 'forest_linen',
    name: 'Sage Sunlight',
    url: '/src/assets/images/vibe_forest_wallpaper_1797181399974.jpg',
  },
  {
    id: 'midnight_velvet',
    name: 'Obsidian Twilight',
    url: '/src/assets/images/vibe_midnight_wallpaper_1797181426579.jpg',
  },
] as const;

export const FONT_OPTIONS: {
  id: FontFamilyId;
  label: string;
  sample: string;
  css: string;
  displayCss: string;
}[] = [
  {
    id: 'jakarta',
    label: 'Plus Jakarta Sans',
    sample: 'Modern, balanced & crisp',
    css: "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif",
    displayCss: "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif",
  },
  {
    id: 'dm',
    label: 'DM Sans',
    sample: 'Clean geometric clarity',
    css: "'DM Sans', -apple-system, BlinkMacSystemFont, sans-serif",
    displayCss: "'DM Sans', -apple-system, BlinkMacSystemFont, sans-serif",
  },
  {
    id: 'manrope',
    label: 'Manrope',
    sample: 'Warm contemporary tone',
    css: "'Manrope', -apple-system, BlinkMacSystemFont, sans-serif",
    displayCss: "'Manrope', -apple-system, BlinkMacSystemFont, sans-serif",
  },
  {
    id: 'fraunces',
    label: 'Fraunces Editorial',
    sample: 'Romantic serif headings',
    css: "'DM Sans', -apple-system, BlinkMacSystemFont, sans-serif",
    displayCss: "'Fraunces', Georgia, serif",
  },
  {
    id: 'jetbrains',
    label: 'JetBrains Mono',
    sample: 'Minimal precision type',
    css: "'JetBrains Mono', ui-monospace, monospace",
    displayCss: "'JetBrains Mono', ui-monospace, monospace",
  },
];

export const FONT_SIZE_OPTIONS: {
  id: FontSizeScale;
  label: string;
  scale: number;
  px: number;
}[] = [
  { id: 'sm', label: 'Small', scale: 0.92, px: 14.72 },
  { id: 'md', label: 'Default', scale: 1, px: 16 },
  { id: 'lg', label: 'Large', scale: 1.08, px: 17.28 },
  { id: 'xl', label: 'Extra Large', scale: 1.16, px: 18.56 },
];

export const VIBE_THEMES: VibeTheme[] = [
  {
    id: 'default',
    name: 'Default',
    tagline: 'Clean modern blue & crisp daylight surfaces',
    swatches: ['#2563eb', '#f8fafc', '#0f172a'],
    light: {
      appBg: '#f8fafc',
      surface: '#ffffff',
      surfaceElevated: '#f1f5f9',
      chatBg: '#eff4fb',
      border: 'rgba(15, 23, 42, 0.08)',
      text: '#0f172a',
      textMuted: '#64748b',
      accent: '#2563eb',
      accentSoft: 'rgba(37, 99, 235, 0.12)',
      accentText: '#ffffff',
      bubbleMe: '#2563eb',
      bubbleMeText: '#ffffff',
      bubbleThem: '#ffffff',
      bubbleThemText: '#0f172a',
    },
    dark: {
      appBg: '#0b0f19',
      surface: '#111827',
      surfaceElevated: '#1e293b',
      chatBg: '#0d1424',
      border: 'rgba(248, 250, 252, 0.09)',
      text: '#f8fafc',
      textMuted: '#94a3b8',
      accent: '#3b82f6',
      accentSoft: 'rgba(59, 130, 246, 0.18)',
      accentText: '#ffffff',
      bubbleMe: '#2563eb',
      bubbleMeText: '#ffffff',
      bubbleThem: '#1e293b',
      bubbleThemText: '#f8fafc',
    },
  },
  {
    id: 'love',
    name: 'Love',
    tagline: 'Romantic rose silk, blush tones & subtle hearts',
    isRomantic: true,
    swatches: ['#e11d48', '#fff1f2', '#fb7185'],
    light: {
      appBg: '#fff7f8',
      surface: '#ffffff',
      surfaceElevated: '#ffe8ed',
      chatBg: '#fff1f4',
      border: 'rgba(225, 29, 72, 0.12)',
      text: '#3b0d1b',
      textMuted: '#884357',
      accent: '#e11d48',
      accentSoft: 'rgba(225, 29, 72, 0.12)',
      accentText: '#ffffff',
      bubbleMe: '#e11d48',
      bubbleMeText: '#ffffff',
      bubbleThem: '#ffffff',
      bubbleThemText: '#3b0d1b',
      wallpaper: '/src/assets/images/vibe_love_wallpaper_1797181400042.jpg',
      wallpaperOpacity: 0.42,
    },
    dark: {
      appBg: '#16090e',
      surface: '#210e15',
      surfaceElevated: '#311520',
      chatBg: '#1a0a10',
      border: 'rgba(251, 113, 133, 0.16)',
      text: '#fff1f3',
      textMuted: '#d6a0ae',
      accent: '#f43f5e',
      accentSoft: 'rgba(244, 63, 94, 0.22)',
      accentText: '#ffffff',
      bubbleMe: '#e11d48',
      bubbleMeText: '#ffffff',
      bubbleThem: '#2d141e',
      bubbleThemText: '#fff1f3',
      wallpaper: '/src/assets/images/vibe_love_wallpaper_1797181400042.jpg',
      wallpaperOpacity: 0.14,
    },
  },
  {
    id: 'midnight',
    name: 'Midnight',
    tagline: 'Deep obsidian velvet with calm twilight amethyst',
    swatches: ['#7c3aed', '#09090f', '#c4b5fd'],
    light: {
      appBg: '#f4f3fa',
      surface: '#ffffff',
      surfaceElevated: '#ece9f8',
      chatBg: '#efedf8',
      border: 'rgba(91, 33, 182, 0.1)',
      text: '#1b1433',
      textMuted: '#5b527a',
      accent: '#6d28d9',
      accentSoft: 'rgba(109, 40, 217, 0.12)',
      accentText: '#ffffff',
      bubbleMe: '#6d28d9',
      bubbleMeText: '#ffffff',
      bubbleThem: '#ffffff',
      bubbleThemText: '#1b1433',
      wallpaper: '/src/assets/images/vibe_midnight_wallpaper_1797181426579.jpg',
      wallpaperOpacity: 0.08,
    },
    dark: {
      appBg: '#07070c',
      surface: '#10101a',
      surfaceElevated: '#1a192b',
      chatBg: '#0b0a14',
      border: 'rgba(167, 139, 250, 0.14)',
      text: '#f5f3ff',
      textMuted: '#a6a0c2',
      accent: '#8b5cf6',
      accentSoft: 'rgba(139, 92, 246, 0.22)',
      accentText: '#ffffff',
      bubbleMe: '#7c3aed',
      bubbleMeText: '#ffffff',
      bubbleThem: '#19182b',
      bubbleThemText: '#f5f3ff',
      wallpaper: '/src/assets/images/vibe_midnight_wallpaper_1797181426579.jpg',
      wallpaperOpacity: 0.42,
    },
  },
  {
    id: 'ocean',
    name: 'Ocean',
    tagline: 'Coastal turquoise and translucent seafoam calm',
    swatches: ['#0891b2', '#ecfeff', '#0e7490'],
    light: {
      appBg: '#f2fbfc',
      surface: '#ffffff',
      surfaceElevated: '#e2f6f8',
      chatBg: '#eaf8fa',
      border: 'rgba(8, 145, 178, 0.12)',
      text: '#0a2b34',
      textMuted: '#486f7a',
      accent: '#0891b2',
      accentSoft: 'rgba(8, 145, 178, 0.13)',
      accentText: '#ffffff',
      bubbleMe: '#0891b2',
      bubbleMeText: '#ffffff',
      bubbleThem: '#ffffff',
      bubbleThemText: '#0a2b34',
      wallpaper: '/src/assets/images/vibe_ocean_wallpaper_1797181399886.jpg',
      wallpaperOpacity: 0.45,
    },
    dark: {
      appBg: '#061318',
      surface: '#0b1e25',
      surfaceElevated: '#122c36',
      chatBg: '#08181f',
      border: 'rgba(34, 211, 238, 0.14)',
      text: '#ecfeff',
      textMuted: '#8db7c2',
      accent: '#06b6d4',
      accentSoft: 'rgba(6, 182, 212, 0.2)',
      accentText: '#041318',
      bubbleMe: '#0891b2',
      bubbleMeText: '#ffffff',
      bubbleThem: '#122c36',
      bubbleThemText: '#ecfeff',
      wallpaper: '/src/assets/images/vibe_ocean_wallpaper_1797181399886.jpg',
      wallpaperOpacity: 0.14,
    },
  },
  {
    id: 'sunset',
    name: 'Sunset',
    tagline: 'Warm apricot horizon blending into dusk plum',
    swatches: ['#ea580c', '#db2777', '#7e22ce'],
    light: {
      appBg: '#fff8f3',
      surface: '#ffffff',
      surfaceElevated: '#ffede1',
      chatBg: '#fff2ea',
      border: 'rgba(234, 88, 12, 0.12)',
      text: '#311510',
      textMuted: '#83544a',
      accent: '#ea580c',
      accentSoft: 'rgba(234, 88, 12, 0.13)',
      accentText: '#ffffff',
      bubbleMe: '#db2777',
      bubbleMeText: '#ffffff',
      bubbleThem: '#ffffff',
      bubbleThemText: '#311510',
      gradientBg:
        'linear-gradient(155deg, rgba(251,146,60,0.12) 0%, rgba(236,72,153,0.10) 55%, rgba(147,51,234,0.10) 100%)',
    },
    dark: {
      appBg: '#150c12',
      surface: '#20131b',
      surfaceElevated: '#2f1c27',
      chatBg: '#190e15',
      border: 'rgba(251, 146, 60, 0.16)',
      text: '#fff5f0',
      textMuted: '#cfa69d',
      accent: '#f97316',
      accentSoft: 'rgba(249, 115, 22, 0.2)',
      accentText: '#ffffff',
      bubbleMe: '#db2777',
      bubbleMeText: '#ffffff',
      bubbleThem: '#2c1925',
      bubbleThemText: '#fff5f0',
      gradientBg:
        'linear-gradient(155deg, rgba(249,115,22,0.12) 0%, rgba(219,39,119,0.12) 55%, rgba(126,34,206,0.16) 100%)',
    },
  },
  {
    id: 'forest',
    name: 'Forest',
    tagline: 'Organic sage linen and grounded woodland green',
    swatches: ['#15803d', '#f2f7f2', '#14532d'],
    light: {
      appBg: '#f4f8f4',
      surface: '#ffffff',
      surfaceElevated: '#e6f0e6',
      chatBg: '#eef4ee',
      border: 'rgba(21, 128, 61, 0.12)',
      text: '#132a1a',
      textMuted: '#4c6b54',
      accent: '#15803d',
      accentSoft: 'rgba(21, 128, 61, 0.12)',
      accentText: '#ffffff',
      bubbleMe: '#15803d',
      bubbleMeText: '#ffffff',
      bubbleThem: '#ffffff',
      bubbleThemText: '#132a1a',
      wallpaper: '/src/assets/images/vibe_forest_wallpaper_1797181399974.jpg',
      wallpaperOpacity: 0.35,
    },
    dark: {
      appBg: '#09120d',
      surface: '#101d15',
      surfaceElevated: '#182b20',
      chatBg: '#0c1710',
      border: 'rgba(74, 222, 128, 0.13)',
      text: '#eef9f0',
      textMuted: '#92b29a',
      accent: '#22c55e',
      accentSoft: 'rgba(34, 197, 94, 0.18)',
      accentText: '#052e16',
      bubbleMe: '#16a34a',
      bubbleMeText: '#ffffff',
      bubbleThem: '#182b20',
      bubbleThemText: '#eef9f0',
      wallpaper: '/src/assets/images/vibe_forest_wallpaper_1797181399974.jpg',
      wallpaperOpacity: 0.14,
    },
  },
  {
    id: 'lavender',
    name: 'Lavender',
    tagline: 'Soft botanical lilac and airy cloud neutrals',
    swatches: ['#9333ea', '#faf5ff', '#d8b4fe'],
    light: {
      appBg: '#faf6ff',
      surface: '#ffffff',
      surfaceElevated: '#f1e7fe',
      chatBg: '#f5edff',
      border: 'rgba(147, 51, 234, 0.11)',
      text: '#29153d',
      textMuted: '#6f5987',
      accent: '#9333ea',
      accentSoft: 'rgba(147, 51, 234, 0.12)',
      accentText: '#ffffff',
      bubbleMe: '#9333ea',
      bubbleMeText: '#ffffff',
      bubbleThem: '#ffffff',
      bubbleThemText: '#29153d',
      gradientBg:
        'linear-gradient(180deg, rgba(216,180,254,0.18) 0%, rgba(250,245,255,0.4) 100%)',
    },
    dark: {
      appBg: '#110b19',
      surface: '#1a1226',
      surfaceElevated: '#261b38',
      chatBg: '#150e20',
      border: 'rgba(216, 180, 254, 0.15)',
      text: '#faf5ff',
      textMuted: '#b7a3cf',
      accent: '#a855f7',
      accentSoft: 'rgba(168, 85, 247, 0.22)',
      accentText: '#ffffff',
      bubbleMe: '#9333ea',
      bubbleMeText: '#ffffff',
      bubbleThem: '#251b36',
      bubbleThemText: '#faf5ff',
    },
  },
  {
    id: 'minimal',
    name: 'Minimal',
    tagline: 'Pure monochrome focus with zero visual distraction',
    swatches: ['#18181b', '#fafafa', '#71717a'],
    light: {
      appBg: '#fafafa',
      surface: '#ffffff',
      surfaceElevated: '#f4f4f5',
      chatBg: '#f4f4f5',
      border: 'rgba(24, 24, 27, 0.09)',
      text: '#09090b',
      textMuted: '#71717a',
      accent: '#18181b',
      accentSoft: 'rgba(24, 24, 27, 0.08)',
      accentText: '#ffffff',
      bubbleMe: '#18181b',
      bubbleMeText: '#ffffff',
      bubbleThem: '#ffffff',
      bubbleThemText: '#09090b',
    },
    dark: {
      appBg: '#09090b',
      surface: '#121215',
      surfaceElevated: '#1e1e22',
      chatBg: '#0c0c0f',
      border: 'rgba(244, 244, 245, 0.1)',
      text: '#fafafa',
      textMuted: '#a1a1aa',
      accent: '#fafafa',
      accentSoft: 'rgba(250, 250, 250, 0.14)',
      accentText: '#09090b',
      bubbleMe: '#f4f4f5',
      bubbleMeText: '#09090b',
      bubbleThem: '#1f1f23',
      bubbleThemText: '#fafafa',
    },
  },
  {
    id: 'cyberpunk',
    name: 'Cyberpunk',
    tagline: 'Electric cobalt and ultraviolet on matte carbon',
    swatches: ['#a855f7', '#06b6d4', '#090714'],
    light: {
      appBg: '#f2f5ff',
      surface: '#ffffff',
      surfaceElevated: '#e6ecff',
      chatBg: '#ebf0ff',
      border: 'rgba(124, 58, 237, 0.15)',
      text: '#0f1029',
      textMuted: '#535584',
      accent: '#7c3aed',
      accentSoft: 'rgba(124, 58, 237, 0.14)',
      accentText: '#ffffff',
      bubbleMe: '#4f46e5',
      bubbleMeText: '#ffffff',
      bubbleThem: '#ffffff',
      bubbleThemText: '#0f1029',
      gradientBg:
        'linear-gradient(135deg, rgba(6,182,212,0.10) 0%, rgba(168,85,247,0.10) 100%)',
    },
    dark: {
      appBg: '#06050e',
      surface: '#0e0c1d',
      surfaceElevated: '#181530',
      chatBg: '#090816',
      border: 'rgba(56, 189, 248, 0.22)',
      text: '#f0f9ff',
      textMuted: '#99a8d1',
      accent: '#38bdf8',
      accentSoft: 'rgba(56, 189, 248, 0.2)',
      accentText: '#06050e',
      bubbleMe: '#9333ea',
      bubbleMeText: '#ffffff',
      bubbleThem: '#16142e',
      bubbleThemText: '#e0f2fe',
      gradientBg:
        'linear-gradient(145deg, rgba(168,85,247,0.16) 0%, rgba(6,182,212,0.14) 100%)',
    },
  },
  {
    id: 'custom',
    name: 'Custom',
    tagline: 'Craft every color, bubble, surface & wallpaper',
    swatches: ['#0ea5e9', '#ec4899', '#10b981'],
    light: {
      appBg: '#f8fafc',
      surface: '#ffffff',
      surfaceElevated: '#f1f5f9',
      chatBg: '#f1f5f9',
      border: 'rgba(15, 23, 42, 0.08)',
      text: '#0f172a',
      textMuted: '#64748b',
      accent: '#0ea5e9',
      accentSoft: 'rgba(14, 165, 233, 0.13)',
      accentText: '#ffffff',
      bubbleMe: '#0ea5e9',
      bubbleMeText: '#ffffff',
      bubbleThem: '#ffffff',
      bubbleThemText: '#0f172a',
    },
    dark: {
      appBg: '#0b0f19',
      surface: '#111827',
      surfaceElevated: '#1e293b',
      chatBg: '#0f172a',
      border: 'rgba(248, 250, 252, 0.09)',
      text: '#f8fafc',
      textMuted: '#94a3b8',
      accent: '#38bdf8',
      accentSoft: 'rgba(56, 189, 248, 0.2)',
      accentText: '#0b0f19',
      bubbleMe: '#0284c7',
      bubbleMeText: '#ffffff',
      bubbleThem: '#1e293b',
      bubbleThemText: '#f8fafc',
    },
  },
];

export const DEFAULT_CUSTOM_LIGHT_TOKENS: CustomThemeTokens = {
  appBg: '#f8fafc',
  surface: '#ffffff',
  chatBg: '#eef2ff',
  myBubble: '#4f46e5',
  theirBubble: '#ffffff',
  myBubbleText: '#ffffff',
  theirBubbleText: '#0f172a',
  accent: '#4f46e5',
  text: '#0f172a',
  mutedText: '#64748b',
  inputBg: '#f1f5f9',
  inputText: '#0f172a',
  navBg: '#ffffff',
  headerBg: '#ffffff',
  headerText: '#0f172a',
  buttonBg: '#4f46e5',
  buttonText: '#ffffff',
  iconColor: '#334155',
  borderColor: '#e2e8f0',
  cardBg: '#ffffff',
  onlineColor: '#10b981',
  wallpaper: '',
};

export const DEFAULT_CUSTOM_DARK_TOKENS: CustomThemeTokens = {
  appBg: '#0b0f19',
  surface: '#111827',
  chatBg: '#0f172a',
  myBubble: '#6366f1',
  theirBubble: '#1e293b',
  myBubbleText: '#ffffff',
  theirBubbleText: '#f8fafc',
  accent: '#818cf8',
  text: '#f8fafc',
  mutedText: '#94a3b8',
  inputBg: '#1e293b',
  inputText: '#f8fafc',
  navBg: '#111827',
  headerBg: '#111827',
  headerText: '#f8fafc',
  buttonBg: '#6366f1',
  buttonText: '#ffffff',
  iconColor: '#cbd5e1',
  borderColor: '#1f2937',
  cardBg: '#111827',
  onlineColor: '#34d399',
  wallpaper: '',
};

export const DEFAULT_CUSTOM_THEME: CustomThemeConfig = {
  ...DEFAULT_CUSTOM_LIGHT_TOKENS,
  lightOverrides: { ...DEFAULT_CUSTOM_LIGHT_TOKENS },
  darkOverrides: { ...DEFAULT_CUSTOM_DARK_TOKENS },
};

export const LITTLE_LOVE_MESSAGES = [
  'Just stopped everything to think about you.',
  'Sending you a quiet hug across the screen.',
  'My favorite notification is always your name.',
  'Hope your day feels as warm as you make mine.',
  'Counting down the moments until I see you next.',
  'You are my favorite place to come home to.',
  'Little reminder: you are deeply loved today.',
  'If I could bottle one feeling, it would be us.',
  'Thinking of your smile right this second.',
  'Here is a pocket full of love for the rest of your day.',
];

// ============================================================================
// WCAG 2.1 Color & Contrast Utilities
// ============================================================================

export function normalizeHex(hex: string | undefined, fallback = '#0f172a'): string {
  if (!hex) return fallback;
  const trimmed = hex.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const [, r, g, b] = trimmed;
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return fallback;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = normalizeHex(hex).slice(1);
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

export function getRelativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function getContrastRatio(fgHex: string, bgHex: string): number {
  const l1 = getRelativeLuminance(fgHex);
  const l2 = getRelativeLuminance(bgHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export function isDarkHex(hex: string): boolean {
  const [r, g, b] = hexToRgb(hex);
  return (r * 299 + g * 587 + b * 114) / 1000 < 145;
}

export function suggestAccessibleTextColor(bgHex: string): string {
  const whiteRatio = getContrastRatio('#ffffff', bgHex);
  const darkRatio = getContrastRatio('#0f172a', bgHex);
  return whiteRatio >= darkRatio ? '#ffffff' : '#0f172a';
}

export interface ContrastWarning {
  id: string;
  label: string;
  fgKey: keyof CustomThemeTokens;
  bgKey: keyof CustomThemeTokens;
  fgHex: string;
  bgHex: string;
  ratio: number;
  minRatio: number;
  suggestedFg: string;
}

export function auditCustomThemeContrast(tokens: CustomThemeTokens): ContrastWarning[] {
  const pairs: {
    id: string;
    label: string;
    fgKey: keyof CustomThemeTokens;
    bgKey: keyof CustomThemeTokens;
    minRatio: number;
  }[] = [
    { id: 'text-app', label: 'Primary Text on App Background', fgKey: 'text', bgKey: 'appBg', minRatio: 4.5 },
    { id: 'text-surface', label: 'Primary Text on Cards / Surface', fgKey: 'text', bgKey: 'surface', minRatio: 4.5 },
    { id: 'me-bubble', label: 'Sent Message Text on Sent Bubble', fgKey: 'myBubbleText', bgKey: 'myBubble', minRatio: 4.5 },
    { id: 'them-bubble', label: 'Received Text on Received Bubble', fgKey: 'theirBubbleText', bgKey: 'theirBubble', minRatio: 4.5 },
    { id: 'input', label: 'Input Text on Input Field', fgKey: 'inputText', bgKey: 'inputBg', minRatio: 4.5 },
    { id: 'button', label: 'Button Text on Button Background', fgKey: 'buttonText', bgKey: 'buttonBg', minRatio: 4.5 },
    { id: 'header', label: 'Header Text on Header Background', fgKey: 'headerText', bgKey: 'headerBg', minRatio: 4.5 },
  ];

  const warnings: ContrastWarning[] = [];
  for (const pair of pairs) {
    const fgHex = normalizeHex(tokens[pair.fgKey] as string | undefined, '#0f172a');
    const bgHex = normalizeHex(tokens[pair.bgKey] as string | undefined, '#ffffff');
    const ratio = getContrastRatio(fgHex, bgHex);
    if (ratio < pair.minRatio) {
      warnings.push({
        id: pair.id,
        label: pair.label,
        fgKey: pair.fgKey,
        bgKey: pair.bgKey,
        fgHex,
        bgHex,
        ratio: Math.round(ratio * 10) / 10,
        minRatio: pair.minRatio,
        suggestedFg: suggestAccessibleTextColor(bgHex),
      });
    }
  }
  return warnings;
}

export function resolveColorMode(mode: ColorMode): ResolvedColorMode {
  if (mode === 'light' || mode === 'dark') return mode;
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'dark';
}

export function getEffectiveCustomTokens(
  customTheme: CustomThemeConfig | undefined,
  resolvedMode: ResolvedColorMode
): CustomThemeTokens {
  const defaults =
    resolvedMode === 'dark' ? DEFAULT_CUSTOM_DARK_TOKENS : DEFAULT_CUSTOM_LIGHT_TOKENS;
  if (!customTheme) return { ...defaults };

  const modeOverrides =
    resolvedMode === 'dark' ? customTheme.darkOverrides : customTheme.lightOverrides;

  // Legacy custom themes (saved before lightOverrides/darkOverrides existed) apply cleanly
  if (modeOverrides && Object.keys(modeOverrides).length > 0) {
    return {
      ...defaults,
      ...modeOverrides,
      wallpaper: modeOverrides.wallpaper ?? customTheme.wallpaper ?? '',
    };
  }

  return {
    ...defaults,
    appBg: customTheme.appBg || defaults.appBg,
    surface: customTheme.surface || defaults.surface,
    chatBg: customTheme.chatBg || defaults.chatBg,
    myBubble: customTheme.myBubble || defaults.myBubble,
    theirBubble: customTheme.theirBubble || defaults.theirBubble,
    myBubbleText: customTheme.myBubbleText || suggestAccessibleTextColor(customTheme.myBubble || defaults.myBubble),
    theirBubbleText:
      customTheme.theirBubbleText || suggestAccessibleTextColor(customTheme.theirBubble || defaults.theirBubble),
    accent: customTheme.accent || defaults.accent,
    text: customTheme.text || defaults.text,
    mutedText: customTheme.mutedText || defaults.mutedText,
    inputBg: customTheme.inputBg || defaults.inputBg,
    inputText: customTheme.inputText || customTheme.text || defaults.inputText,
    navBg: customTheme.navBg || customTheme.surface || defaults.navBg,
    headerBg: customTheme.headerBg || customTheme.surface || defaults.headerBg,
    headerText: customTheme.headerText || customTheme.text || defaults.headerText,
    buttonBg: customTheme.buttonBg || customTheme.accent || defaults.buttonBg,
    buttonText: customTheme.buttonText || suggestAccessibleTextColor(customTheme.buttonBg || customTheme.accent || defaults.accent),
    iconColor: customTheme.iconColor || defaults.iconColor,
    borderColor: customTheme.borderColor || defaults.borderColor,
    cardBg: customTheme.cardBg || customTheme.surface || defaults.cardBg,
    onlineColor: customTheme.onlineColor || defaults.onlineColor,
    wallpaper: customTheme.wallpaper || '',
  };
}

function hydratePresetPalette(base: PresetPalette, resolvedMode: ResolvedColorMode): ThemePalette {
  return {
    ...base,
    inputBg: base.inputBg || base.surfaceElevated,
    inputText: base.inputText || base.text,
    navBg: base.navBg || base.surface,
    headerBg: base.headerBg || base.surface,
    headerText: base.headerText || base.text,
    buttonBg: base.buttonBg || base.accent,
    buttonText: base.buttonText || base.accentText,
    iconColor: base.iconColor || base.textMuted,
    cardBg: base.cardBg || base.surface,
    onlineColor: base.onlineColor || (resolvedMode === 'dark' ? '#34d399' : '#10b981'),
  };
}

export function resolvePalette(
  themeId: ThemeId,
  mode: ColorMode,
  customTheme?: CustomThemeConfig
): ThemePalette {
  const resolvedMode = resolveColorMode(mode);
  const found = VIBE_THEMES.find((t) => t.id === themeId) || VIBE_THEMES[0];
  const base = hydratePresetPalette(resolvedMode === 'dark' ? found.dark : found.light, resolvedMode);

  if (themeId === 'custom' && customTheme) {
    const tokens = getEffectiveCustomTokens(customTheme, resolvedMode);
    const accentHex = normalizeHex(tokens.accent, base.accent);
    const buttonHex = normalizeHex(tokens.buttonBg || accentHex, accentHex);
    const myBubbleHex = normalizeHex(tokens.myBubble, base.bubbleMe);
    const theirBubbleHex = normalizeHex(tokens.theirBubble, base.bubbleThem);
    const surfaceHex = normalizeHex(tokens.surface || base.surface, base.surface);

    return {
      ...base,
      appBg: normalizeHex(tokens.appBg, base.appBg),
      surface: surfaceHex,
      surfaceElevated: normalizeHex(tokens.inputBg || base.surfaceElevated, base.surfaceElevated),
      chatBg: normalizeHex(tokens.chatBg, base.chatBg),
      border: tokens.borderColor || base.border,
      text: normalizeHex(tokens.text, base.text),
      textMuted: normalizeHex(tokens.mutedText || base.textMuted, base.textMuted),
      accent: accentHex,
      accentSoft: `${accentHex}24`,
      accentText: normalizeHex(tokens.buttonText || suggestAccessibleTextColor(accentHex), '#ffffff'),
      bubbleMe: myBubbleHex,
      bubbleMeText: normalizeHex(tokens.myBubbleText || suggestAccessibleTextColor(myBubbleHex), '#ffffff'),
      bubbleThem: theirBubbleHex,
      bubbleThemText: normalizeHex(
        tokens.theirBubbleText || suggestAccessibleTextColor(theirBubbleHex),
        base.bubbleThemText
      ),
      inputBg: normalizeHex(tokens.inputBg || base.surfaceElevated, base.inputBg),
      inputText: normalizeHex(tokens.inputText || tokens.text, base.inputText),
      navBg: normalizeHex(tokens.navBg || surfaceHex, surfaceHex),
      headerBg: normalizeHex(tokens.headerBg || surfaceHex, surfaceHex),
      headerText: normalizeHex(tokens.headerText || tokens.text, base.headerText),
      buttonBg: buttonHex,
      buttonText: normalizeHex(tokens.buttonText || suggestAccessibleTextColor(buttonHex), '#ffffff'),
      iconColor: normalizeHex(tokens.iconColor || tokens.mutedText || base.textMuted, base.iconColor),
      cardBg: normalizeHex(tokens.cardBg || surfaceHex, surfaceHex),
      onlineColor: normalizeHex(tokens.onlineColor || base.onlineColor, base.onlineColor),
      wallpaper: tokens.wallpaper || '',
      wallpaperOpacity: tokens.wallpaper ? 0.35 : 0,
    };
  }
  return base;
}

export function applyThemeToDocument(
  themeId: ThemeId,
  mode: ColorMode,
  fontFamily: FontFamilyId,
  customTheme?: CustomThemeConfig,
  fontSize: FontSizeScale = 'md'
): ThemePalette {
  const resolvedMode = resolveColorMode(mode);
  const palette = resolvePalette(themeId, resolvedMode, customTheme);
  const root = document.documentElement;
  if (resolvedMode === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }

  const fontOpt = FONT_OPTIONS.find((f) => f.id === fontFamily) || FONT_OPTIONS[0];
  const sizeOpt = FONT_SIZE_OPTIONS.find((s) => s.id === fontSize) || FONT_SIZE_OPTIONS[1];

  root.style.setProperty('--vibe-app-bg', palette.appBg);
  root.style.setProperty('--vibe-surface', palette.surface);
  root.style.setProperty('--vibe-surface-elevated', palette.surfaceElevated);
  root.style.setProperty('--vibe-chat-bg', palette.chatBg);
  root.style.setProperty('--vibe-border', palette.border);
  root.style.setProperty('--vibe-text', palette.text);
  root.style.setProperty('--vibe-text-muted', palette.textMuted);
  root.style.setProperty('--vibe-accent', palette.accent);
  root.style.setProperty('--vibe-accent-soft', palette.accentSoft);
  root.style.setProperty('--vibe-accent-text', palette.accentText);
  root.style.setProperty('--vibe-bubble-me', palette.bubbleMe);
  root.style.setProperty('--vibe-bubble-me-text', palette.bubbleMeText);
  root.style.setProperty('--vibe-bubble-them', palette.bubbleThem);
  root.style.setProperty('--vibe-bubble-them-text', palette.bubbleThemText);
  root.style.setProperty('--vibe-input-bg', palette.inputBg);
  root.style.setProperty('--vibe-input-text', palette.inputText);
  root.style.setProperty('--vibe-nav-bg', palette.navBg);
  root.style.setProperty('--vibe-header-bg', palette.headerBg);
  root.style.setProperty('--vibe-header-text', palette.headerText);
  root.style.setProperty('--vibe-button-bg', palette.buttonBg);
  root.style.setProperty('--vibe-button-text', palette.buttonText);
  root.style.setProperty('--vibe-icon', palette.iconColor);
  root.style.setProperty('--vibe-card-bg', palette.cardBg);
  root.style.setProperty('--vibe-online', palette.onlineColor);
  root.style.setProperty('--vibe-font', fontOpt.css);
  root.style.setProperty('--vibe-display-font', fontOpt.displayCss);
  root.style.setProperty('--vibe-font-scale', String(sizeOpt.scale));
  root.style.fontSize = `${sizeOpt.px}px`;

  // Sync browser & Android native status/navigation bar colors dynamically
  const barBg = normalizeHex(palette.headerBg, palette.surface);
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', barBg);
  }
  syncAndroidSystemBars(barBg, !isDarkHex(barBg));

  return palette;
}
