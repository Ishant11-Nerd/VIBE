import {
  ColorMode,
  CustomThemeConfig,
  CustomThemeTokens,
  FontFamilyId,
  FontSizeScale,
  ResolvedColorMode,
  ThemeId,
  TypographyConfig,
} from '../types/vibe';
import { syncAndroidSystemBars } from './nativeAuth';

import loveBg from '../assets/images/vibe_love_wallpaper_1797181400042.jpg';
import midnightBg from '../assets/images/vibe_midnight_wallpaper_1797181426579.jpg';
import oceanBg from '../assets/images/vibe_ocean_wallpaper_1797181399886.jpg';
import forestBg from '../assets/images/vibe_forest_wallpaper_1797181399974.jpg';

export interface ThemePalette extends CustomThemeTokens {
  accentSoft: string;
  wallpaper?: string;
  wallpaperOpacity?: number;
  gradientBg?: string;
}

export interface CoreThemePalette {
  appBg: string;
  surface: string;
  surfaceElevated: string;
  cardBg: string;
  headerBg: string;
  headerText: string;
  navBg: string;
  chatBg: string;
  border: string;
  text: string;
  textMuted: string;
  accent: string;
  accentSoft: string;
  accentText: string;
  buttonBg: string;
  buttonText: string;
  iconColor: string;
  inputBg: string;
  inputText: string;
  bubbleMe: string;
  bubbleMeText: string;
  bubbleThem: string;
  bubbleThemText: string;
  wallpaper?: string;
  wallpaperOpacity?: number;
  gradientBg?: string;
}

export interface VibeThemeDefinition {
  id: ThemeId;
  name: string;
  tagline: string;
  badge?: string;
  previewSwatches: [string, string, string];
  light: CoreThemePalette;
  dark: CoreThemePalette;
}

export const DEFAULT_CUSTOM_LIGHT_TOKENS: CustomThemeTokens = {
  appBg: '#f6f7fb',
  secondaryBg: '#eef1f7',
  surface: '#ffffff',
  surfaceElevated: '#f1f5f9',
  cardBg: '#ffffff',
  headerBg: '#ffffff',
  headerText: '#0f172a',
  navBg: '#ffffff',
  sidebarBg: '#ffffff',
  navActiveColor: '#2563eb',
  navInactiveColor: '#64748b',
  searchBg: '#f1f5f9',
  dialogBg: '#ffffff',
  border: 'rgba(15, 23, 42, 0.09)',
  accent: '#2563eb',
  accentText: '#ffffff',
  buttonBg: '#2563eb',
  buttonText: '#ffffff',
  fabBg: '#2563eb',
  fabText: '#ffffff',
  iconColor: '#475569',
  text: '#0f172a',
  textMuted: '#64748b',
  inputBg: '#f1f5f9',
  inputText: '#0f172a',
  scrollbarThumb: 'rgba(100, 116, 139, 0.35)',

  chatBg: '#eef2f8',
  bubbleMe: '#2563eb',
  bubbleMeText: '#ffffff',
  bubbleThem: '#ffffff',
  bubbleThemText: '#0f172a',
  timestampColor: '#64748b',
  replyBg: 'rgba(15, 23, 42, 0.07)',
  replyBorder: '#2563eb',
  reactionBg: '#ffffff',
  voiceBg: 'rgba(15, 23, 42, 0.07)',
  voiceWaveColor: '#2563eb',
  mediaBg: 'rgba(15, 23, 42, 0.06)',
  fileCardBg: 'rgba(15, 23, 42, 0.07)',
  composerBg: '#ffffff',
  sendBtnBg: '#2563eb',
  sendBtnText: '#ffffff',
  typingColor: '#2563eb',
  readReceiptColor: '#0284c7',
};

export const DEFAULT_CUSTOM_DARK_TOKENS: CustomThemeTokens = {
  appBg: '#0b0f19',
  secondaryBg: '#0f1625',
  surface: '#111827',
  surfaceElevated: '#1b2436',
  cardBg: '#151e30',
  headerBg: '#111827',
  headerText: '#f8fafc',
  navBg: '#0f1625',
  sidebarBg: '#0f1625',
  navActiveColor: '#3b82f6',
  navInactiveColor: '#94a3b8',
  searchBg: '#1b2436',
  dialogBg: '#111827',
  border: 'rgba(248, 250, 252, 0.1)',
  accent: '#3b82f6',
  accentText: '#ffffff',
  buttonBg: '#2563eb',
  buttonText: '#ffffff',
  fabBg: '#2563eb',
  fabText: '#ffffff',
  iconColor: '#94a3b8',
  text: '#f8fafc',
  textMuted: '#94a3b8',
  inputBg: '#1b2436',
  inputText: '#f8fafc',
  scrollbarThumb: 'rgba(148, 163, 184, 0.3)',

  chatBg: '#090d16',
  bubbleMe: '#2563eb',
  bubbleMeText: '#ffffff',
  bubbleThem: '#1b2436',
  bubbleThemText: '#f1f5f9',
  timestampColor: '#94a3b8',
  replyBg: 'rgba(255, 255, 255, 0.09)',
  replyBorder: '#3b82f6',
  reactionBg: '#151e30',
  voiceBg: 'rgba(255, 255, 255, 0.08)',
  voiceWaveColor: '#60a5fa',
  mediaBg: 'rgba(255, 255, 255, 0.05)',
  fileCardBg: 'rgba(255, 255, 255, 0.08)',
  composerBg: '#111827',
  sendBtnBg: '#2563eb',
  sendBtnText: '#ffffff',
  typingColor: '#60a5fa',
  readReceiptColor: '#7dd3fc',
};

export const DEFAULT_CUSTOM_THEME: CustomThemeConfig = {
  ...DEFAULT_CUSTOM_DARK_TOKENS,
  wallpaper: '',
  wallpaperOpacity: 0.32,
  lightOverrides: { ...DEFAULT_CUSTOM_LIGHT_TOKENS },
  darkOverrides: { ...DEFAULT_CUSTOM_DARK_TOKENS },
};

// ============================================================================
// Color Math & Conversion Utilities (HEX, RGB, HSL, Opacity, WCAG 2.1)
// ============================================================================

export interface RgbColor {
  r: number;
  g: number;
  b: number;
  a: number;
}

export interface HslColor {
  h: number; // 0-360
  s: number; // 0-100
  l: number; // 0-100
  a: number; // 0-1
}

export function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

export function normalizeHexColor(value: string | undefined, fallback: string): string {
  if (!value) return fallback;
  const trimmed = value.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const r = trimmed[1];
    const g = trimmed[2];
    const b = trimmed[3];
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return fallback;
}

export function parseCssColor(value: string | undefined, fallbackHex = '#2563eb'): RgbColor {
  const raw = (value || '').trim();
  const rgbaMatch = raw.match(
    /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*([0-9]*\.?[0-9]+))?\s*\)$/i
  );
  if (rgbaMatch) {
    return {
      r: clamp(Number(rgbaMatch[1]), 0, 255),
      g: clamp(Number(rgbaMatch[2]), 0, 255),
      b: clamp(Number(rgbaMatch[3]), 0, 255),
      a: rgbaMatch[4] !== undefined ? clamp(Number(rgbaMatch[4]), 0, 1) : 1,
    };
  }
  const hex8 = raw.match(/^#([0-9a-fA-F]{8})$/);
  if (hex8) {
    const h = hex8[1];
    return {
      r: parseInt(h.slice(0, 2), 16),
      g: parseInt(h.slice(2, 4), 16),
      b: parseInt(h.slice(4, 6), 16),
      a: Math.round((parseInt(h.slice(6, 8), 16) / 255) * 100) / 100,
    };
  }
  const hex = normalizeHexColor(raw, normalizeHexColor(fallbackHex, '#2563eb'));
  return {
    r: parseInt(hex.slice(1, 3), 16),
    g: parseInt(hex.slice(3, 5), 16),
    b: parseInt(hex.slice(5, 7), 16),
    a: 1,
  };
}

