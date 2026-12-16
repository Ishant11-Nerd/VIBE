import { useEffect, useRef, useState } from 'react';

export interface MobilePlatformInfo {
  isIOS: boolean;
  isAndroid: boolean;
  isStandalone: boolean;
  isTouch: boolean;
  keyboardOpen: boolean;
  viewportHeight: number;
}

/**
 * Tracks real visualViewport height (for iOS Safari & Android Chrome/WebView virtual keyboards)
 * and syncs `--vibe-vvh` (and `--vibe-vh`) so `.h-app-screen` shrinks cleanly above the keyboard
 * without shifting the chat header off-screen.
 */
export function useMobileViewport(): MobilePlatformInfo {
  const [info, setInfo] = useState<MobilePlatformInfo>(() => {
    if (typeof window === 'undefined') {
      return {
        isIOS: false,
        isAndroid: false,
        isStandalone: false,
        isTouch: false,
        keyboardOpen: false,
        viewportHeight: 800,
      };
    }
    const ua = navigator.userAgent.toLowerCase();
    const isIOS =
      /iphone|ipad|ipod/.test(ua) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const isAndroid = /android/.test(ua);
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    return {
      isIOS,
      isAndroid,
      isStandalone,
      isTouch,
      keyboardOpen: false,
      viewportHeight: Math.round(window.visualViewport?.height || window.innerHeight),
    };
  });

  // Track baseline layout height per orientation so keyboardOpen is detected accurately even
  // when Android adjustResize shrinks window.innerHeight alongside visualViewport.height.
  const baselineHeightRef = useRef<number>(
    typeof window !== 'undefined' ? Math.round(window.visualViewport?.height || window.innerHeight) : 800
  );
  const lastOrientationRef = useRef<string>(
    typeof window !== 'undefined'
      ? window.innerWidth > window.innerHeight
        ? 'landscape'
        : 'portrait'
      : 'portrait'
  );

  useEffect(() => {
    const updateViewport = () => {
      const vv = window.visualViewport;
      const height = Math.round(vv ? vv.height : window.innerHeight);
      const offsetTop = Math.round(vv ? vv.offsetTop : 0);
      const orientation = window.innerWidth > window.innerHeight ? 'landscape' : 'portrait';

      const activeTag = document.activeElement?.tagName;
      const isTextFieldFocused = activeTag === 'INPUT' || activeTag === 'TEXTAREA';

      if (orientation !== lastOrientationRef.current) {
        lastOrientationRef.current = orientation;
        baselineHeightRef.current = Math.max(height, window.innerHeight);
      } else if (!isTextFieldFocused || height > baselineHeightRef.current) {
        baselineHeightRef.current = Math.max(height, window.innerHeight);
      }

      const keyboardOpen = baselineHeightRef.current - height > 130;

      const rootStyle = document.documentElement.style;
      rootStyle.setProperty('--vibe-vvh', `${height}px`);
      rootStyle.setProperty('--vibe-vh', `${height}px`);
      rootStyle.setProperty('--vibe-vvt', `${Math.max(0, offsetTop)}px`);

      // Keep browser layout viewport anchored at top so iOS/Android never pushes the header upward
      if (offsetTop > 0 && (window.scrollY !== 0 || document.documentElement.scrollTop !== 0)) {
        window.scrollTo(0, 0);
      }

      setInfo((prev) =>
        prev.viewportHeight === height && prev.keyboardOpen === keyboardOpen
          ? prev
          : { ...prev, viewportHeight: height, keyboardOpen }
      );
    };

    updateViewport();
    const vv = window.visualViewport;
    window.addEventListener('resize', updateViewport);
    window.addEventListener('orientationchange', updateViewport);
    vv?.addEventListener('resize', updateViewport);
    vv?.addEventListener('scroll', updateViewport);

    return () => {
      window.removeEventListener('resize', updateViewport);
      window.removeEventListener('orientationchange', updateViewport);
      vv?.removeEventListener('resize', updateViewport);
      vv?.removeEventListener('scroll', updateViewport);
    };
  }, []);

  return info;
}
