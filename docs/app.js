(function () {
  'use strict';

  /**
   * ==========================================================================
   * CENTRALIZED RELEASE CONFIGURATION
   * Update these fallback values whenever you publish a new GitHub Release.
   * The page also checks the live GitHub Releases API automatically.
   * ==========================================================================
   */
  const RELEASE_CONFIG = {
    owner: 'Ishant11-Nerd',
    repo: 'VIBE',
    tag: 'v1.1.0',
    releasePageUrl: 'https://github.com/Ishant11-Nerd/VIBE/releases/tag/v1.1.0',
    android: {
      filename: 'VIBE-v1.1.0-android.apk',
      sizeText: '15.6 MB',
      url: 'https://github.com/Ishant11-Nerd/VIBE/releases/download/v1.1.0/VIBE-v1.1.0-android.apk',
    },
    windows: {
      filename: 'VIBE-v1.1.0-windows-setup.exe',
      sizeText: '8.4 MB',
      url: 'https://github.com/Ishant11-Nerd/VIBE/releases/download/v1.1.0/VIBE-v1.1.0-windows-setup.exe',
    },
  };

  /**
   * Real VIBE screenshots in docs/assets/ paired across Windows Desktop & Android
   */
  const SHOWCASE_SCREENS = {
    home: {
      windowLabel: 'VIBE — Home & Stories',
      title: 'Home, Conversations & Daily Stories',
      description:
        'Keep direct chats, group conversations, Notes to Self, and 24-hour status updates organized cleanly across Windows and Android.',
      desktopSrc: './assets/Home%20Page%20-%20DESKTOP.png',
      desktopAlt: 'VIBE desktop home screen showing conversations, daily stories bar, and navigation sidebar',
      mobileSrc: './assets/Home%20Page%20-%20MOBILE.jpeg',
      mobileAlt: 'VIBE Android home screen showing chats list, stories bar, and bottom navigation',
      filesLabel: 'Home Page (Desktop + Android)',
    },
    chat: {
      windowLabel: 'VIBE — Real-Time Chat',
      title: 'Live Chat, Voice Notes & Voice Calls',
      description:
        'Reply inline, send Quick Reactions, share waveform voice notes, photos, videos, or link previews, track 3-state delivery chevrons, and start WebRTC voice calls.',
      desktopSrc: './assets/Chat%20-%20DESKTOP.png',
      desktopAlt: 'VIBE desktop chat thread with voice messages, emoji reactions, and theme styling',
      mobileSrc: './assets/Chat%20-%20MOBILE.jpeg',
      mobileAlt: 'VIBE Android live chat conversation screen',
      filesLabel: 'Chat (Desktop + Android)',
    },
    themes: {
      windowLabel: 'VIBE — Theme & Typography Studio',
      title: 'Theme & Typography Studio',
      description:
        'Choose from 9 built-in worlds or customize colors, wallpapers, bubbles, and typography in Custom Studio with JSON import and export.',
      desktopSrc: './assets/Theme%20And%20Typography%20-%20DESKTOP.png',
      desktopAlt: 'VIBE desktop Theme and Typography Studio with live theme previews and controls',
      mobileSrc: './assets/Theme%20And%20Typography%20-%20MOBILE.jpeg',
      mobileAlt: 'VIBE Android Theme and Typography customization controls',
      filesLabel: 'Theme & Typography (Desktop + Android)',
    },
    love: {
      windowLabel: 'VIBE — Special Love Mode',
      title: 'Special Love Mode',
      description:
        'Activate per-conversation romantic styling with rose accents, partner nicknames, Together Since counters, anniversary reminders, and love-burst effects.',
      desktopSrc: './assets/Special%20Love%20Mode%20-%20DESKTOP.png',
      desktopAlt: 'VIBE desktop conversation with Special Love Mode active',
      mobileSrc: './assets/Special%20Love%20Mode%20-%20MOBILE.jpeg',
      mobileAlt: 'VIBE Android chat with Special Love Mode enabled',
      filesLabel: 'Special Love Mode (Desktop + Android)',
    },
    memories: {
      windowLabel: 'VIBE — Memories & Spaces',
      title: 'Shared Memories & Collaborative Spaces',
      description:
        'Collect photo stories, milestones, and starred messages in Timeline, Grid, or Polaroid layouts with Owner, Editor, and Viewer roles.',
      desktopSrc: './assets/Memories%20-%20DESKTOP.png',
      desktopAlt: 'VIBE desktop Memories and collaborative photo spaces screen',
      mobileSrc: './assets/Memories%20-%20MOBILE.jpeg',
      mobileAlt: 'VIBE Android Memories timeline and albums screen',
      filesLabel: 'Memories (Desktop + Android)',
    },
    friends: {
      windowLabel: 'VIBE — Friends & Invites',
      title: 'Private Circle & Friend Invites',
      description:
        'Search by exact @username, share private one-tap invite links, manage friend requests, and control who is allowed to message you.',
      desktopSrc: './assets/Friends%20-%20DESKTOP.png',
      desktopAlt: 'VIBE desktop Friends management and invite link screen',
      mobileSrc: './assets/Friends%20-%20MOBILE.jpeg',
      mobileAlt: 'VIBE Android Friends list and pending requests screen',
      filesLabel: 'Friends (Desktop + Android)',
    },
    settings: {
      windowLabel: 'VIBE — Settings & App Icons',
      title: 'Settings, 15 Chevron Icons & Updates',
      description:
        'Customize your profile, switch between 15 app and Android home screen icons, tune notifications, and check for official GitHub updates.',
      desktopSrc: './assets/Settings%20-%20DESKTOP.png',
      desktopAlt: 'VIBE desktop Settings screen with icon selector and update options',
      mobileSrc: './assets/Settings%20-%20MOBILE.jpeg',
      mobileAlt: 'VIBE Android Settings screen with launcher icon switching and updates',
      filesLabel: 'Settings (Desktop + Android)',
    },
  };

  /* --------------------------------------------------------------------------
     Utilities
     -------------------------------------------------------------------------- */
  function formatBytes(bytes) {
    if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes <= 0) {
      return '';
    }
    const mb = bytes / (1024 * 1024);
    return mb.toFixed(1) + ' MB';
  }

  function isTrustedReleaseUrl(url) {
    if (typeof url !== 'string') return false;
    const prefix = 'https://github.com/' + RELEASE_CONFIG.owner + '/' + RELEASE_CONFIG.repo + '/releases/';
    return url.startsWith(prefix);
  }

  function applyReleaseToDom(data) {
    if (data.tag) {
      document.querySelectorAll('[data-release-tag]').forEach(function (el) {
        el.textContent = data.tag;
      });
    }
    if (data.releasePageUrl && isTrustedReleaseUrl(data.releasePageUrl)) {
      document.querySelectorAll('[data-release-page]').forEach(function (el) {
        el.setAttribute('href', data.releasePageUrl);
      });
    }
    if (data.android && data.android.url && isTrustedReleaseUrl(data.android.url)) {
      document.querySelectorAll('[data-android-download]').forEach(function (el) {
        el.setAttribute('href', data.android.url);
      });
      if (data.android.filename) {
        document.querySelectorAll('[data-android-filename]').forEach(function (el) {
          el.textContent = data.android.filename;
        });
      }
      if (data.android.sizeText) {
        document.querySelectorAll('[data-android-size]').forEach(function (el) {
          el.textContent = data.android.sizeText;
        });
      }
    }
    if (data.windows && data.windows.url && isTrustedReleaseUrl(data.windows.url)) {
      document.querySelectorAll('[data-windows-download]').forEach(function (el) {
        el.setAttribute('href', data.windows.url);
      });
      if (data.windows.filename) {
        document.querySelectorAll('[data-windows-filename]').forEach(function (el) {
          el.textContent = data.windows.filename;
        });
      }
      if (data.windows.sizeText) {
        document.querySelectorAll('[data-windows-size]').forEach(function (el) {
          el.textContent = data.windows.sizeText;
        });
      }
    }
  }

  /* --------------------------------------------------------------------------
     Live GitHub Releases Sync (Safe Fallback to RELEASE_CONFIG)
     -------------------------------------------------------------------------- */
  function syncLatestRelease() {
    applyReleaseToDom(RELEASE_CONFIG);

    if (typeof window.fetch !== 'function') return;

    const endpoint =
      'https://api.github.com/repos/' +
      RELEASE_CONFIG.owner +
      '/' +
      RELEASE_CONFIG.repo +
      '/releases/latest';

    fetch(endpoint, { headers: { Accept: 'application/vnd.github+json' } })
      .then(function (res) {
        if (!res.ok) throw new Error('Release API unavailable');
        return res.json();
      })
      .then(function (release) {
        if (!release || !Array.isArray(release.assets)) return;

        const apkAsset = release.assets.find(function (asset) {
          return asset && typeof asset.name === 'string' && /\.apk$/i.test(asset.name);
        });
        const winAsset = release.assets.find(function (asset) {
          return asset && typeof asset.name === 'string' && /\.exe$/i.test(asset.name);
        });

        const merged = {
          tag: typeof release.tag_name === 'string' ? release.tag_name : RELEASE_CONFIG.tag,
          releasePageUrl:
            typeof release.html_url === 'string' ? release.html_url : RELEASE_CONFIG.releasePageUrl,
          android: apkAsset
            ? {
                filename: apkAsset.name,
                sizeText: formatBytes(apkAsset.size) || RELEASE_CONFIG.android.sizeText,
                url: apkAsset.browser_download_url,
              }
            : RELEASE_CONFIG.android,
          windows: winAsset
            ? {
                filename: winAsset.name,
                sizeText: formatBytes(winAsset.size) || RELEASE_CONFIG.windows.sizeText,
                url: winAsset.browser_download_url,
              }
            : RELEASE_CONFIG.windows,
        };

        applyReleaseToDom(merged);
      })
      .catch(function () {
        // Silently retain verified RELEASE_CONFIG fallbacks when offline or rate-limited
      });
  }

  /* --------------------------------------------------------------------------
     Interactive Product Showcase Controller
     -------------------------------------------------------------------------- */
  function initShowcase() {
    const screenTabs = document.getElementById('screen-tabs');
    const viewModes = document.getElementById('view-modes');
    const pairEl = document.getElementById('showcase-pair');
    const desktopImg = document.getElementById('showcase-desktop-img');
    const mobileImg = document.getElementById('showcase-mobile-img');
    const desktopTrigger = document.getElementById('showcase-desktop-trigger');
    const mobileTrigger = document.getElementById('showcase-mobile-trigger');
    const windowLabel = document.getElementById('showcase-window-label');
    const captionTitle = document.getElementById('showcase-caption-title');
    const captionText = document.getElementById('showcase-caption-text');
    const metaFiles = document.getElementById('showcase-meta-files');

    if (!screenTabs || !viewModes || !pairEl || !desktopImg || !mobileImg) return;

    function selectScreen(screenKey) {
      const data = SHOWCASE_SCREENS[screenKey];
      if (!data) return;

      screenTabs.querySelectorAll('[data-screen]').forEach(function (btn) {
        const active = btn.getAttribute('data-screen') === screenKey;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-selected', active ? 'true' : 'false');
      });

      desktopImg.setAttribute('src', data.desktopSrc);
      desktopImg.setAttribute('alt', data.desktopAlt);
      mobileImg.setAttribute('src', data.mobileSrc);
      mobileImg.setAttribute('alt', data.mobileAlt);

      if (desktopTrigger) {
        desktopTrigger.setAttribute('data-lightbox-src', data.desktopSrc);
        desktopTrigger.setAttribute('data-lightbox-title', data.title + ' — Windows Desktop');
      }
      if (mobileTrigger) {
        mobileTrigger.setAttribute('data-lightbox-src', data.mobileSrc);
        mobileTrigger.setAttribute('data-lightbox-title', data.title + ' — Android Mobile');
      }
      if (windowLabel) windowLabel.textContent = data.windowLabel;
      if (captionTitle) captionTitle.textContent = data.title;
      if (captionText) captionText.textContent = data.description;
      if (metaFiles) metaFiles.textContent = data.filesLabel;
    }

    function selectMode(mode) {
      viewModes.querySelectorAll('[data-mode]').forEach(function (btn) {
        const active = btn.getAttribute('data-mode') === mode;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      });

      pairEl.classList.remove('mode-desktop', 'mode-mobile');
      if (mode === 'desktop') pairEl.classList.add('mode-desktop');
      if (mode === 'mobile') pairEl.classList.add('mode-mobile');
    }

    screenTabs.addEventListener('click', function (event) {
      const btn = event.target.closest('[data-screen]');
      if (!btn) return;
      selectScreen(btn.getAttribute('data-screen'));
    });

    viewModes.addEventListener('click', function (event) {
      const btn = event.target.closest('[data-mode]');
      if (!btn) return;
      selectMode(btn.getAttribute('data-mode'));
    });
  }

  /* --------------------------------------------------------------------------
     Accessible Screenshot Lightbox
     -------------------------------------------------------------------------- */
  function initLightbox() {
    const lightbox = document.getElementById('lightbox');
    const lightboxImg = document.getElementById('lightbox-img');
    const lightboxTitle = document.getElementById('lightbox-title');
    const closeBtn = document.getElementById('lightbox-close');
    if (!lightbox || !lightboxImg || !closeBtn) return;

    let lastFocused = null;

    function openLightbox(src, title, alt) {
      if (!src) return;
      lastFocused = document.activeElement;
      lightboxImg.setAttribute('src', src);
      lightboxImg.setAttribute('alt', alt || title || 'VIBE Screenshot');
      if (lightboxTitle) {
        lightboxTitle.textContent = title || 'VIBE Screenshot';
      }
      lightbox.removeAttribute('hidden');
      document.body.style.overflow = 'hidden';
      closeBtn.focus();
    }

    function closeLightbox() {
      if (lightbox.hasAttribute('hidden')) return;
      lightbox.setAttribute('hidden', '');
      lightboxImg.setAttribute('src', '');
      document.body.style.overflow = '';
      if (lastFocused && typeof lastFocused.focus === 'function') {
        lastFocused.focus();
      }
    }

    document.addEventListener('click', function (event) {
      const trigger = event.target.closest('[data-lightbox-src]');
      if (!trigger) return;
      const src = trigger.getAttribute('data-lightbox-src');
      const title = trigger.getAttribute('data-lightbox-title');
      const img = trigger.querySelector('img');
      openLightbox(src, title, img ? img.getAttribute('alt') : title);
    });

    closeBtn.addEventListener('click', closeLightbox);

    lightbox.addEventListener('click', function (event) {
      if (event.target === lightbox) {
        closeLightbox();
      }
    });

    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') {
        closeLightbox();
      }
    });
  }

  /* --------------------------------------------------------------------------
     FAQ Accordion
     -------------------------------------------------------------------------- */
  function initFaq() {
    const list = document.getElementById('faq-list');
    if (!list) return;

    list.addEventListener('click', function (event) {
      const trigger = event.target.closest('.faq-trigger');
      if (!trigger) return;
      const panelId = trigger.getAttribute('aria-controls');
      const panel = panelId ? document.getElementById(panelId) : null;
      if (!panel) return;

      const isOpen = trigger.getAttribute('aria-expanded') === 'true';
      trigger.setAttribute('aria-expanded', isOpen ? 'false' : 'true');
      if (isOpen) {
        panel.setAttribute('hidden', '');
      } else {
        panel.removeAttribute('hidden');
      }
    });
  }

  /* --------------------------------------------------------------------------
     Mobile Navigation Drawer
     -------------------------------------------------------------------------- */
  function initMobileNav() {
    const toggle = document.getElementById('menu-toggle');
    const drawer = document.getElementById('mobile-drawer');
    if (!toggle || !drawer) return;

    function closeDrawer() {
      drawer.classList.remove('is-open');
      toggle.setAttribute('aria-expanded', 'false');
    }

    toggle.addEventListener('click', function () {
      const open = drawer.classList.toggle('is-open');
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    });

    drawer.addEventListener('click', function (event) {
      if (event.target.closest('a')) {
        closeDrawer();
      }
    });

    window.addEventListener('resize', function () {
      if (window.innerWidth > 820) {
        closeDrawer();
      }
    });
  }

  /* --------------------------------------------------------------------------
     Scroll-Reveal Animations (Reduced-Motion Safe)
     -------------------------------------------------------------------------- */
  function initReveal() {
    const nodes = document.querySelectorAll('[data-reveal]');
    if (!nodes.length) return;

    const reducedMotion =
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (reducedMotion || typeof window.IntersectionObserver !== 'function') {
      nodes.forEach(function (el) {
        el.classList.add('is-visible');
      });
      return;
    }

    document.documentElement.classList.add('js-ready');

    const observer = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.08, rootMargin: '0px 0px -32px 0px' }
    );

    nodes.forEach(function (el) {
      observer.observe(el);
    });
  }

  /* --------------------------------------------------------------------------
     Invite Link Landing & App Deep-Link Fallback (?invite=username)
     -------------------------------------------------------------------------- */
  function parseInviteHandleFromLocation() {
    try {
      const searchParams = new URLSearchParams(window.location.search);
      let raw = searchParams.get('invite') || searchParams.get('u') || '';

      if (!raw && window.location.hash) {
        const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
        raw = hashParams.get('invite') || hashParams.get('u') || '';
      }

      if (!raw) {
        const match = window.location.pathname.match(/\/invite\/([a-zA-Z0-9_@.-]+)/i);
        if (match && match[1]) raw = match[1];
      }

      const clean = String(raw)
        .trim()
        .toLowerCase()
        .replace(/^@+/, '')
        .replace(/[^a-z0-9_]/g, '');
      return /^[a-z0-9_]{3,24}$/.test(clean) ? clean : '';
    } catch {
      return '';
    }
  }

  function initInviteLanding() {
    const card = document.getElementById('invite-landing-card');
    const handleDisplay = document.getElementById('invite-handle-display');
    const inlineCode = document.getElementById('invite-code-inline');
    const openAppBtn = document.getElementById('invite-open-app-btn');
    const copyCodeBtn = document.getElementById('invite-copy-code-btn');
    const dismissBtn = document.getElementById('invite-dismiss-btn');

    if (!card || !handleDisplay || !openAppBtn || !copyCodeBtn) return;

    const handle = parseInviteHandleFromLocation();
    if (!handle) return;

    const atHandle = '@' + handle;
    handleDisplay.textContent = atHandle;
    if (inlineCode) inlineCode.textContent = atHandle;

    const isAndroid = /Android/i.test(navigator.userAgent || '');
    const customSchemeUrl = 'com.vibe.messaging://invite/' + encodeURIComponent(handle);
    const androidIntentUrl =
      'intent://invite/' +
      encodeURIComponent(handle) +
      '#Intent;scheme=com.vibe.messaging;package=com.vibe.messaging;S.browser_fallback_url=' +
      encodeURIComponent(window.location.href) +
      ';end';

    openAppBtn.setAttribute('href', isAndroid ? androidIntentUrl : customSchemeUrl);
    card.removeAttribute('hidden');

    copyCodeBtn.addEventListener('click', function () {
      const labelSpan = copyCodeBtn.querySelector('span');
      const doneText = 'Copied ' + atHandle;
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        navigator.clipboard
          .writeText(atHandle)
          .then(function () {
            if (labelSpan) labelSpan.textContent = doneText;
            window.setTimeout(function () {
              if (labelSpan) labelSpan.textContent = 'Copy Invite Code';
            }, 2200);
          })
          .catch(function () {
            if (labelSpan) labelSpan.textContent = 'Code: ' + atHandle;
          });
      } else if (labelSpan) {
        labelSpan.textContent = 'Code: ' + atHandle;
      }
    });

    if (dismissBtn) {
      dismissBtn.addEventListener('click', function () {
        card.setAttribute('hidden', '');
        try {
          const url = new URL(window.location.href);
          url.searchParams.delete('invite');
          url.searchParams.delete('u');
          window.history.replaceState({}, '', url.toString());
        } catch {
          // ignore
        }
      });
    }
  }

  /* --------------------------------------------------------------------------
     Boot
     -------------------------------------------------------------------------- */
  function boot() {
    initReveal();
    initMobileNav();
    initShowcase();
    initLightbox();
    initFaq();
    initInviteLanding();
    syncLatestRelease();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