export function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function formatCssColor(r: number, g: number, b: number, a = 1): string {
  const alpha = Math.round(clamp(a, 0, 1) * 100) / 100;
  if (alpha >= 0.995) {
    return rgbToHex(r, g, b);
  }
  return `rgba(${clamp(Math.round(r), 0, 255)}, ${clamp(Math.round(g), 0, 255)}, ${clamp(
    Math.round(b),
    0,
    255
  )}, ${alpha})`;
}

export function rgbToHsl(r: number, g: number, b: number, a = 1): HslColor {
  const rn = clamp(r, 0, 255) / 255;
  const gn = clamp(g, 0, 255) / 255;
  const bn = clamp(b, 0, 255) / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      default:
        h = (rn - gn) / d + 4;
        break;
    }
    h /= 6;
  }
  return {
    h: Math.round(h * 360),
    s: Math.round(s * 100),
    l: Math.round(l * 100),
    a,
  };
}

export function hslToRgb(h: number, s: number, l: number, a = 1): RgbColor {
  const hn = (((h % 360) + 360) % 360) / 360;
  const sn = clamp(s, 0, 100) / 100;
  const ln = clamp(l, 0, 100) / 100;
  if (sn === 0) {
    const v = Math.round(ln * 255);
    return { r: v, g: v, b: v, a };
  }
  const hue2rgb = (p: number, q: number, t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn;
  const p = 2 * ln - q;
  return {
    r: Math.round(hue2rgb(p, q, hn + 1 / 3) * 255),
    g: Math.round(hue2rgb(p, q, hn) * 255),
    b: Math.round(hue2rgb(p, q, hn - 1 / 3) * 255),
    a,
  };
}

export function hexToRgba(color: string, alpha: number): string {
  const { r, g, b } = parseCssColor(color);
  return `rgba(${r}, ${g}, ${b}, ${clamp(alpha, 0, 1)})`;
}

function compositeRgbOver(fg: RgbColor, bg: RgbColor): RgbColor {
  const a = clamp(fg.a, 0, 1);
  if (a >= 0.999) return { r: fg.r, g: fg.g, b: fg.b, a: 1 };
  return {
    r: Math.round(fg.r * a + bg.r * (1 - a)),
    g: Math.round(fg.g * a + bg.g * (1 - a)),
    b: Math.round(fg.b * a + bg.b * (1 - a)),
    a: 1,
  };
}

function rgbLuminance(rgb: RgbColor): number {
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(rgb.r) + 0.7152 * toLinear(rgb.g) + 0.0722 * toLinear(rgb.b);
}

export function relativeLuminance(color: string): number {
  return rgbLuminance(parseCssColor(color));
}

export function contrastRatio(foreground: string, background: string, baseCanvas = '#ffffff'): number {
  const baseRgb = parseCssColor(baseCanvas, '#ffffff');
  const bgRgb = compositeRgbOver(parseCssColor(background), baseRgb);
  const fgRgb = compositeRgbOver(parseCssColor(foreground), bgRgb);
  const l1 = rgbLuminance(fgRgb);
  const l2 = rgbLuminance(bgRgb);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export function suggestContrastingColor(backgroundHex: string, baseCanvas = '#ffffff'): string {
  const whiteRatio = contrastRatio('#ffffff', backgroundHex, baseCanvas);
  const darkRatio = contrastRatio('#0f172a', backgroundHex, baseCanvas);
  return whiteRatio >= darkRatio ? '#ffffff' : '#0f172a';
}

export interface ContrastWarning {
  id: string;
  label: string;
  fgKey: keyof CustomThemeTokens;
  bgKey: keyof CustomThemeTokens;
  ratio: number;
  minRatio: number;
  suggestedColor: string;
}

export function auditCustomThemeContrast(tokens: CustomThemeTokens): ContrastWarning[] {
  const baseCanvas = tokens.appBg || '#ffffff';
  const checks: {
    id: string;
    label: string;
    fgKey: keyof CustomThemeTokens;
    bgKey: keyof CustomThemeTokens;
    minRatio: number;
  }[] = [
    { id: 'appText', label: 'Primary Text on App Background', fgKey: 'text', bgKey: 'appBg', minRatio: 4.5 },
    { id: 'cardText', label: 'Primary Text on Cards', fgKey: 'text', bgKey: 'cardBg', minRatio: 4.5 },
    { id: 'dialogText', label: 'Text on Dialogs & Popups', fgKey: 'text', bgKey: 'dialogBg', minRatio: 4.5 },
    { id: 'headerText', label: 'Header Title on Header', fgKey: 'headerText', bgKey: 'headerBg', minRatio: 4.5 },
    { id: 'bubbleMe', label: 'Sent Message Text on Bubble', fgKey: 'bubbleMeText', bgKey: 'bubbleMe', minRatio: 4.5 },
    { id: 'bubbleThem', label: 'Received Message Text on Bubble', fgKey: 'bubbleThemText', bgKey: 'bubbleThem', minRatio: 4.5 },
    { id: 'buttonText', label: 'Button Label on Button', fgKey: 'buttonText', bgKey: 'buttonBg', minRatio: 4.5 },
    { id: 'sendBtnText', label: 'Send Icon on Send Button', fgKey: 'sendBtnText', bgKey: 'sendBtnBg', minRatio: 3.5 },
    { id: 'fabText', label: 'FAB Icon on Floating Action Button', fgKey: 'fabText', bgKey: 'fabBg', minRatio: 3.5 },
    { id: 'inputText', label: 'Input Text on Input Field', fgKey: 'inputText', bgKey: 'inputBg', minRatio: 4.5 },
    { id: 'navActive', label: 'Active Nav Item on Navigation', fgKey: 'navActiveColor', bgKey: 'navBg', minRatio: 3.0 },
    { id: 'mutedText', label: 'Secondary Text on Surface', fgKey: 'textMuted', bgKey: 'surface', minRatio: 3.0 },
  ];

  const warnings: ContrastWarning[] = [];
  for (const check of checks) {
    const fg = tokens[check.fgKey];
    const bg = tokens[check.bgKey];
    const ratio = contrastRatio(fg, bg, baseCanvas);
    if (ratio < check.minRatio) {
      warnings.push({
        id: check.id,
        label: check.label,
        fgKey: check.fgKey,
        bgKey: check.bgKey,
        ratio: Math.round(ratio * 100) / 100,
        minRatio: check.minRatio,
        suggestedColor: suggestContrastingColor(bg, baseCanvas),
      });
    }
  }
  return warnings;
}

function expandCorePalette(core: CoreThemePalette, mode: ResolvedColorMode): ThemePalette {
  const isDark = mode === 'dark';
  return {
    ...core,
    secondaryBg: core.surfaceElevated,
    sidebarBg: core.navBg,
    navActiveColor: core.accent,
    navInactiveColor: core.textMuted,
    searchBg: core.inputBg,
    dialogBg: core.surface,
    fabBg: core.buttonBg,
    fabText: core.buttonText,
    scrollbarThumb: isDark ? 'rgba(148, 163, 184, 0.32)' : 'rgba(100, 116, 139, 0.35)',
    timestampColor: core.textMuted,
    replyBg: isDark ? 'rgba(255, 255, 255, 0.09)' : 'rgba(15, 23, 42, 0.07)',
    replyBorder: core.accent,
    reactionBg: core.cardBg,
    voiceBg: isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.07)',
    voiceWaveColor: core.accent,
    mediaBg: isDark ? 'rgba(255, 255, 255, 0.05)' : 'rgba(15, 23, 42, 0.06)',
    fileCardBg: isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.07)',
    composerBg: core.surface,
    sendBtnBg: core.buttonBg,
    sendBtnText: core.buttonText,
    typingColor: core.accent,
    readReceiptColor: isDark ? '#7dd3fc' : '#0284c7',
  };
}

