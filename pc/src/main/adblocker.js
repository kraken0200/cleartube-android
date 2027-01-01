const fs = require('fs');
const path = require('path');
const { app, net } = require('electron');
const { ElectronBlocker } = require('@ghostery/adblocker-electron');

const CACHE_FILENAME = 'adblocker-engine-v3.bin';

// Use Electron's net.fetch so Chromium's native OS certificate store is respected
// even inside the standalone ClearTube.exe without extra NODE_OPTIONS flags.
const systemFetch = (url, init) => net.fetch(url, init);

function getCachePath() {
  return path.join(app.getPath('userData'), CACHE_FILENAME);
}

// Lightweight DOM/player guard injected into YouTube pages when Shield is enabled.
// Removes leftover ad renderers and speeds/skips unblocked pre-roll ad playback.
const YOUTUBE_AD_GUARD_CSS = `
  ytd-ad-slot-renderer,
  ytd-banner-promo-renderer,
  ytd-display-ad-renderer,
  ytd-in-feed-ad-layout-renderer,
  ytd-promoted-sparkles-web-renderer,
  ytd-promoted-video-renderer,
  ytd-statement-banner-renderer,
  ytd-rich-item-renderer:has(ytd-ad-slot-renderer),
  #masthead-ad,
  #player-ads,
  .ytp-ad-overlay-container,
  .ytp-ad-text-overlay,
  ytd-mealbar-promo-renderer,
  ytd-enforcement-message-view-model {
    display: none !important;
  }
`;

const YOUTUBE_AD_GUARD_JS = `
(() => {
  if (window.__clearTubeAdGuardInstalled) return;
  window.__clearTubeAdGuardInstalled = true;

  const isEnabled = () => window.__clearTubeAdblockEnabled !== false;

  function sweepAds() {
    if (!isEnabled()) return;
    const player = document.querySelector('#movie_player');
    if (player && player.classList.contains('ad-showing')) {
      const video = document.querySelector('video');
      if (video && Number.isFinite(video.duration) && video.duration > 0) {
        video.muted = true;
        if (video.currentTime < video.duration - 0.1) {
          video.currentTime = video.duration;
        }
      }
      const skipBtn = document.querySelector(
        '.ytp-skip-ad-button, .ytp-ad-skip-button, .ytp-ad-skip-button-modern, button[id^="skip-button"]'
      );
      if (skipBtn) skipBtn.click();
    }

    // Dismiss any stray enforcement/promo dialog gracefully
    const dismiss = document.querySelector(
      'ytd-enforcement-message-view-model #dismiss-button button, tp-yt-paper-dialog ytd-mealbar-promo-renderer #dismiss-button'
    );
    if (dismiss) dismiss.click();
  }

  const observer = new MutationObserver(() => sweepAds());
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['class']
  });

  setInterval(sweepAds, 600);
  sweepAds();
})();
`;

class AdblockController {
  constructor(session, onStatsChange) {
    this.session = session;
    this.onStatsChange = onStatsChange;
    this.blocker = null;
    this.ready = false;
    this.enabled = true;
    this.updating = false;
    this.lastUpdated = null;
    this.lastError = null;
    this.blockedCount = 0;
    this.redirectedCount = 0;
    this.domainCounts = new Map();
    this._emitTimer = null;
  }

  getStats() {
    const topDomains = Array.from(this.domainCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([domain, count]) => ({ domain, count }));

    return {
      ready: this.ready,
      enabled: this.enabled,
      updating: this.updating,
      blockedCount: this.blockedCount,
      redirectedCount: this.redirectedCount,
      topDomains,
      lastUpdated: this.lastUpdated,
      lastError: this.lastError
    };
  }

  _scheduleEmit() {
    if (this._emitTimer) return;
    this._emitTimer = setTimeout(() => {
      this._emitTimer = null;
      this.onStatsChange?.(this.getStats());
    }, 250);
  }

  _recordHit(request, isRedirect = false) {
    if (isRedirect) this.redirectedCount += 1;
    else this.blockedCount += 1;

    try {
      const host = new URL(request.url).hostname.replace(/^www\./, '');
      if (host) {
        this.domainCounts.set(host, (this.domainCounts.get(host) || 0) + 1);
      }
    } catch {
      // Ignore malformed URLs
    }
    this._scheduleEmit();
  }

