import React, { useEffect, useState } from 'react';
import { Check, ClipboardPaste, Copy, RotateCcw, Sliders } from 'lucide-react';
import {
  clamp,
  formatCssColor,
  hslToRgb,
  normalizeHexColor,
  parseCssColor,
  rgbToHex,
  rgbToHsl,
} from '../../lib/themes';
import { CustomColorPalette } from '../../types/vibe';

interface ColorPickerControlProps {
  label: string;
  description?: string;
  value: string;
  defaultValue: string;
  supportsAlpha?: boolean;
  recentColors: string[];
  savedPalettes: CustomColorPalette[];
  onChange: (nextColor: string) => void;
  onCommitColor?: (color: string) => void;
  onReset: () => void;
}

export const ColorPickerControl: React.FC<ColorPickerControlProps> = ({
  label,
  description,
  value,
  defaultValue,
  supportsAlpha = false,
  recentColors,
  savedPalettes,
  onChange,
  onCommitColor,
  onReset,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [inputMode, setInputMode] = useState<'hex' | 'rgb' | 'hsl'>('hex');
  const [copied, setCopied] = useState(false);

  const parsed = parseCssColor(value, defaultValue);
  const hex = rgbToHex(parsed.r, parsed.g, parsed.b);
  const hsl = rgbToHsl(parsed.r, parsed.g, parsed.b, parsed.a);
  const [hexDraft, setHexDraft] = useState(hex);

  useEffect(() => {
    setHexDraft(hex);
  }, [hex]);

  const emit = (r: number, g: number, b: number, a: number, commit = false) => {
    const next = formatCssColor(r, g, b, supportsAlpha ? a : 1);
    onChange(next);
    if (commit) onCommitColor?.(rgbToHex(r, g, b));
  };

  const handleHexInput = (raw: string) => {
    setHexDraft(raw);
    const trimmed = raw.trim();
    const withHash = trimmed.startsWith('#') ? trimmed : `#${trimmed}`;
    if (/^#[0-9a-fA-F]{6}$/.test(withHash) || /^#[0-9a-fA-F]{3}$/.test(withHash)) {
      const normalized = normalizeHexColor(withHash, hex);
      const rgb = parseCssColor(normalized);
      emit(rgb.r, rgb.g, rgb.b, parsed.a, true);
    }
  };

  const handleCopyHex = async () => {
    try {
      await navigator.clipboard.writeText(supportsAlpha && parsed.a < 0.995 ? value : hex);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      // Clipboard blocked in iframe
    }
  };

  const handlePasteHex = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text) return;
      const trimmed = text.trim();
      if (trimmed.startsWith('rgb')) {
        const rgb = parseCssColor(trimmed, hex);
        emit(rgb.r, rgb.g, rgb.b, supportsAlpha ? rgb.a : 1, true);
      } else {
        handleHexInput(trimmed);
      }
    } catch {
      // Clipboard read not permitted
    }
  };

  const isModified = value.toLowerCase().trim() !== defaultValue.toLowerCase().trim();

  return (
    <div className="rounded-xl border border-[var(--vibe-border)] bg-[var(--vibe-app-bg)]/80 overflow-hidden transition">
      <div className="px-3 py-2.5 flex items-center justify-between gap-2.5">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold truncate">{label}</p>
          {description && (
            <p className="text-[10px] text-[var(--vibe-text-muted)] truncate">{description}</p>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <label
            className="relative w-8 h-8 rounded-lg border border-[var(--vibe-border)] cursor-pointer overflow-hidden shrink-0 shadow-xs"
            style={{
              backgroundImage:
                'linear-gradient(45deg, #cbd5e1 25%, transparent 25%), linear-gradient(-45deg, #cbd5e1 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #cbd5e1 75%), linear-gradient(-45deg, transparent 75%, #cbd5e1 75%)',
              backgroundSize: '8px 8px',
              backgroundPosition: '0 0, 0 4px, 4px -4px, -4px 0px',
            }}
            title={`Pick color for ${label}`}
          >
            <span className="absolute inset-0" style={{ backgroundColor: value }} />
            <input
              type="color"
              value={hex}
              onChange={(e) => {
                const rgb = parseCssColor(e.target.value, hex);
                emit(rgb.r, rgb.g, rgb.b, parsed.a, true);
              }}
              className="opacity-0 w-full h-full cursor-pointer"
              aria-label={`Color picker for ${label}`}
            />
          </label>

          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className={`h-8 px-2 rounded-lg border text-[11px] font-mono flex items-center gap-1 transition cursor-pointer ${
              expanded
                ? 'border-[var(--vibe-accent)] bg-[var(--vibe-accent-soft)]'
                : 'border-[var(--vibe-border)] hover:bg-[var(--vibe-surface-elevated)]'
            }`}
            title="Open HEX / RGB / HSL / Opacity controls"
          >
            <span>{hex.toUpperCase()}</span>
            {supportsAlpha && parsed.a < 0.995 && (
              <span className="text-[10px] opacity-75">{Math.round(parsed.a * 100)}%</span>
            )}
            <Sliders className="w-3 h-3 opacity-70" />
          </button>

          {isModified && (
            <button
              type="button"
              onClick={onReset}
              className="w-8 h-8 rounded-lg border border-[var(--vibe-border)] hover:bg-[var(--vibe-surface-elevated)] flex items-center justify-center text-[var(--vibe-text-muted)] hover:text-[var(--vibe-text)] cursor-pointer"
              title={`Reset ${label} to default`}
              aria-label={`Reset ${label}`}
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {expanded && (
        <div className="px-3 pb-3 pt-2 border-t border-[var(--vibe-border)] bg-[var(--vibe-surface)] space-y-2.5">
          {/* Format Mode Tabs + Copy / Paste */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[var(--vibe-surface-elevated)]">
              {(['hex', 'rgb', 'hsl'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setInputMode(m)}
                  className={`px-2.5 py-1 rounded-md text-[10px] font-bold uppercase cursor-pointer transition ${
                    inputMode === m
                      ? 'bg-[var(--vibe-card-bg)] text-[var(--vibe-text)] shadow-xs'
                      : 'text-[var(--vibe-text-muted)]'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => void handleCopyHex()}
                className="h-7 px-2 rounded-lg border border-[var(--vibe-border)] text-[10px] font-semibold flex items-center gap-1 hover:bg-[var(--vibe-surface-elevated)] cursor-pointer"
                title="Copy color"
              >
                {copied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
              <button
                type="button"
                onClick={() => void handlePasteHex()}
                className="h-7 px-2 rounded-lg border border-[var(--vibe-border)] text-[10px] font-semibold flex items-center gap-1 hover:bg-[var(--vibe-surface-elevated)] cursor-pointer"
                title="Paste HEX or RGB color"
              >
                <ClipboardPaste className="w-3 h-3" />
                <span>Paste</span>
              </button>
            </div>
          </div>

          {/* HEX Input */}
          {inputMode === 'hex' && (
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-semibold text-[var(--vibe-text-muted)] w-10">HEX</span>
              <input
                type="text"
                value={hexDraft}
                onChange={(e) => handleHexInput(e.target.value)}
                placeholder="#2563eb"
                maxLength={9}
                className="flex-1 h-9 px-2.5 rounded-lg border border-[var(--vibe-border)] bg-[var(--vibe-input-bg)] text-[var(--vibe-input-text)] text-xs font-mono focus:outline-none focus:ring-2 focus:ring-[var(--vibe-accent)]"
              />
            </div>
          )}

          {/* RGB Inputs */}
          {inputMode === 'rgb' && (
            <div className="grid grid-cols-3 gap-2">
              {(['r', 'g', 'b'] as const).map((channel) => (
                <label key={channel} className="space-y-1">
                  <span className="text-[10px] font-bold uppercase text-[var(--vibe-text-muted)]">
                    {channel} ({parsed[channel]})
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={255}
                    value={parsed[channel]}
                    onChange={(e) => {
                      const nextVal = clamp(Number(e.target.value) || 0, 0, 255);
                      emit(
                        channel === 'r' ? nextVal : parsed.r,
                        channel === 'g' ? nextVal : parsed.g,
                        channel === 'b' ? nextVal : parsed.b,
                        parsed.a,
                        true
                      );
                    }}
                    className="w-full h-8 px-2 rounded-lg border border-[var(--vibe-border)] bg-[var(--vibe-input-bg)] text-[var(--vibe-input-text)] text-xs font-mono"
                  />
                </label>
              ))}
            </div>
          )}

          {/* HSL Inputs */}
          {inputMode === 'hsl' && (
            <div className="space-y-2">
              <div className="grid grid-cols-3 gap-2">
                <label className="space-y-1">
                  <span className="text-[10px] font-bold text-[var(--vibe-text-muted)]">
                    H ({hsl.h}°)
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={360}
                    value={hsl.h}
                    onChange={(e) => {
                      const rgb = hslToRgb(Number(e.target.value), hsl.s, hsl.l, parsed.a);
                      emit(rgb.r, rgb.g, rgb.b, parsed.a, true);
                    }}
                    className="w-full accent-[var(--vibe-accent)]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] font-bold text-[var(--vibe-text-muted)]">
                    S ({hsl.s}%)
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={hsl.s}
                    onChange={(e) => {
                      const rgb = hslToRgb(hsl.h, Number(e.target.value), hsl.l, parsed.a);
                      emit(rgb.r, rgb.g, rgb.b, parsed.a, true);
                    }}
                    className="w-full accent-[var(--vibe-accent)]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] font-bold text-[var(--vibe-text-muted)]">
                    L ({hsl.l}%)
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={hsl.l}
                    onChange={(e) => {
                      const rgb = hslToRgb(hsl.h, hsl.s, Number(e.target.value), parsed.a);
                      emit(rgb.r, rgb.g, rgb.b, parsed.a, true);
                    }}
                    className="w-full accent-[var(--vibe-accent)]"
                  />
                </label>
              </div>
            </div>
          )}

          {/* Opacity Slider */}
          {supportsAlpha && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px] font-semibold text-[var(--vibe-text-muted)]">
                <span>Opacity</span>
                <span className="tabular-nums">{Math.round(parsed.a * 100)}%</span>
              </div>
              <input
                type="range"
                min={5}
                max={100}
                step={1}
                value={Math.round(parsed.a * 100)}
                onChange={(e) => {
                  const alpha = Number(e.target.value) / 100;
                  emit(parsed.r, parsed.g, parsed.b, alpha, false);
                }}
                className="w-full accent-[var(--vibe-accent)]"
              />
            </div>
          )}

          {/* Recent Colors Strip */}
          {recentColors.length > 0 && (
            <div className="space-y-1">
              <span className="text-[10px] font-semibold text-[var(--vibe-text-muted)]">
                Recent colors
              </span>
              <div className="flex flex-wrap gap-1.5">
                {recentColors.slice(0, 12).map((rc) => (
                  <button
                    key={rc}
                    type="button"
                    onClick={() => {
                      const rgb = parseCssColor(rc, hex);
                      emit(rgb.r, rgb.g, rgb.b, parsed.a, true);
                    }}
                    className="w-6 h-6 rounded-md border border-[var(--vibe-border)] cursor-pointer active:scale-90 transition"
                    style={{ backgroundColor: rc }}
                    title={rc}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Saved Custom Palettes */}
          {savedPalettes.length > 0 && (
            <div className="space-y-1">
              <span className="text-[10px] font-semibold text-[var(--vibe-text-muted)]">
                Saved palettes
              </span>
              <div className="space-y-1.5">
                {savedPalettes.slice(0, 4).map((pal) => (
                  <div key={pal.id} className="flex items-center gap-1.5">
                    <span className="text-[10px] text-[var(--vibe-text-muted)] truncate w-16">
                      {pal.name}
                    </span>
                    <div className="flex flex-wrap gap-1">
                      {pal.colors.map((c, idx) => (
                        <button
                          key={`${pal.id}_${idx}`}
                          type="button"
                          onClick={() => {
                            const rgb = parseCssColor(c, hex);
                            emit(rgb.r, rgb.g, rgb.b, parsed.a, true);
                          }}
                          className="w-5 h-5 rounded border border-[var(--vibe-border)] cursor-pointer active:scale-90 transition"
                          style={{ backgroundColor: c }}
                          title={c}
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