export const VIBE_THEMES: VibeThemeDefinition[] = [
  {
    id: 'default',
    name: 'VIBE Classic',
    tagline: 'Crisp sapphire accents with calm neutral surfaces',
    previewSwatches: ['#2563eb', '#eef2f8', '#0f172a'],
    light: {
      appBg: '#f6f7fb',
      surface: '#ffffff',
      surfaceElevated: '#f1f5f9',
      cardBg: '#ffffff',
      headerBg: '#ffffff',
      headerText: '#0f172a',
      navBg: '#ffffff',
      chatBg: '#eef2f8',
      border: 'rgba(15, 23, 42, 0.08)',
      text: '#0f172a',
      textMuted: '#64748b',
      accent: '#2563eb',
      accentSoft: 'rgba(37, 99, 235, 0.12)',
      accentText: '#ffffff',
      buttonBg: '#2563eb',
      buttonText: '#ffffff',
      iconColor: '#475569',
      inputBg: '#f1f5f9',
      inputText: '#0f172a',
      bubbleMe: '#2563eb',
      bubbleMeText: '#ffffff',
      bubbleThem: '#ffffff',
      bubbleThemText: '#0f172a',
    },
    dark: {
      appBg: '#0b0f19',
      surface: '#111827',
      surfaceElevated: '#1b2436',
      cardBg: '#151e30',
      headerBg: '#111827',
      headerText: '#f8fafc',
      navBg: '#0f1625',
      chatBg: '#090d16',
      border: 'rgba(248, 250, 252, 0.09)',
      text: '#f8fafc',
      textMuted: '#94a3b8',
      accent: '#3b82f6',
      accentSoft: 'rgba(59, 130, 246, 0.16)',
      accentText: '#ffffff',
      buttonBg: '#3b82f6',
      buttonText: '#ffffff',
      iconColor: '#94a3b8',
      inputBg: '#1b2436',
      inputText: '#f8fafc',
      bubbleMe: '#2563eb',
      bubbleMeText: '#ffffff',
      bubbleThem: '#1b2436',
      bubbleThemText: '#f1f5f9',
    },
  },
  {
    id: 'love',
    name: 'Love & Romance',
    tagline: 'Blush rose tones, warm petals & subtle floating hearts',
    badge: 'Couple Favorite',
    previewSwatches: ['#e11d48', '#fff1f4', '#fb7185'],
    light: {
      appBg: '#fff7f9',
      surface: '#ffffff',
      surfaceElevated: '#ffe8ee',
      cardBg: '#fffbfd',
      headerBg: '#fff5f7',
      headerText: '#3b1020',
      navBg: '#fff7f9',
      chatBg: '#fff0f4',
      border: 'rgba(225, 29, 72, 0.14)',
      text: '#3b1020',
      textMuted: '#8f475e',
      accent: '#e11d48',
      accentSoft: 'rgba(225, 29, 72, 0.12)',
      accentText: '#ffffff',
      buttonBg: '#e11d48',
      buttonText: '#ffffff',
      iconColor: '#be123c',
      inputBg: '#ffe8ee',
      inputText: '#3b1020',
      bubbleMe: '#e11d48',
      bubbleMeText: '#ffffff',
      bubbleThem: '#ffffff',
      bubbleThemText: '#3b1020',
      wallpaper: loveBg,
      wallpaperOpacity: 0.36,
      gradientBg: 'linear-gradient(155deg, rgba(255,241,245,0.88) 0%, rgba(255,228,236,0.72) 100%)',
    },
    dark: {
      appBg: '#180910',
      surface: '#230e18',
      surfaceElevated: '#311524',
      cardBg: '#29111d',
      headerBg: '#230e18',
      headerText: '#fff1f4',
      navBg: '#1d0b14',
      chatBg: '#14070d',
      border: 'rgba(251, 113, 133, 0.18)',
      text: '#fff1f4',
      textMuted: '#dda3b4',
      accent: '#f43f5e',
      accentSoft: 'rgba(244, 63, 94, 0.2)',
      accentText: '#ffffff',
      buttonBg: '#f43f5e',
      buttonText: '#ffffff',
      iconColor: '#fda4af',
      inputBg: '#311524',
      inputText: '#fff1f4',
      bubbleMe: '#e11d48',
      bubbleMeText: '#ffffff',
      bubbleThem: '#301422',
      bubbleThemText: '#ffe4ea',
      wallpaper: loveBg,
      wallpaperOpacity: 0.14,
      gradientBg: 'linear-gradient(155deg, rgba(24,9,16,0.9) 0%, rgba(44,15,29,0.82) 100%)',
    },
  },
  {
    id: 'midnight',
    name: 'Midnight Galaxy',
    tagline: 'Deep obsidian sky with starlight indigo glow',
    previewSwatches: ['#6366f1', '#070a18', '#a5b4fc'],
    light: {
      appBg: '#f3f4fc',
      surface: '#ffffff',
      surfaceElevated: '#e7eaf8',
      cardBg: '#fafbff',
      headerBg: '#f7f8fe',
      headerText: '#141736',
      navBg: '#f7f8fe',
      chatBg: '#eaedf9',
      border: 'rgba(67, 56, 202, 0.14)',
      text: '#141736',
      textMuted: '#575c8a',
      accent: '#4f46e5',
      accentSoft: 'rgba(79, 70, 229, 0.12)',
      accentText: '#ffffff',
      buttonBg: '#4f46e5',
      buttonText: '#ffffff',
      iconColor: '#4338ca',
      inputBg: '#e7eaf8',
      inputText: '#141736',
      bubbleMe: '#4f46e5',
      bubbleMeText: '#ffffff',
      bubbleThem: '#ffffff',
      bubbleThemText: '#141736',
      wallpaper: midnightBg,
      wallpaperOpacity: 0.14,
    },
    dark: {
      appBg: '#050712',
      surface: '#0c1024',
      surfaceElevated: '#151c3b',
      cardBg: '#101630',
      headerBg: '#0c1024',
      headerText: '#eef2ff',
      navBg: '#090c1d',
      chatBg: '#04060f',
      border: 'rgba(165, 180, 252, 0.14)',
      text: '#eef2ff',
      textMuted: '#99a3d1',
      accent: '#818cf8',
      accentSoft: 'rgba(129, 140, 248, 0.2)',
      accentText: '#090c1c',
      buttonBg: '#6366f1',
      buttonText: '#ffffff',
      iconColor: '#a5b4fc',
      inputBg: '#151c3b',
      inputText: '#eef2ff',
      bubbleMe: '#4f46e5',
      bubbleMeText: '#ffffff',
      bubbleThem: '#141b38',
      bubbleThemText: '#e0e7ff',
      wallpaper: midnightBg,
      wallpaperOpacity: 0.38,
    },
  },
  {
    id: 'ocean',
    name: 'Ocean Breeze',
    tagline: 'Coastal teal waters and sunlit seafoam clarity',
    previewSwatches: ['#0891b2', '#ecfeff', '#22d3ee'],
    light: {
      appBg: '#f1fbfd',
      surface: '#ffffff',
      surfaceElevated: '#dff6fa',
      cardBg: '#f9feff',
      headerBg: '#f5fcfd',
      headerText: '#0c2b36',
      navBg: '#f5fcfd',
      chatBg: '#e6f7fa',
      border: 'rgba(8, 145, 178, 0.14)',
      text: '#0c2b36',
      textMuted: '#427080',
      accent: '#0891b2',
      accentSoft: 'rgba(8, 145, 178, 0.12)',
      accentText: '#ffffff',
      buttonBg: '#0891b2',
      buttonText: '#ffffff',
      iconColor: '#0e7490',
      inputBg: '#dff6fa',
      inputText: '#0c2b36',
      bubbleMe: '#0891b2',
      bubbleMeText: '#ffffff',
      bubbleThem: '#ffffff',
      bubbleThemText: '#0c2b36',
      wallpaper: oceanBg,
      wallpaperOpacity: 0.34,
    },
    dark: {
      appBg: '#06151c',
      surface: '#0b222d',
      surfaceElevated: '#123241',
      cardBg: '#0e2936',
      headerBg: '#0b222d',
      headerText: '#ecfeff',
      navBg: '#081b24',
      chatBg: '#051117',
      border: 'rgba(34, 211, 238, 0.15)',
      text: '#ecfeff',
      textMuted: '#89bac7',
      accent: '#22d3ee',
      accentSoft: 'rgba(34, 211, 238, 0.18)',
      accentText: '#06202a',
      buttonBg: '#0891b2',
      buttonText: '#ffffff',
      iconColor: '#67e8f9',
      inputBg: '#123241',
      inputText: '#ecfeff',
      bubbleMe: '#0891b2',
      bubbleMeText: '#ffffff',
      bubbleThem: '#11303f',
      bubbleThemText: '#cffafe',
      wallpaper: oceanBg,
      wallpaperOpacity: 0.16,
    },
  },
  {
    id: 'sunset',
    name: 'Sunset Glow',
    tagline: 'Golden hour apricot, amber silk & warm dusk',
    previewSwatches: ['#ea580c', '#fff7ed', '#fb923c'],
    light: {
      appBg: '#fffaf4',
      surface: '#ffffff',
      surfaceElevated: '#ffedd8',
      cardBg: '#fffdf9',
      headerBg: '#fff8ef',
      headerText: '#381a08',
      navBg: '#fff8ef',
      chatBg: '#fff1e2',
      border: 'rgba(234, 88, 12, 0.15)',
      text: '#381a08',
      textMuted: '#8c5532',
      accent: '#ea580c',
      accentSoft: 'rgba(234, 88, 12, 0.13)',
      accentText: '#ffffff',
      buttonBg: '#ea580c',
      buttonText: '#ffffff',
      iconColor: '#c2410c',
      inputBg: '#ffedd8',
      inputText: '#381a08',
      bubbleMe: '#ea580c',
      bubbleMeText: '#ffffff',
      bubbleThem: '#ffffff',
      bubbleThemText: '#381a08',
      gradientBg: 'linear-gradient(155deg, rgba(255,237,213,0.9) 0%, rgba(254,215,170,0.68) 100%)',
    },
    dark: {
      appBg: '#1a0e09',
      surface: '#26150e',
      surfaceElevated: '#382015',
      cardBg: '#2e1911',
      headerBg: '#26150e',
      headerText: '#fff7ed',
      navBg: '#20110b',
      chatBg: '#150b07',
      border: 'rgba(251, 146, 60, 0.17)',
      text: '#fff7ed',
      textMuted: '#d6a485',
      accent: '#fb923c',
      accentSoft: 'rgba(251, 146, 60, 0.2)',
      accentText: '#241005',
      buttonBg: '#ea580c',
      buttonText: '#ffffff',
      iconColor: '#fdba74',
      inputBg: '#382015',
      inputText: '#fff7ed',
      bubbleMe: '#ea580c',
      bubbleMeText: '#ffffff',
      bubbleThem: '#351e14',
      bubbleThemText: '#ffedd5',
      gradientBg: 'linear-gradient(155deg, rgba(38,21,14,0.92) 0%, rgba(74,29,14,0.65) 100%)',
    },
  },
  {
    id: 'forest',
    name: 'Forest Calm',
    tagline: 'Botanical sage, pine mist & grounded serenity',
    previewSwatches: ['#15803d', '#f2fbf5', '#4ade80'],
    light: {
      appBg: '#f3faf5',
      surface: '#ffffff',
      surfaceElevated: '#e2f4e8',
      cardBg: '#fafdfb',
      headerBg: '#f5fbf7',
      headerText: '#0f2918',
      navBg: '#f5fbf7',
      chatBg: '#e7f5ec',
      border: 'rgba(21, 128, 61, 0.14)',
      text: '#0f2918',
      textMuted: '#486e54',
      accent: '#15803d',
      accentSoft: 'rgba(21, 128, 61, 0.12)',
      accentText: '#ffffff',
      buttonBg: '#15803d',
      buttonText: '#ffffff',
      iconColor: '#166534',
      inputBg: '#e2f4e8',
      inputText: '#0f2918',
      bubbleMe: '#15803d',
      bubbleMeText: '#ffffff',
      bubbleThem: '#ffffff',
      bubbleThemText: '#0f2918',
      wallpaper: forestBg,
      wallpaperOpacity: 0.34,
    },
    dark: {
      appBg: '#08140d',
      surface: '#0e2016',
      surfaceElevated: '#173222',
      cardBg: '#12281b',
      headerBg: '#0e2016',
      headerText: '#ecfdf5',
      navBg: '#0a1911',
      chatBg: '#06100a',
      border: 'rgba(74, 222, 128, 0.15)',
      text: '#ecfdf5',
      textMuted: '#8eb89d',
      accent: '#4ade80',
      accentSoft: 'rgba(74, 222, 128, 0.18)',
      accentText: '#052110',
      buttonBg: '#16a34a',
      buttonText: '#ffffff',
      iconColor: '#86efac',
      inputBg: '#173222',
      inputText: '#ecfdf5',
      bubbleMe: '#15803d',
      bubbleMeText: '#ffffff',
      bubbleThem: '#163021',
      bubbleThemText: '#dcfce7',
      wallpaper: forestBg,
      wallpaperOpacity: 0.18,
    },
  },
  {
    id: 'lavender',
    name: 'Lavender Dream',
    tagline: 'Soft lilac clouds with dreamy violet poise',
    previewSwatches: ['#7c3aed', '#f8f5ff', '#c4b5fd'],
    light: {
      appBg: '#faf7ff',
      surface: '#ffffff',
      surfaceElevated: '#efe9ff',
      cardBg: '#fdfcff',
      headerBg: '#fbf9ff',
      headerText: '#231342',
      navBg: '#fbf9ff',
      chatBg: '#f2ecff',
      border: 'rgba(124, 58, 237, 0.14)',
      text: '#231342',
      textMuted: '#6a5594',
      accent: '#7c3aed',
      accentSoft: 'rgba(124, 58, 237, 0.12)',
      accentText: '#ffffff',
      buttonBg: '#7c3aed',
      buttonText: '#ffffff',
      iconColor: '#6d28d9',
      inputBg: '#efe9ff',
      inputText: '#231342',
      bubbleMe: '#7c3aed',
      bubbleMeText: '#ffffff',
      bubbleThem: '#ffffff',
      bubbleThemText: '#231342',
      gradientBg: 'linear-gradient(155deg, rgba(245,243,255,0.92) 0%, rgba(237,233,254,0.72) 100%)',
    },
    dark: {
      appBg: '#110a1f',
      surface: '#1b1130',
      surfaceElevated: '#291a47',
      cardBg: '#22153b',
      headerBg: '#1b1130',
      headerText: '#f5f3ff',
      navBg: '#160d28',
      chatBg: '#0d0718',
      border: 'rgba(196, 181, 253, 0.16)',
      text: '#f5f3ff',
      textMuted: '#b6a4db',
      accent: '#a78bfa',
      accentSoft: 'rgba(167, 139, 250, 0.2)',
      accentText: '#140926',
      buttonBg: '#7c3aed',
      buttonText: '#ffffff',
      iconColor: '#c4b5fd',
      inputBg: '#291a47',
      inputText: '#f5f3ff',
      bubbleMe: '#7c3aed',
      bubbleMeText: '#ffffff',
      bubbleThem: '#281945',
      bubbleThemText: '#ede9fe',
      gradientBg: 'linear-gradient(155deg, rgba(27,17,48,0.94) 0%, rgba(59,30,104,0.62) 100%)',
    },
  },
  {
    id: 'minimal',
    name: 'Minimalist Mono',
    tagline: 'Pure architectural ink, alabaster & zero visual noise',
    previewSwatches: ['#18181b', '#fafafa', '#71717a'],
    light: {
      appBg: '#fafafa',
      surface: '#ffffff',
      surfaceElevated: '#f4f4f5',
      cardBg: '#ffffff',
      headerBg: '#ffffff',
      headerText: '#09090b',
      navBg: '#ffffff',
      chatBg: '#f4f4f5',
      border: 'rgba(9, 9, 11, 0.1)',
      text: '#09090b',
      textMuted: '#52525b',
      accent: '#18181b',
      accentSoft: 'rgba(24, 24, 27, 0.08)',
      accentText: '#ffffff',
      buttonBg: '#18181b',
      buttonText: '#ffffff',
      iconColor: '#3f3f46',
      inputBg: '#f4f4f5',
      inputText: '#09090b',
      bubbleMe: '#18181b',
      bubbleMeText: '#ffffff',
      bubbleThem: '#ffffff',
      bubbleThemText: '#09090b',
    },
    dark: {
      appBg: '#09090b',
      surface: '#121215',
      surfaceElevated: '#1f1f24',
      cardBg: '#16161a',
      headerBg: '#121215',
      headerText: '#fafafa',
      navBg: '#0e0e11',
      chatBg: '#070709',
      border: 'rgba(250, 250, 250, 0.11)',
      text: '#fafafa',
      textMuted: '#a1a1aa',
      accent: '#f4f4f5',
      accentSoft: 'rgba(244, 244, 245, 0.14)',
      accentText: '#09090b',
      buttonBg: '#f4f4f5',
      buttonText: '#09090b',
      iconColor: '#d4d4d8',
      inputBg: '#1f1f24',
      inputText: '#fafafa',
      bubbleMe: '#f4f4f5',
      bubbleMeText: '#09090b',
      bubbleThem: '#1f1f24',
      bubbleThemText: '#fafafa',
    },
  },
  {
    id: 'cyberpunk',
    name: 'Cyberpunk Neon',
    tagline: 'Electric magenta & neon cyan on obsidian glass',
    previewSwatches: ['#d946ef', '#090717', '#06b6d4'],
    light: {
      appBg: '#faf5ff',
      surface: '#ffffff',
      surfaceElevated: '#f3e8ff',
      cardBg: '#fdfaff',
      headerBg: '#fbf7ff',
      headerText: '#1e0b36',
      navBg: '#fbf7ff',
      chatBg: '#f5edff',
      border: 'rgba(192, 38, 211, 0.18)',
      text: '#1e0b36',
      textMuted: '#6d3b8a',
      accent: '#c026d3',
      accentSoft: 'rgba(192, 38, 211, 0.13)',
      accentText: '#ffffff',
      buttonBg: '#c026d3',
      buttonText: '#ffffff',
      iconColor: '#a21caf',
      inputBg: '#f3e8ff',
      inputText: '#1e0b36',
      bubbleMe: '#c026d3',
      bubbleMeText: '#ffffff',
      bubbleThem: '#ffffff',
      bubbleThemText: '#1e0b36',
      gradientBg: 'linear-gradient(155deg, rgba(250,245,255,0.94) 0%, rgba(240,249,255,0.75) 100%)',
    },
    dark: {
      appBg: '#080514',
      surface: '#110a26',
      surfaceElevated: '#1d1240',
      cardBg: '#160d32',
      headerBg: '#110a26',
      headerText: '#f8f5ff',
      navBg: '#0d071e',
      chatBg: '#060410',
      border: 'rgba(6, 182, 212, 0.25)',
      text: '#f8f5ff',
      textMuted: '#a698cf',
      accent: '#06b6d4',
      accentSoft: 'rgba(6, 182, 212, 0.2)',
      accentText: '#041c24',
      buttonBg: '#d946ef',
      buttonText: '#ffffff',
      iconColor: '#22d3ee',
      inputBg: '#1d1240',
      inputText: '#f8f5ff',
      bubbleMe: '#d946ef',
      bubbleMeText: '#ffffff',
      bubbleThem: '#191038',
      bubbleThemText: '#e0f2fe',
      gradientBg: 'linear-gradient(155deg, rgba(17,10,38,0.95) 0%, rgba(45,12,72,0.75) 55%, rgba(6,58,76,0.68) 100%)',
    },
  },
  {
    id: 'custom',
    name: 'Custom Studio',
    tagline: 'Design every global, messaging & screen color in Light and Dark mode',
    badge: 'Pro Studio',
    previewSwatches: ['#2563eb', '#111827', '#f43f5e'],
    light: {
      appBg: '#f6f7fb',
      surface: '#ffffff',
      surfaceElevated: '#f1f5f9',
      cardBg: '#ffffff',
      headerBg: '#ffffff',
      headerText: '#0f172a',
      navBg: '#ffffff',
      chatBg: '#eef2f8',
      border: 'rgba(15, 23, 42, 0.08)',
      text: '#0f172a',
      textMuted: '#64748b',
      accent: '#2563eb',
      accentSoft: 'rgba(37, 99, 235, 0.12)',
      accentText: '#ffffff',
      buttonBg: '#2563eb',
      buttonText: '#ffffff',
      iconColor: '#475569',
      inputBg: '#f1f5f9',
      inputText: '#0f172a',
      bubbleMe: '#2563eb',
      bubbleMeText: '#ffffff',
      bubbleThem: '#ffffff',
      bubbleThemText: '#0f172a',
    },
    dark: {
      appBg: '#0b0f19',
      surface: '#111827',
      surfaceElevated: '#1b2436',
      cardBg: '#151e30',
      headerBg: '#111827',
      headerText: '#f8fafc',
      navBg: '#0f1625',
      chatBg: '#090d16',
      border: 'rgba(248, 250, 252, 0.09)',
      text: '#f8fafc',
      textMuted: '#94a3b8',
      accent: '#3b82f6',
      accentSoft: 'rgba(59, 130, 246, 0.16)',
      accentText: '#ffffff',
      buttonBg: '#3b82f6',
      buttonText: '#ffffff',
      iconColor: '#94a3b8',
      inputBg: '#1b2436',
      inputText: '#f8fafc',
      bubbleMe: '#2563eb',
      bubbleMeText: '#ffffff',
      bubbleThem: '#1b2436',
      bubbleThemText: '#f1f5f9',
    },
  },
];