  _attachEvents(blocker) {
    // Wrap onBeforeRequest so every canceled/redirected request is counted deterministically
    // regardless of whether FiltersEngine emits observer events on match().
    if (blocker.__ctWrapped) return;
    blocker.__ctWrapped = true;
    const origOnBeforeRequest = blocker.onBeforeRequest;
    blocker.onBeforeRequest = (details, callback) => {
      origOnBeforeRequest(details, (response) => {
        if (response?.cancel) {
          this._recordHit({ url: details.url }, false);
        } else if (response?.redirectURL) {
          this._recordHit({ url: details.url }, true);
        }
        callback(response);
      });
    };

    // Proxy Ghostery's cosmetic injector:
    // - Keep CSS cosmetic filters (safe & clean).
    // - Skip Ghostery's duplicate scriptlet injection (JSONPath redeclaration + stack overflow
    //   crashes YouTube's Polymer UI and breaks video loading & the Sign-In button).
    const origOnInject = blocker.onInjectCosmeticFilters;
    blocker.onInjectCosmeticFilters = (event, url, msg) => {
      const safeSender = new Proxy(event.sender, {
        get(target, prop) {
          const val = target[prop];
          if (prop === 'executeJavaScript') {
            return () => Promise.resolve(undefined);
          }
          if (prop === 'insertCSS') {
            return (...args) => {
              if (target.isDestroyed()) return Promise.resolve();
              return val.apply(target, args).catch(() => undefined);
            };
          }
          return typeof val === 'function' ? val.bind(target) : val;
        }
      });
      const wrappedEvent = { ...event, sender: safeSender };
      return origOnInject(wrappedEvent, url, msg).catch(() => undefined);
    };
  }

  async init(enabled = true) {
    this.enabled = Boolean(enabled);
    this.lastError = null;
    const cachePath = getCachePath();

    try {
      if (fs.existsSync(cachePath)) {
        const buf = fs.readFileSync(cachePath);
        this.blocker = ElectronBlocker.deserialize(buf);
        const stat = fs.statSync(cachePath);
        this.lastUpdated = stat.mtime.toISOString();
      } else {
        this.blocker = await ElectronBlocker.fromPrebuiltAdsAndTracking(systemFetch, {
          path: cachePath,
          read: async (p) => fs.promises.readFile(p),
          write: async (p, data) => fs.promises.writeFile(p, data)
        });
        this.lastUpdated = new Date().toISOString();
      }

      this._attachEvents(this.blocker);
      // Disable Ghostery's automatic cosmetic/scriptlet preload — its duplicate JSONPath
      // scriptlet injection crashes YouTube's Polymer runtime (blank feed & broken Sign-In).
      // ClearTube provides clean, conflict-free ad-slot CSS + ad-skip guard instead.
      this.blocker.config.loadCosmeticFilters = false;
      this.ready = true;
      this.setEnabled(this.enabled);
    } catch (err) {
      this.lastError = err?.message || 'Failed to load adblock filter lists';
      this.ready = false;
      this._scheduleEmit();
    }
    return this.getStats();
  }

  async updateFilters() {
    if (this.updating) return this.getStats();
    this.updating = true;
    this.lastError = null;
    this.onStatsChange?.(this.getStats());

    try {
      const fresh = await ElectronBlocker.fromPrebuiltAdsAndTracking(systemFetch);
      const cachePath = getCachePath();
      fs.mkdirSync(path.dirname(cachePath), { recursive: true });
      fs.writeFileSync(cachePath, fresh.serialize());

      // Swap cleanly
      if (this.blocker && this.blocker.isBlockingEnabled(this.session)) {
        this.blocker.disableBlockingInSession(this.session);
      }
      this.blocker = fresh;
      this._attachEvents(this.blocker);
      this.blocker.config.loadCosmeticFilters = false;
      this.ready = true;
      this.lastUpdated = new Date().toISOString();

      if (this.enabled) {
        this.blocker.enableBlockingInSession(this.session);
      }
    } catch (err) {
      this.lastError = err?.message || 'Filter update failed';
    } finally {
      this.updating = false;
      this.onStatsChange?.(this.getStats());
    }
    return this.getStats();
  }

  setEnabled(flag) {
    this.enabled = Boolean(flag);
    if (this.blocker && this.ready) {
      const active = this.blocker.isBlockingEnabled(this.session);
      if (this.enabled && !active) {
        this.blocker.enableBlockingInSession(this.session);
      } else if (!this.enabled && active) {
        this.blocker.disableBlockingInSession(this.session);
      }
    }
    this.onStatsChange?.(this.getStats());
    return this.getStats();
  }

  resetStats() {
    this.blockedCount = 0;
    this.redirectedCount = 0;
    this.domainCounts.clear();
    this.onStatsChange?.(this.getStats());
    return this.getStats();
  }
}

module.exports = {
  AdblockController,
  YOUTUBE_AD_GUARD_CSS,
  YOUTUBE_AD_GUARD_JS
};
