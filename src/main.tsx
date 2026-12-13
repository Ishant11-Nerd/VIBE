import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { ErrorBoundary } from './components/common/ErrorBoundary.tsx';
import { VibeProvider } from './context/VibeContext.tsx';
import './index.css';

// Register VitePWA Service Worker for installability & offline caching
registerSW({ immediate: true });

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <VibeProvider>
      <App />
    </VibeProvider>
  </ErrorBoundary>
);