// ============================================================================
// Typography Studio Definitions (Multilingual / Indic / Emoji Ready)
// ============================================================================

const MULTILINGUAL_FALLBACK =
  "'Noto Sans', 'Noto Sans Devanagari', system-ui, -apple-system, 'Apple Color Emoji', 'Segoe UI Emoji', 'Noto Color Emoji', sans-serif";

export const FONT_OPTIONS: {
  id: FontFamilyId;
  label: string;
  sample: string;
  category: 'Sans' | 'Display' | 'Serif' | 'Mono' | 'Multilingual';
  css: string;
  displayCss: string;
}[] = [
  {
    id: 'jakarta',
    label: 'Plus Jakarta Sans',
    sample: 'Clean geometric clarity',
    category: 'Sans',
    css: `'Plus Jakarta Sans', ${MULTILINGUAL_FALLBACK}`,
    displayCss: `'Plus Jakarta Sans', ${MULTILINGUAL_FALLBACK}`,
  },
  {
    id: 'dm',
    label: 'DM Sans',
    sample: 'Friendly modern balance',
    category: 'Sans',
    css: `'DM Sans', ${MULTILINGUAL_FALLBACK}`,
    displayCss: `'DM Sans', ${MULTILINGUAL_FALLBACK}`,
  },
  {
    id: 'manrope',
    label: 'Manrope',
    sample: 'Refined editorial minimalism',
    category: 'Sans',
    css: `'Manrope', ${MULTILINGUAL_FALLBACK}`,
    displayCss: `'Manrope', ${MULTILINGUAL_FALLBACK}`,
  },
  {
    id: 'noto',
    label: 'Noto Sans · Devanagari',
    sample: 'Universal · नमस्ते · Multilingual',
    category: 'Multilingual',
    css: `'Noto Sans', 'Noto Sans Devanagari', system-ui, -apple-system, 'Apple Color Emoji', 'Segoe UI Emoji', sans-serif`,
    displayCss: `'Noto Sans', 'Noto Sans Devanagari', system-ui, -apple-system, 'Apple Color Emoji', 'Segoe UI Emoji', sans-serif`,
  },
  {
    id: 'outfit',
    label: 'Outfit',
    sample: 'Crisp contemporary round',
    category: 'Display',
    css: `'Outfit', ${MULTILINGUAL_FALLBACK}`,
    displayCss: `'Outfit', ${MULTILINGUAL_FALLBACK}`,
  },
  {
    id: 'bricolage',
    label: 'Bricolage Grotesque',
    sample: 'Expressive studio character',
    category: 'Display',
    css: `'Bricolage Grotesque', ${MULTILINGUAL_FALLBACK}`,
    displayCss: `'Bricolage Grotesque', ${MULTILINGUAL_FALLBACK}`,
  },
  {
    id: 'fraunces',
    label: 'Fraunces',
    sample: 'Warm romantic editorial serif',
    category: 'Serif',
    css: `'Fraunces', Georgia, ${MULTILINGUAL_FALLBACK}`,
    displayCss: `'Fraunces', Georgia, ${MULTILINGUAL_FALLBACK}`,
  },
  {
    id: 'lora',
    label: 'Lora',
    sample: 'Literary journal elegance',
    category: 'Serif',
    css: `'Lora', Georgia, ${MULTILINGUAL_FALLBACK}`,
    displayCss: `'Lora', Georgia, ${MULTILINGUAL_FALLBACK}`,
  },
  {
    id: 'jetbrains',
    label: 'JetBrains Mono',
    sample: 'Crisp technical precision',
    category: 'Mono',
    css: `'JetBrains Mono', ui-monospace, ${MULTILINGUAL_FALLBACK}`,
    displayCss: `'JetBrains Mono', ui-monospace, ${MULTILINGUAL_FALLBACK}`,
  },
];

