import { ColorMode, CustomThemeConfig, FontFamilyId, ThemeId } from '../types/vibe';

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
  wallpaper?: string;
  wallpaperOpacity?: number;
  gradientBg?: string;
}

export interface VibeTheme {
  id: ThemeId;
  name: string;
  tagline: string;
  isRomantic?: boolean;
  swatches: [string, string, string];
  light: ThemePalette;
  dark: ThemePalette;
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

export const FONT_OPTIONS: { id: FontFamilyId; label: string; sample: string; css: string; displayCss: string }[] = [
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
      gradientBg: 'linear-gradient(155deg, rgba(251,146,60,0.12) 0%, rgba(236,72,153,0.10) 55%, rgba(147,51,234,0.10) 100%)',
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
      gradientBg: 'linear-gradient(155deg, rgba(249,115,22,0.12) 0%, rgba(219,39,119,0.12) 55%, rgba(126,34,206,0.16) 100%)',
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
      gradientBg: 'linear-gradient(180deg, rgba(216,180,254,0.18) 0%, rgba(250,245,255,0.4) 100%)',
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
      gradientBg: 'linear-gradient(135deg, rgba(6,182,212,0.10) 0%, rgba(168,85,247,0.10) 100%)',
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
      gradientBg: 'linear-gradient(145deg, rgba(168,85,247,0.16) 0%, rgba(6,182,212,0.14) 100%)',
    },
  },
  {
    id: 'custom',
    name: 'Custom',
    tagline: 'Craft your own colors, bubbles & chat wallpaper',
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

export const DEFAULT_CUSTOM_THEME: CustomThemeConfig = {
  appBg: '#f8fafc',
  chatBg: '#eef2ff',
  myBubble: '#4f46e5',
  theirBubble: '#ffffff',
  accent: '#4f46e5',
  text: '#0f172a',
  wallpaper: '',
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

function isDarkHex(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 < 150;
}

export function resolvePalette(
  themeId: ThemeId,
  mode: ColorMode,
  customTheme?: CustomThemeConfig
): ThemePalette {
  const found = VIBE_THEMES.find((t) => t.id === themeId) || VIBE_THEMES[0];
  const base = mode === 'dark' ? found.dark : found.light;
  if (themeId === 'custom' && customTheme) {
    const meDark = isDarkHex(customTheme.myBubble);
    const themDark = isDarkHex(customTheme.theirBubble);
    const accentDark = isDarkHex(customTheme.accent);
    return {
      ...base,
      appBg: customTheme.appBg || base.appBg,
      chatBg: customTheme.chatBg || base.chatBg,
      accent: customTheme.accent || base.accent,
      accentText: accentDark ? '#ffffff' : '#0f172a',
      accentSoft: `${customTheme.accent || base.accent}24`,
      bubbleMe: customTheme.myBubble || base.bubbleMe,
      bubbleMeText: meDark ? '#ffffff' : '#0f172a',
      bubbleThem: customTheme.theirBubble || base.bubbleThem,
      bubbleThemText: themDark ? '#ffffff' : '#0f172a',
      text: customTheme.text || base.text,
      wallpaper: customTheme.wallpaper || '',
      wallpaperOpacity: customTheme.wallpaper ? 0.35 : 0,
    };
  }
  return base;
}

export function applyThemeToDocument(
  themeId: ThemeId,
  mode: ColorMode,
  fontFamily: FontFamilyId,
  customTheme?: CustomThemeConfig
): ThemePalette {
  const palette = resolvePalette(themeId, mode, customTheme);
  const root = document.documentElement;
  if (mode === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
  const fontOpt = FONT_OPTIONS.find((f) => f.id === fontFamily) || FONT_OPTIONS[0];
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
  root.style.setProperty('--vibe-font', fontOpt.css);
  root.style.setProperty('--vibe-display-font', fontOpt.displayCss);

  // Sync browser status bar theme-color dynamically
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', palette.accent);
  }
  return palette;
}
