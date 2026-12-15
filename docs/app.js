(() => {
  'use strict';

  const GITHUB_OWNER = 'Ishant11-Nerd';
  const GITHUB_REPO = 'VIBE';
  const LATEST_RELEASE_API = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`;
  const TRUSTED_PREFIX = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases/`.toLowerCase();

  function isTrustedReleaseUrl(rawUrl) {
    if (typeof rawUrl !== 'string' || !rawUrl) return false;
    try {
      const parsed = new URL(rawUrl);
      return (
        parsed.protocol === 'https:' &&
        parsed.hostname.toLowerCase() === 'github.com' &&
        parsed.href.toLowerCase().startsWith(TRUSTED_PREFIX)
      );
    } catch {
      return false;
    }
  }

  function formatMegabytes(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) return '';
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  function formatReleaseDate(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  }

  // 1. Mobile navigation drawer
  const menuBtn = document.getElementById('mobile-menu-btn');
  const mobileDrawer = document.getElementById('mobile-drawer');
  if (menuBtn && mobileDrawer) {
    menuBtn.addEventListener('click', () => {
      const isOpen = mobileDrawer.classList.toggle('is-open');
      menuBtn.setAttribute('aria-expanded', String(isOpen));
    });

    mobileDrawer.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', () => {
        mobileDrawer.classList.remove('is-open');
        menuBtn.setAttribute('aria-expanded', 'false');
      });
    });
  }

  // 2. Installation guide platform tabs
  const tabButtons = Array.from(document.querySelectorAll('[role="tab"][data-install-tab]'));
  const tabPanels = Array.from(document.querySelectorAll('[role="tabpanel"][data-install-panel]'));

  function activateInstallTab(targetKey) {
    tabButtons.forEach((btn) => {
      const active = btn.getAttribute('data-install-tab') === targetKey;
      btn.setAttribute('aria-selected', String(active));
      btn.setAttribute('tabindex', active ? '0' : '-1');
    });
    tabPanels.forEach((panel) => {
      const active = panel.getAttribute('data-install-panel') === targetKey;
      panel.hidden = !active;
    });
  }

  tabButtons.forEach((btn, idx) => {
    btn.addEventListener('click', () => {
      const key = btn.getAttribute('data-install-tab');
      if (key) activateInstallTab(key);
    });
    btn.addEventListener('keydown', (ev) => {
      if (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') {
        ev.preventDefault();
        const nextIdx =
          ev.key === 'ArrowRight'
            ? (idx + 1) % tabButtons.length
            : (idx - 1 + tabButtons.length) % tabButtons.length;
        const nextBtn = tabButtons[nextIdx];
        const key = nextBtn.getAttribute('data-install-tab');
        if (key) {
          activateInstallTab(key);
          nextBtn.focus();
        }
      }
    });
  });

  // 3. FAQ accordion
  document.querySelectorAll('.faq-trigger').forEach((trigger) => {
    trigger.addEventListener('click', () => {
      const expanded = trigger.getAttribute('aria-expanded') === 'true';
      const panelId = trigger.getAttribute('aria-controls');
      const panel = panelId ? document.getElementById(panelId) : null;
      trigger.setAttribute('aria-expanded', String(!expanded));
      if (panel) {
        panel.hidden = expanded;
      }
    });
  });

  // 4. Screenshot lightbox preview + resilient image fallback
  const lightbox = document.getElementById('screenshot-lightbox');
  const lightboxImg = document.getElementById('lightbox-img');
  const lightboxTitle = document.getElementById('lightbox-title');
  const lightboxClose = document.getElementById('lightbox-close');
  let lastTriggerEl = null;

  document.querySelectorAll('.media-frame img').forEach((img) => {
    img.addEventListener('error', () => {
      const frame = img.closest('.media-frame');
      if (frame) frame.classList.add('is-fallback');
    });
  });

  function closeLightbox() {
    if (!lightbox) return;
    lightbox.hidden = true;
    document.body.style.overflow = '';
    if (lastTriggerEl) {
      lastTriggerEl.focus();
      lastTriggerEl = null;
    }
  }

  document.querySelectorAll('.media-trigger').forEach((trigger) => {
    trigger.addEventListener('click', () => {
      const img = trigger.querySelector('img');
      const frame = trigger.querySelector('.media-frame');
      if (!lightbox || !lightboxImg || !lightboxTitle || !img || frame?.classList.contains('is-fallback')) {
        return;
      }
      lastTriggerEl = trigger;
      lightboxImg.src = img.currentSrc || img.src;
      lightboxImg.alt = img.alt;
      lightboxTitle.textContent = trigger.getAttribute('data-caption') || img.alt;
      lightbox.hidden = false;
      document.body.style.overflow = 'hidden';
      if (lightboxClose) lightboxClose.focus();
    });
  });

  if (lightboxClose) {
    lightboxClose.addEventListener('click', closeLightbox);
  }
  if (lightbox) {
    lightbox.addEventListener('click', (ev) => {
      if (ev.target === lightbox) closeLightbox();
    });
  }
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && lightbox && !lightbox.hidden) {
      closeLightbox();
    }
  });

  // 5. Progressive enhancement: sync latest GitHub Release metadata safely (fallback v1.0.0 is already static in HTML)
  async function syncLatestGitHubRelease() {
    try {
      const resp = await fetch(LATEST_RELEASE_API, {
        headers: { Accept: 'application/vnd.github+json' },
      });
      if (!resp.ok) return;
      const release = await resp.json();
      if (!release || release.draft || release.prerelease || !Array.isArray(release.assets)) {
        return;
      }

      const tag = typeof release.tag_name === 'string' ? release.tag_name.trim() : '';
      const releaseUrl = isTrustedReleaseUrl(release.html_url) ? release.html_url : '';
      const publishedText = formatReleaseDate(release.published_at);

      if (tag) {
        document.querySelectorAll('[data-release-version]').forEach((el) => {
          el.textContent = tag;
        });
      }
      if (publishedText) {
        document.querySelectorAll('[data-release-date]').forEach((el) => {
          el.textContent = publishedText;
        });
      }
      if (releaseUrl) {
        document.querySelectorAll('[data-release-notes-link]').forEach((el) => {
          el.setAttribute('href', releaseUrl);
        });
      }

      const apkAsset = release.assets.find(
        (a) =>
          typeof a?.name === 'string' &&
          a.name.toLowerCase().endsWith('.apk') &&
          isTrustedReleaseUrl(a.browser_download_url)
      );
      if (apkAsset) {
        document.querySelectorAll('[data-android-download]').forEach((el) => {
          el.setAttribute('href', apkAsset.browser_download_url);
        });
        const nameEl = document.getElementById('android-asset-name');
        const sizeEl = document.getElementById('android-asset-size');
        if (nameEl) nameEl.textContent = apkAsset.name;
        if (sizeEl && apkAsset.size) sizeEl.textContent = formatMegabytes(apkAsset.size);
      }

      const winAsset =
        release.assets.find(
          (a) =>
            typeof a?.name === 'string' &&
            a.name.toLowerCase().endsWith('.exe') &&
            isTrustedReleaseUrl(a.browser_download_url)
        ) ||
        release.assets.find(
          (a) =>
            typeof a?.name === 'string' &&
            a.name.toLowerCase().endsWith('.msi') &&
            isTrustedReleaseUrl(a.browser_download_url)
        );
      if (winAsset) {
        document.querySelectorAll('[data-windows-download]').forEach((el) => {
          el.setAttribute('href', winAsset.browser_download_url);
        });
        const nameEl = document.getElementById('windows-asset-name');
        const sizeEl = document.getElementById('windows-asset-size');
        if (nameEl) nameEl.textContent = winAsset.name;
        if (sizeEl && winAsset.size) sizeEl.textContent = formatMegabytes(winAsset.size);
      }
    } catch {
      // Offline or rate-limited: verified static v1.0.0 links in HTML remain active.
    }
  }

  void syncLatestGitHubRelease();
})();