export const FONT_SIZE_OPTIONS: {
  id: FontSizeScale;
  label: string;
  scalePct: number;
  rootPx: string;
  desc: string;
}[] = [
  { id: 'sm', label: 'Small', scalePct: 92, rootPx: '14.5px', desc: 'Compact view' },
  { id: 'md', label: 'Medium', scalePct: 100, rootPx: '16px', desc: 'Balanced default' },
  { id: 'lg', label: 'Large', scalePct: 109, rootPx: '17.5px', desc: 'Easier reading' },
  { id: 'xl', label: 'Extra Large', scalePct: 118, rootPx: '19px', desc: 'Maximum legibility' },
];

export const DEFAULT_TYPOGRAPHY: TypographyConfig = {
  bodyFont: 'jakarta',
  headingFont: 'jakarta',
  messageFont: 'jakarta',
  fontSizePreset: 'md',
  baseScale: 100,
  bodyWeight: '400',
  lineHeight: 1.5,
  letterSpacing: 0,
  respectSystemFont: true,
  sentMsgSize: 15,
  recvMsgSize: 15,
  msgLineHeight: 1.48,
  msgLetterSpacing: 0,
  msgTimestampSize: 10.5,
  replyTextSize: 12,
  chatHeaderSize: 15.5,
  composerSize: 15,
  voiceLabelSize: 11,
};

