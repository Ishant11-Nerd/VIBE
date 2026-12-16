import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { ErrorBoundary } from './components/common/ErrorBoundary.tsx';
import { VibeProvider } from './context/VibeContext.tsx';
import { isTauriDesktopApp } from './lib/appVersion';
import { isNativeAndroidApp } from './lib/nativeAuth';
import './index.css';

const isNativeShell = isNativeAndroidApp() || isTauriDesktopApp();

if (isNativeShell) {
  // Native Android (Capacitor) & Windows (Tauri) bundle assets locally inside the binary.
  // Purging any stale Workbox SW/cache prevents old v1.0.0 assets from overriding an updated binary.
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    void navigator.serviceWorker
      .getRegistrations()
      .then((regs) =>
        Promise.all(
          regs
            .filter((reg) => !reg.active?.scriptURL?.includes('firebase-messaging-sw.js'))
            .map((reg) => reg.unregister())
        )
      )
      .catch(() => {});
  }
  if (typeof caches !== 'undefined') {
    void caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith('workbox-'))
            .map((k) => caches.delete(k))
        )
      )
      .catch(() => {});
  }
} else {
  // Register VitePWA Service Worker for Web installability & offline caching
  registerSW({ immediate: true });
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <VibeProvider>
      <App />
    </VibeProvider>
  </ErrorBoundary>
);
