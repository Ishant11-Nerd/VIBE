import React from 'react';
import { CheckCircle2, Sparkles, X } from 'lucide-react';
import { InstalledAppInfo } from '../../lib/appVersion';
import { ReleaseWhatsNewEntry } from '../../lib/whatsNew';
import { VibeMark } from '../common/VibeLogo';

interface WhatsNewModalProps {
  installed: InstalledAppInfo;
  entry: ReleaseWhatsNewEntry;
  previousVersion: string | null;
  onClose: () => void;
}

export const WhatsNewModal: React.FC<WhatsNewModalProps> = ({
  installed,
  entry,
  previousVersion,
  onClose,
}) => {
  const platformLabel =
    installed.platform === 'android'
      ? 'Android'
      : installed.platform === 'windows'
        ? 'Windows Desktop'
        : 'Web';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="vibe-whats-new-title"
    >
      <div className="w-full max-w-lg max-h-[88vh] flex flex-col rounded-3xl bg-[var(--vibe-surface)] border border-[var(--vibe-border)] shadow-2xl overflow-hidden">
        {/* Hero Header */}
        <div
          className="px-6 pt-6 pb-5 border-b border-[var(--vibe-border)]"
          style={{
            background:
              'linear-gradient(135deg, rgba(0,210,255,0.12) 0%, rgba(124,58,237,0.10) 55%, rgba(255,23,68,0.12) 100%)',
          }}
        >
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3.5 min-w-0">
              <VibeMark size={44} className="shrink-0 shadow-lg" />
              <div className="min-w-0">
                <p
                  className="text-[11px] font-extrabold tracking-wider uppercase flex items-center gap-1.5"
                  style={{ color: 'var(--vibe-accent)' }}
                >
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  <span>UPDATED SUCCESSFULLY · {platformLabel}</span>
                </p>
                <h2
                  id="vibe-whats-new-title"
                  className="mt-1 text-xl font-extrabold font-display tracking-tight break-words"
                >
                  {entry.title}
                </h2>
                <p className="mt-1.5 text-xs text-[var(--vibe-text-muted)]">
                  {previousVersion ? (
                    <>
                      Upgraded from v{previousVersion} to{' '}
                      <strong className="text-[var(--vibe-text)]">v{entry.version}</strong>
                    </>
                  ) : (
                    <>
                      Running <strong className="text-[var(--vibe-text)]">{entry.releaseLabel}</strong>{' '}
                      (v{entry.version})
                    </>
                  )}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-xl hover:bg-black/15 dark:hover:bg-white/10 flex items-center justify-center text-[var(--vibe-text-muted)] hover:text-[var(--vibe-text)] shrink-0 cursor-pointer"
              aria-label="Close What's New"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {entry.subtitle && (
            <p className="mt-3 text-xs text-[var(--vibe-text)] leading-relaxed">{entry.subtitle}</p>
          )}
        </div>

        {/* Highlights */}
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
          <ul className="space-y-2.5 text-xs sm:text-sm text-[var(--vibe-text)] leading-relaxed">
            {entry.highlights.map((item, idx) => (
              <li key={`wn-hi-${idx}`} className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                <span>{item}</span>
              </li>
            ))}
          </ul>

          {entry.note && (
            <div className="rounded-2xl p-3.5 bg-[var(--vibe-app-bg)] border border-[var(--vibe-border)] text-xs text-[var(--vibe-text-muted)] leading-relaxed">
              {entry.note}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-[var(--vibe-border)]">
          <button
            type="button"
            onClick={onClose}
            className="w-full h-12 px-4 rounded-2xl text-sm font-bold flex items-center justify-center shadow-md transition hover:opacity-95 active:scale-[0.99] cursor-pointer"
            style={{ backgroundColor: 'var(--vibe-accent)', color: 'var(--vibe-accent-text)' }}
          >
            Got It — Continue to VIBE
          </button>
        </div>
      </div>
    </div>
  );
};