export function resolveTypography(
  typography?: Partial<TypographyConfig> | null,
  legacyFont?: FontFamilyId,
  legacySize?: FontSizeScale
): TypographyConfig {
  const presetFromLegacy = legacySize || typography?.fontSizePreset || 'md';
  const presetMeta =
    FONT_SIZE_OPTIONS.find((f) => f.id === presetFromLegacy) || FONT_SIZE_OPTIONS[1];
  const fallbackFont = legacyFont || 'jakarta';
  return {
    ...DEFAULT_TYPOGRAPHY,
    bodyFont: typography?.bodyFont || fallbackFont,
    headingFont: typography?.headingFont || typography?.bodyFont || fallbackFont,
    messageFont: typography?.messageFont || typography?.bodyFont || fallbackFont,
    fontSizePreset: presetFromLegacy,
    baseScale:
      typeof typography?.baseScale === 'number'
        ? clamp(typography.baseScale, 85, 135)
        : presetMeta.scalePct,
    bodyWeight: typography?.bodyWeight || '400',
    lineHeight:
      typeof typography?.lineHeight === 'number' ? clamp(typography.lineHeight, 1.25, 1.9) : 1.5,
    letterSpacing:
      typeof typography?.letterSpacing === 'number'
        ? clamp(typography.letterSpacing, -0.02, 0.08)
        : 0,
    respectSystemFont: typography?.respectSystemFont !== false,
    sentMsgSize:
      typeof typography?.sentMsgSize === 'number' ? clamp(typography.sentMsgSize, 12, 24) : 15,
    recvMsgSize:
      typeof typography?.recvMsgSize === 'number' ? clamp(typography.recvMsgSize, 12, 24) : 15,
    msgLineHeight:
      typeof typography?.msgLineHeight === 'number'
        ? clamp(typography.msgLineHeight, 1.2, 1.85)
        : 1.48,
    msgLetterSpacing:
      typeof typography?.msgLetterSpacing === 'number'
        ? clamp(typography.msgLetterSpacing, -0.02, 0.06)
        : 0,
    msgTimestampSize:
      typeof typography?.msgTimestampSize === 'number'
        ? clamp(typography.msgTimestampSize, 9, 14)
        : 10.5,
    replyTextSize:
      typeof typography?.replyTextSize === 'number' ? clamp(typography.replyTextSize, 10, 16) : 12,
    chatHeaderSize:
      typeof typography?.chatHeaderSize === 'number'
        ? clamp(typography.chatHeaderSize, 13, 22)
        : 15.5,
    composerSize:
      typeof typography?.composerSize === 'number' ? clamp(typography.composerSize, 13, 20) : 15,
    voiceLabelSize:
      typeof typography?.voiceLabelSize === 'number'
        ? clamp(typography.voiceLabelSize, 10, 15)
        : 11,
  };
}

export function resolveColorMode(mode: ColorMode): ResolvedColorMode {
  if (mode === 'light') return 'light';
  if (mode === 'dark') return 'dark';
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'dark';
}

/**
 * Extracts a complete, safe CustomThemeTokens object for either Light or Dark mode,
 * preserving independent per-mode overrides and falling back gracefully for legacy configs.
 */
