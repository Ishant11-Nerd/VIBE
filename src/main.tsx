import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { ErrorBoundary } from './components/common/ErrorBoundary.tsx';
import { VibeProvider } from './context/VibeContext.tsx';
import './index.css';

// Register VitePWA Service Worker for installability & offline caching (skip in ephemeral APK auth bridge)
const isApkAuthBridge =
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).get('vibe_apk_auth') === '1';

if (!isApkAuthBridge) {
  registerSW({ immediate: true });
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <VibeProvider>
      <App />
    </VibeProvider>
  </ErrorBoundary>
);
