import { useEffect, useState } from 'react';

export interface MobilePlatformInfo {
  isIOS: boolean;
  isAndroid: boolean;
  isStandalone: boolean;
  isTouch: boolean;
  keyboardOpen: boolean;
  viewportHeight: number;
}

/**
 * Tracks real visualViewport height (for iOS Safari & Android Chrome virtual keyboards)
 * and sets `--vibe-vh` so the chat composer sits flush above the mobile keyboard.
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
    const isIOS = /iphone|ipad|ipod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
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
      viewportHeight: window.visualViewport?.height || window.innerHeight,
    };
  });

  useEffect(() => {
    const updateViewport = () => {
      const vv = window.visualViewport;
      const height = vv ? Math.round(vv.height) : window.innerHeight;
      const keyboardOpen = window.innerHeight - height > 130;
      document.documentElement.style.setProperty('--vibe-vh', `${height}px`);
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