export function extractCustomTokensForMode(
  customTheme: CustomThemeConfig | undefined,
  mode: ResolvedColorMode
): CustomThemeTokens {
  const defaults = mode === 'dark' ? DEFAULT_CUSTOM_DARK_TOKENS : DEFAULT_CUSTOM_LIGHT_TOKENS;
  const modeOverrides = mode === 'dark' ? customTheme?.darkOverrides : customTheme?.lightOverrides;

  // Only inherit legacy top-level colors (pre-overhaul saved custom theme) if their luminance
  // actually matches the requested mode — prevents dark legacy colors from corrupting Light Mode.
  const legacyBaseBg = customTheme?.appBg || customTheme?.surface || '';
  const legacyLooksDark = legacyBaseBg ? relativeLuminance(legacyBaseBg) < 0.35 : true;
  const useLegacyTopLevel =
    !modeOverrides && Boolean(customTheme) && legacyLooksDark === (mode === 'dark');
  const pick = (key: keyof CustomThemeTokens): string => {
    const fromMode = modeOverrides?.[key];
    if (typeof fromMode === 'string' && fromMode.trim()) return fromMode.trim();
    if (useLegacyTopLevel && customTheme && typeof customTheme[key] === 'string' && customTheme[key]) {
      return (customTheme[key] as string).trim();
    }
    return defaults[key];
  };

  return {
    appBg: pick('appBg'),
    secondaryBg: pick('secondaryBg'),
    surface: pick('surface'),
    surfaceElevated: pick('surfaceElevated'),
    cardBg: pick('cardBg'),
    headerBg: pick('headerBg'),
    headerText: pick('headerText'),
    navBg: pick('navBg'),
    sidebarBg: pick('sidebarBg'),
    navActiveColor: pick('navActiveColor'),
    navInactiveColor: pick('navInactiveColor'),
    searchBg: pick('searchBg'),
    dialogBg: pick('dialogBg'),
    border: pick('border'),
    accent: pick('accent'),
    accentText: pick('accentText'),
    buttonBg: pick('buttonBg'),
    buttonText: pick('buttonText'),
    fabBg: pick('fabBg'),
    fabText: pick('fabText'),
    iconColor: pick('iconColor'),
    text: pick('text'),
    textMuted: pick('textMuted'),
    inputBg: pick('inputBg'),
    inputText: pick('inputText'),
    scrollbarThumb: pick('scrollbarThumb'),

    chatBg: pick('chatBg'),
    bubbleMe: pick('bubbleMe'),
    bubbleMeText: pick('bubbleMeText'),
    bubbleThem: pick('bubbleThem'),
    bubbleThemText: pick('bubbleThemText'),
    timestampColor: pick('timestampColor'),
    replyBg: pick('replyBg'),
    replyBorder: pick('replyBorder'),
    reactionBg: pick('reactionBg'),
    voiceBg: pick('voiceBg'),
    voiceWaveColor: pick('voiceWaveColor'),
    mediaBg: pick('mediaBg'),
    fileCardBg: pick('fileCardBg'),
    composerBg: pick('composerBg'),
    sendBtnBg: pick('sendBtnBg'),
    sendBtnText: pick('sendBtnText'),
    typingColor: pick('typingColor'),
    readReceiptColor: pick('readReceiptColor'),
  };
}

export function updateCustomThemeTokenForMode(
  current: CustomThemeConfig,
  mode: ResolvedColorMode,
  key: keyof CustomThemeTokens,
  value: string
): CustomThemeConfig {
  const existingModeTokens = extractCustomTokensForMode(current, mode);
  const nextModeTokens: CustomThemeTokens = { ...existingModeTokens, [key]: value };
  const next: CustomThemeConfig = {
    ...current,
    lightOverrides:
      mode === 'light'
        ? nextModeTokens
        : current.lightOverrides || { ...DEFAULT_CUSTOM_LIGHT_TOKENS },
    darkOverrides:
      mode === 'dark'
        ? nextModeTokens
        : current.darkOverrides || { ...DEFAULT_CUSTOM_DARK_TOKENS },
  };
  // Keep legacy top-level fields synced to dark/active token for backward compatibility
  if (
    key === 'appBg' ||
    key === 'surface' ||
    key === 'chatBg' ||
    key === 'bubbleMe' ||
    key === 'bubbleMeText' ||
    key === 'bubbleThem' ||
    key === 'bubbleThemText' ||
    key === 'accent' ||
    key === 'text'
  ) {
    next[key] = value;
  }
  return next;
}

export function resetSingleCustomTokenForMode(
  current: CustomThemeConfig,
  mode: ResolvedColorMode,
  key: keyof CustomThemeTokens
): CustomThemeConfig {
  const defaults = mode === 'dark' ? DEFAULT_CUSTOM_DARK_TOKENS : DEFAULT_CUSTOM_LIGHT_TOKENS;
  return updateCustomThemeTokenForMode(current, mode, key, defaults[key]);
}

export function resetCustomThemeForMode(
  current: CustomThemeConfig,
  mode: ResolvedColorMode
): CustomThemeConfig {
  const defaults = mode === 'dark' ? DEFAULT_CUSTOM_DARK_TOKENS : DEFAULT_CUSTOM_LIGHT_TOKENS;
  return {
    ...current,
    ...(mode === 'dark' ? defaults : {}),
    lightOverrides:
      mode === 'light'
        ? { ...DEFAULT_CUSTOM_LIGHT_TOKENS }
        : current.lightOverrides || { ...DEFAULT_CUSTOM_LIGHT_TOKENS },
    darkOverrides:
      mode === 'dark'
        ? { ...DEFAULT_CUSTOM_DARK_TOKENS }
        : current.darkOverrides || { ...DEFAULT_CUSTOM_DARK_TOKENS },
  };
}

export function seedCustomThemeFromPreset(
  presetId: ThemeId,
  current: CustomThemeConfig,
  mode: ResolvedColorMode
): CustomThemeConfig {
  const def = VIBE_THEMES.find((t) => t.id === presetId) || VIBE_THEMES[0];
  const expanded = expandCorePalette(mode === 'dark' ? def.dark : def.light, mode);
  const { accentSoft: _a, wallpaper: _w, wallpaperOpacity: _o, gradientBg: _g, ...tokens } = expanded;
  void _a;
  void _w;
  void _o;
  void _g;
  return {
    ...current,
    ...(mode === 'dark'
      ? {
          appBg: tokens.appBg,
          surface: tokens.surface,
          chatBg: tokens.chatBg,
          bubbleMe: tokens.bubbleMe,
          bubbleMeText: tokens.bubbleMeText,
          bubbleThem: tokens.bubbleThem,
          bubbleThemText: tokens.bubbleThemText,
          accent: tokens.accent,
          text: tokens.text,
        }
      : {}),
    lightOverrides:
      mode === 'light'
        ? tokens
        : current.lightOverrides || { ...DEFAULT_CUSTOM_LIGHT_TOKENS },
    darkOverrides:
      mode === 'dark'
        ? tokens
        : current.darkOverrides || { ...DEFAULT_CUSTOM_DARK_TOKENS },
  };
}

export function applyAllContrastFixesForMode(
  current: CustomThemeConfig,
  mode: ResolvedColorMode
): CustomThemeConfig {
  let next = current;
  const tokens = extractCustomTokensForMode(next, mode);
  const warnings = auditCustomThemeContrast(tokens);
  const appliedKeys = new Set<keyof CustomThemeTokens>();
  for (const w of warnings) {
    if (appliedKeys.has(w.fgKey)) continue;
    appliedKeys.add(w.fgKey);
    next = updateCustomThemeTokenForMode(next, mode, w.fgKey, w.suggestedColor);
  }
  return next;
}

