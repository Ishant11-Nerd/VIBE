import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, MoreVertical, PlusSquare, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{ variant?: 'compact' | 'card' }> = ({
  variant = 'compact',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [guideTab, setGuideTab] = useState<'ios' | 'android'>(isIOS ? 'ios' : 'android');

  if (isInstalled) return null;

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else {
      setGuideTab(isIOS ? 'ios' : 'android');
      setShowGuide(true);
    }
  };

  return (
    <>
      {variant === 'card' ? (
        <div className="rounded-2xl border border-[var(--vibe-border)] bg-[var(--vibe-surface)] p-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0"
              style={{ backgroundColor: 'var(--vibe-accent-soft)', color: 'var(--vibe-accent)' }}
            >
              <Smartphone className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold truncate">Install VIBE on iOS or Android</p>
              <p className="text-xs text-[var(--vibe-text-muted)] truncate">
                Full-screen standalone app with home-screen icon & offline cache
              </p>
            </div>
          </div>
          <button
            onClick={handleClick}
            className="min-h-[40px] px-4 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 active:scale-95 transition hover:opacity-90 cursor-pointer"
            style={{ backgroundColor: 'var(--vibe-accent)', color: 'var(--vibe-accent-text)' }}
          >
            {isInstallable ? 'Install Now' : 'Install Guide'}
          </button>
        </div>
      ) : (
        <button
          onClick={handleClick}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 active:scale-95 transition hover:opacity-90 cursor-pointer min-h-[40px]"
          style={{ backgroundColor: 'var(--vibe-accent-soft)', color: 'var(--vibe-accent)' }}
          title="Install VIBE as an app"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Install</span>
        </button>
      )}

      {showGuide &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={() => setShowGuide(false)}
            className="fixed inset-0 z-[9999] flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm sm:p-4"
          >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-3xl bg-[var(--vibe-surface)] border-t sm:border border-[var(--vibe-border)] p-6 pb-safe shadow-2xl"
          >
            <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mb-4 sm:hidden" />
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold font-display">Install VIBE App</h3>
              <button
                onClick={() => setShowGuide(false)}
                className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center hover:bg-[var(--vibe-surface-elevated)] cursor-pointer"
                aria-label="Close install guide"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Platform Switcher */}
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--vibe-surface-elevated)] mb-4">
              <button
                onClick={() => setGuideTab('ios')}
                className={`flex-1 py-2 text-xs font-semibold rounded-lg transition cursor-pointer ${
                  guideTab === 'ios'
                    ? 'bg-[var(--vibe-surface)] text-[var(--vibe-text)] shadow-xs'
                    : 'text-[var(--vibe-text-muted)]'
                }`}
              >
                iPhone / iPad (iOS)
              </button>
              <button
                onClick={() => setGuideTab('android')}
                className={`flex-1 py-2 text-xs font-semibold rounded-lg transition cursor-pointer ${
                  guideTab === 'android'
                    ? 'bg-[var(--vibe-surface)] text-[var(--vibe-text)] shadow-xs'
                    : 'text-[var(--vibe-text-muted)]'
                }`}
              >
                Android Chrome
              </button>
            </div>

            {guideTab === 'ios' ? (
              <ol className="space-y-3 text-sm text-[var(--vibe-text-muted)] leading-relaxed">
                <li className="flex items-start gap-2.5">
                  <span className="w-6 h-6 rounded-full bg-[var(--vibe-accent-soft)] text-[var(--vibe-accent)] text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                    1
                  </span>
                  <span>
                    Open VIBE in <strong className="text-[var(--vibe-text)]">Safari</strong> on your
                    iPhone or iPad.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-6 h-6 rounded-full bg-[var(--vibe-accent-soft)] text-[var(--vibe-accent)] text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                    2
                  </span>
                  <span className="inline-flex flex-wrap items-center gap-1">
                    Tap the <strong className="text-[var(--vibe-text)] inline-flex items-center gap-1"><Share className="w-3.5 h-3.5" /> Share</strong> button in Safari&rsquo;s bottom bar.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-6 h-6 rounded-full bg-[var(--vibe-accent-soft)] text-[var(--vibe-accent)] text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                    3
                  </span>
                  <span className="inline-flex flex-wrap items-center gap-1">
                    Tap <strong className="text-[var(--vibe-text)] inline-flex items-center gap-1"><PlusSquare className="w-3.5 h-3.5" /> Add to Home Screen</strong>, then <strong className="text-[var(--vibe-text)]">Add</strong>.
                  </span>
                </li>
              </ol>
            ) : (
              <ol className="space-y-3 text-sm text-[var(--vibe-text-muted)] leading-relaxed">
                <li className="flex items-start gap-2.5">
                  <span className="w-6 h-6 rounded-full bg-[var(--vibe-accent-soft)] text-[var(--vibe-accent)] text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                    1
                  </span>
                  <span>
                    Open VIBE in <strong className="text-[var(--vibe-text)]">Google Chrome</strong>{' '}
                    on Android.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-6 h-6 rounded-full bg-[var(--vibe-accent-soft)] text-[var(--vibe-accent)] text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                    2
                  </span>
                  <span className="inline-flex flex-wrap items-center gap-1">
                    Tap Chrome&rsquo;s menu <strong className="text-[var(--vibe-text)] inline-flex items-center"><MoreVertical className="w-3.5 h-3.5" /></strong> in the top-right corner.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-6 h-6 rounded-full bg-[var(--vibe-accent-soft)] text-[var(--vibe-accent)] text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                    3
                  </span>
                  <span>
                    Select <strong className="text-[var(--vibe-text)]">Install app</strong> or{' '}
                    <strong className="text-[var(--vibe-text)]">Add to Home screen</strong>.
                  </span>
                </li>
              </ol>
            )}

            <button
              onClick={() => setShowGuide(false)}
              className="mt-6 w-full h-12 rounded-2xl text-sm font-semibold active:scale-[0.98] transition cursor-pointer"
              style={{ backgroundColor: 'var(--vibe-accent)', color: 'var(--vibe-accent-text)' }}
            >
              Done
            </button>
          </div>
          </div>,
          document.body
        )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed top-3 left-1/2 -translate-x-1/2 z-50 pt-safe">
      <div className="flex items-center gap-2 rounded-full bg-amber-600 px-4 py-1.5 text-xs font-medium text-white shadow-lg">
        <WifiOff className="w-3.5 h-3.5" />
        <span>Offline — Waiting for connection</span>
      </div>
    </div>
  );
};