export function resolvePalette(
  themeId: ThemeId,
  mode: ColorMode,
  customTheme?: CustomThemeConfig
): ThemePalette {
  const resolved = resolveColorMode(mode);

  if (themeId === 'custom') {
    const tokens = extractCustomTokensForMode(customTheme, resolved);
    return {
      ...tokens,
      accentSoft: hexToRgba(tokens.accent, resolved === 'dark' ? 0.2 : 0.13),
      wallpaper: customTheme?.wallpaper || '',
      wallpaperOpacity:
        typeof customTheme?.wallpaperOpacity === 'number' ? customTheme.wallpaperOpacity : 0.32,
    };
  }

  const def = VIBE_THEMES.find((t) => t.id === themeId) || VIBE_THEMES[0];
  return expandCorePalette(resolved === 'dark' ? def.dark : def.light, resolved);
}

export function applyTypographyToDocument(typography: TypographyConfig): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const bodyOpt = FONT_OPTIONS.find((f) => f.id === typography.bodyFont) || FONT_OPTIONS[0];
  const headingOpt = FONT_OPTIONS.find((f) => f.id === typography.headingFont) || bodyOpt;
  const msgOpt = FONT_OPTIONS.find((f) => f.id === typography.messageFont) || bodyOpt;

  root.style.setProperty('--vibe-font', bodyOpt.css);
  root.style.setProperty('--vibe-font-display', headingOpt.displayCss);
  root.style.setProperty('--vibe-font-msg', msgOpt.css);
  root.style.setProperty('--vibe-body-weight', typography.bodyWeight);
  root.style.setProperty('--vibe-line-height', String(typography.lineHeight));
  root.style.setProperty('--vibe-letter-spacing', `${typography.letterSpacing}em`);

  // Scale percentage (respects OS base font size when respectSystemFont is true)
  const scale = clamp(typography.baseScale, 85, 135);
  if (typography.respectSystemFont) {
    root.style.fontSize = `${scale}%`;
  } else {
    root.style.fontSize = `${((16 * scale) / 100).toFixed(2)}px`;
  }

  // Messaging-specific typography tokens
  root.style.setProperty('--vibe-msg-sent-size', `${typography.sentMsgSize}px`);
  root.style.setProperty('--vibe-msg-recv-size', `${typography.recvMsgSize}px`);
  root.style.setProperty('--vibe-msg-line-height', String(typography.msgLineHeight));
  root.style.setProperty('--vibe-msg-letter-spacing', `${typography.msgLetterSpacing}em`);
  root.style.setProperty('--vibe-msg-time-size', `${typography.msgTimestampSize}px`);
  root.style.setProperty('--vibe-reply-size', `${typography.replyTextSize}px`);
  root.style.setProperty('--vibe-chat-header-size', `${typography.chatHeaderSize}px`);
  root.style.setProperty('--vibe-composer-size', `${typography.composerSize}px`);
  root.style.setProperty('--vibe-voice-label-size', `${typography.voiceLabelSize}px`);
}

export function applyThemeToDocument(
  themeId: ThemeId,
  mode: ColorMode,
  fontFamily: FontFamilyId,
  customTheme?: CustomThemeConfig,
  fontSize: FontSizeScale = 'md',
  typography?: Partial<TypographyConfig> | null
): ThemePalette {
  const resolved = resolveColorMode(mode);
  const palette = resolvePalette(themeId, resolved, customTheme);
  const resolvedTypo = resolveTypography(typography, fontFamily, fontSize);

  if (typeof document === 'undefined') return palette;

  const root = document.documentElement;
  root.classList.toggle('dark', resolved === 'dark');
  root.style.colorScheme = resolved;

  // Global Application CSS Variables
  root.style.setProperty('--vibe-app-bg', palette.appBg);
  root.style.setProperty('--vibe-secondary-bg', palette.secondaryBg);
  root.style.setProperty('--vibe-surface', palette.surface);
  root.style.setProperty('--vibe-surface-elevated', palette.surfaceElevated);
  root.style.setProperty('--vibe-card-bg', palette.cardBg);
  root.style.setProperty('--vibe-header-bg', palette.headerBg);
  root.style.setProperty('--vibe-header-text', palette.headerText);
  root.style.setProperty('--vibe-nav-bg', palette.navBg);
  root.style.setProperty('--vibe-sidebar-bg', palette.sidebarBg);
  root.style.setProperty('--vibe-nav-active', palette.navActiveColor);
  root.style.setProperty('--vibe-nav-inactive', palette.navInactiveColor);
  root.style.setProperty('--vibe-search-bg', palette.searchBg);
  root.style.setProperty('--vibe-dialog-bg', palette.dialogBg);
  root.style.setProperty('--vibe-border', palette.border);
  root.style.setProperty('--vibe-text', palette.text);
  root.style.setProperty('--vibe-text-muted', palette.textMuted);
  root.style.setProperty('--vibe-accent', palette.accent);
  root.style.setProperty('--vibe-accent-soft', palette.accentSoft);
  root.style.setProperty('--vibe-accent-text', palette.accentText);
  root.style.setProperty('--vibe-button-bg', palette.buttonBg);
  root.style.setProperty('--vibe-button-text', palette.buttonText);
  root.style.setProperty('--vibe-fab-bg', palette.fabBg);
  root.style.setProperty('--vibe-fab-text', palette.fabText);
  root.style.setProperty('--vibe-icon', palette.iconColor);
  root.style.setProperty('--vibe-input-bg', palette.inputBg);
  root.style.setProperty('--vibe-input-text', palette.inputText);
  root.style.setProperty('--vibe-scrollbar-thumb', palette.scrollbarThumb);

  // Messaging CSS Variables
  root.style.setProperty('--vibe-chat-bg', palette.chatBg);
  root.style.setProperty('--vibe-bubble-me', palette.bubbleMe);
  root.style.setProperty('--vibe-bubble-me-text', palette.bubbleMeText);
  root.style.setProperty('--vibe-bubble-them', palette.bubbleThem);
  root.style.setProperty('--vibe-bubble-them-text', palette.bubbleThemText);
  root.style.setProperty('--vibe-msg-time', palette.timestampColor);
  root.style.setProperty('--vibe-reply-bg', palette.replyBg);
  root.style.setProperty('--vibe-reply-border', palette.replyBorder);
  root.style.setProperty('--vibe-reaction-bg', palette.reactionBg);
  root.style.setProperty('--vibe-voice-bg', palette.voiceBg);
  root.style.setProperty('--vibe-voice-wave', palette.voiceWaveColor);
  root.style.setProperty('--vibe-media-bg', palette.mediaBg);
  root.style.setProperty('--vibe-file-bg', palette.fileCardBg);
  root.style.setProperty('--vibe-composer-bg', palette.composerBg);
  root.style.setProperty('--vibe-send-bg', palette.sendBtnBg);
  root.style.setProperty('--vibe-send-text', palette.sendBtnText);
  root.style.setProperty('--vibe-typing-color', palette.typingColor);
  root.style.setProperty('--vibe-read-receipt', palette.readReceiptColor);

  // Typography CSS Variables
  applyTypographyToDocument(resolvedTypo);

  // Update browser theme-color & native Android system bars
  const solidHex = rgbToHex(
    parseCssColor(palette.headerBg).r,
    parseCssColor(palette.headerBg).g,
    parseCssColor(palette.headerBg).b
  );
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', solidHex);
  }
  syncAndroidSystemBars(solidHex, relativeLuminance(solidHex) > 0.5);

  return palette;
}

export const LITTLE_LOVE_MESSAGES = [
  'Thinking of you right now',
  'Sending you the biggest warm hug',
  'You are my favorite notification',
  'Counting down until I see you next',
  'Just a little reminder that you mean the world to me',
  'Hope your day is as bright as your smile',
];
