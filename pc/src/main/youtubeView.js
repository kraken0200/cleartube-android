const { WebContentsView, session, shell } = require('electron');
const { YOUTUBE_AD_GUARD_CSS, YOUTUBE_AD_GUARD_JS } = require('./adblocker');
const { buildYouTubeCustomizationCss, THEME_PALETTES } = require('./youtubeThemes');
const { PLAYER_ENHANCEMENTS_JS } = require('./playerEnhancements');
const { fetchSponsorSegments, fetchDislikes } = require('./communityApi');
const { extractVideoId } = require('./localStore');

const YT_HOME = 'https://www.youtube.com';

// Keep YouTube media & pages inside the app; external links open in default browser.
const ALLOWED_HOST_SUFFIXES = [
  'youtube.com',
  'youtu.be',
  'youtube-nocookie.com',
  'googlevideo.com',
  'ytimg.com',
  'ggpht.com',
  'consent.youtube.com',
  'consent.google.com',
  'gstatic.com',
  'googleusercontent.com'
];

function isAllowedHost(urlString) {
  if (urlString === 'about:blank') return true;
  try {
    const parsed = new URL(urlString);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return ALLOWED_HOST_SUFFIXES.some((s) => host === s || host.endsWith('.' + s));
  } catch {
    return false;
  }
}

function isYouTubePage(urlString) {
  try {
    const host = new URL(urlString).hostname.toLowerCase();
    return host === 'youtube.com' || host.endsWith('.youtube.com');
  } catch {
    return false;
  }
}

function buildChromeUserAgent() {
  const chromeVersion = process.versions.chrome || '134.0.0.0';
  return `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromeVersion} Safari/537.36`;
}

class YouTubeViewController {
  constructor(mainWindow, adblocker, localStore, initialSettings, onEvent) {
    this.mainWindow = mainWindow;
    this.adblocker = adblocker;
    this.localStore = localStore;
    this.settings = initialSettings;
    this.onEvent = onEvent;
    this.session = session.fromPartition('persist:cleartube');
    this.userAgent = buildChromeUserAgent();
    this.session.setUserAgent(this.userAgent);

    this.view = null;
    this.mounted = false;
    this.visible = false;
    this.currentUrl = '';
    this.currentTitle = 'YouTube';
    this.isLoading = false;
    this.lastBounds = { x: 0, y: 0, width: 0, height: 0 };
    this._adGuardCssKey = null;
    this._themeCssKey = null;
    this._hasLoadedOnce = false;
    this._lastEnhancedVideoId = null;
    this._lastRecordedVideoId = null;
  }

  getSession() {
    return this.session;
  }

  ensureCreated() {
    if (this.view) return this.view;

    // Keep default backgroundThrottling so Electron 45 WebContentsView renders YouTube reliably.
    this.view = new WebContentsView({
      webPreferences: {
        session: this.session,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        spellcheck: true
      }
    });

    this.view.webContents.setUserAgent(this.userAgent);
    this.view.setBackgroundColor('#0b0c0f');
    this.view.setVisible(false);

    this._wireEvents();
    this.mainWindow.contentView.addChildView(this.view);
    this.mounted = true;

    const initialZoom = Number(this.settings?.zoomFactor) || 1;
    this.view.webContents.setZoomFactor(initialZoom);

    return this.view;
  }

  _wireEvents() {
    const wc = this.view.webContents;
    wc.setMaxListeners(50);

    wc.setWindowOpenHandler(({ url }) => {
      if (isAllowedHost(url)) {
        wc.loadURL(url).catch(() => {});
      } else if (/^https?:\/\//i.test(url)) {
        shell.openExternal(url);
      }
      return { action: 'deny' };
    });

    wc.on('will-navigate', (event, url) => {
      if (!isAllowedHost(url) && /^https?:\/\//i.test(url)) {
        event.preventDefault();
        shell.openExternal(url);
      }
    });

    wc.on('did-start-loading', () => {
      this.isLoading = true;
      this._emitState();
    });

    wc.on('did-stop-loading', () => {
      this.isLoading = false;
      this._emitState();
      this.injectGuardsAndTheme();
      this.enhanceActiveVideo();
    });

    wc.on('did-navigate', (_e, url) => {
      this.currentUrl = url;
      this._emitState();
      this.injectGuardsAndTheme();
      this.enhanceActiveVideo();
    });

    wc.on('did-navigate-in-page', (_e, url) => {
      this.currentUrl = url;
      this._emitState();
      this.injectGuardsAndTheme();
      this.enhanceActiveVideo();
    });

    wc.on('page-title-updated', (_e, title) => {
      this.currentTitle = title || 'YouTube';
      this._emitState();
    });

    wc.on('dom-ready', () => {
      this.injectGuardsAndTheme();
    });

    wc.on('did-fail-load', (_e, errorCode, errorDescription, validatedURL, isMainFrame) => {
      if (!isMainFrame || errorCode === -3) return;
      this.isLoading = false;
      this.onEvent?.('yt:error', { errorCode, errorDescription, url: validatedURL });
      this._emitState();
    });

    wc.on('enter-html-full-screen', () => this.onEvent?.('yt:fullscreen', true));
    wc.on('leave-html-full-screen', () => this.onEvent?.('yt:fullscreen', false));
  }

  _emitState() {
    const wc = this.view?.webContents;
    const videoId = extractVideoId(this.currentUrl);
    this.onEvent?.('yt:state', {
      url: this.currentUrl,
      title: this.currentTitle,
      videoId,
      isLoading: this.isLoading,
      canGoBack: Boolean(wc?.navigationHistory?.canGoBack?.()),
      canGoForward: Boolean(wc?.navigationHistory?.canGoForward?.()),
      zoomFactor: wc ? wc.getZoomFactor() : 1,
      visible: this.visible,
      loaded: this._hasLoadedOnce
    });
  }

  async injectGuardsAndTheme() {
    const wc = this.view?.webContents;
    if (!wc || wc.isDestroyed()) return;

    const url = wc.getURL() || this.currentUrl || '';
    if (!isYouTubePage(url)) return;

    try {
      await wc.executeJavaScript(
        `window.__clearTubeAdblockEnabled = ${Boolean(this.settings?.adblockEnabled)};`
      ).catch(() => {});

      if (this.settings?.adblockEnabled) {
        if (!this._adGuardCssKey) {
          this._adGuardCssKey = await wc.insertCSS(YOUTUBE_AD_GUARD_CSS, { cssOrigin: 'user' }).catch(() => null);
        }
        await wc.executeJavaScript(YOUTUBE_AD_GUARD_JS).catch(() => {});
      } else if (this._adGuardCssKey) {
        await wc.removeInsertedCSS(this._adGuardCssKey).catch(() => {});
        this._adGuardCssKey = null;
      }

      const nextCss = buildYouTubeCustomizationCss(this.settings);
      if (this._themeCssKey) {
        await wc.removeInsertedCSS(this._themeCssKey).catch(() => {});
        this._themeCssKey = null;
      }
      this._themeCssKey = await wc.insertCSS(nextCss, { cssOrigin: 'user' }).catch(() => null);

      if (this.settings?.syncThemeToYouTube !== false) {
        const scheme = THEME_PALETTES[this.settings?.theme]?.scheme || 'dark';
        await wc.executeJavaScript(`
          (() => {
            const root = document.documentElement;
            if ('${scheme}' === 'dark') root.setAttribute('dark', '');
            else root.removeAttribute('dark');
          })();
        `).catch(() => {});
      }

      // Inject Phase 4 player enhancement runtime & sync config
      await wc.executeJavaScript(PLAYER_ENHANCEMENTS_JS).catch(() => {});
      const cfg = {
        sponsorBlockEnabled: this.settings?.sponsorBlockEnabled !== false,
        sponsorBlockAutoSkip: this.settings?.sponsorBlockAutoSkip !== false,
        dislikesEnabled: this.settings?.dislikesEnabled !== false,
        scrollVolumeEnabled: this.settings?.scrollVolumeEnabled !== false,
        accent: this.settings?.accent || '#ff4558'
      };
      await wc.executeJavaScript(`
        window.__ctConfig = Object.assign(window.__ctConfig || {}, ${JSON.stringify(cfg)});
        if (window.__ctTick) window.__ctTick();
      `).catch(() => {});

      if (this.settings?.theaterMode && /\/watch/i.test(url)) {
        await wc.executeJavaScript(`
          (() => {
            const flexy = document.querySelector('ytd-watch-flexy');
            if (flexy && !flexy.hasAttribute('theater')) {
              const btn = document.querySelector('.ytp-size-button');
              if (btn) btn.click();
            }
          })();
        `).catch(() => {});
      }
    } catch {
      // Ignore transient navigation races
    }
  }

  async enhanceActiveVideo() {
    const wc = this.view?.webContents;
    if (!wc || wc.isDestroyed()) return;
    const url = wc.getURL() || this.currentUrl || '';
    const videoId = extractVideoId(url);
    if (!videoId) {
      this._lastEnhancedVideoId = null;
      await wc.executeJavaScript(`window.__ctSponsorSegments = []; window.__ctDislikeData = null; if (window.__ctTick) window.__ctTick();`).catch(() => {});
      return;
    }

    if (videoId === this._lastEnhancedVideoId) return;
    this._lastEnhancedVideoId = videoId;

    await wc.executeJavaScript(`window.__ctLastSkippedUuid = null; window.__ctConfig = Object.assign(window.__ctConfig || {}, { loopA: null, loopB: null });`).catch(() => {});

    // Record local watch history (after a short delay so YouTube updates channel/title DOM)
    if (this.settings?.recordHistory !== false && videoId !== this._lastRecordedVideoId) {
      this._lastRecordedVideoId = videoId;
      setTimeout(async () => {
        try {
          const meta = await this.getActivePageMeta();
          if (meta?.videoId === videoId && this.localStore) {
            const updated = this.localStore.addHistory(meta);
            this.onEvent?.('local:updated', updated);
          }
        } catch {
          // ignore
        }
      }, 2200);
    }

    // Fetch SponsorBlock segments & Return YouTube Dislike in parallel
    const [segments, dislikes] = await Promise.all([
      this.settings?.sponsorBlockEnabled !== false ? fetchSponsorSegments(videoId) : Promise.resolve([]),
      this.settings?.dislikesEnabled !== false ? fetchDislikes(videoId) : Promise.resolve(null)
    ]);

    if (this._lastEnhancedVideoId !== videoId || wc.isDestroyed()) return;

    await wc.executeJavaScript(`
      window.__ctSponsorSegments = ${JSON.stringify(segments)};
      window.__ctDislikeData = ${JSON.stringify(dislikes)};
      if (window.__ctTick) window.__ctTick();
    `).catch(() => {});

    this.onEvent?.('yt:community', { videoId, sponsorCount: segments.length, dislikes });
  }

  async getActivePageMeta() {
    const wc = this.view?.webContents;
    if (!wc || wc.isDestroyed()) return null;
    try {
      const meta = await wc.executeJavaScript(`
        (() => {
          const url = location.href;
          const titleEl = document.querySelector('ytd-watch-metadata #title h1, h1.ytd-watch-metadata, meta[property="og:title"]');
          const title = (titleEl?.innerText || titleEl?.content || document.title || '').replace(/\\s*-\\s*YouTube\\s*$/i, '').trim();
          const chLink = document.querySelector('ytd-video-owner-renderer a.yt-simple-endpoint[href*="/channel/"], ytd-video-owner-renderer a.yt-simple-endpoint[href*="/@"], #owner #channel-name a');
          const chName = (chLink?.innerText || document.querySelector('#owner #channel-name, ytd-channel-name #text')?.innerText || '').trim();
          const chHref = chLink?.href || '';
          let channelId = '';
          const m1 = chHref.match(/channel\\/(UC[\\w-]{20,})/);
          if (m1) channelId = m1[1];
          if (!channelId) {
            const metaId = document.querySelector('meta[itemprop="channelId"]')?.content;
            if (metaId) channelId = metaId;
          }
          if (!channelId) {
            const htmlId = document.documentElement.innerHTML.match(/"channelId":"(UC[\\w-]{20,})"/);
            if (htmlId) channelId = htmlId[1];
          }
          return { url, title, channel: chName, channelUrl: chHref, channelId };
        })();
      `);
      return { ...meta, videoId: extractVideoId(meta?.url || '') };
    } catch {
      return null;
    }
  }

  async setSpeed(rate) {
    const wc = this.view?.webContents;
    if (!wc || wc.isDestroyed()) return rate;
    const clamped = Math.max(0.25, Math.min(4, Number(rate) || 1));
    await wc.executeJavaScript(`if (window.__ctSetSpeed) window.__ctSetSpeed(${clamped});`).catch(() => {});
    return clamped;
  }

  async loopAction(kind) {
    const wc = this.view?.webContents;
    if (!wc || wc.isDestroyed()) return { loopA: null, loopB: null };
    return wc.executeJavaScript(`
      (() => {
        const video = document.querySelector('video');
        window.__ctConfig = window.__ctConfig || { loopA: null, loopB: null };
        if ('${kind}' === 'clear') {
          window.__ctConfig.loopA = null;
          window.__ctConfig.loopB = null;
          if (window.__ctShowToast) window.__ctShowToast('A-B Loop cleared');
        } else if (video) {
          if ('${kind}' === 'a') {
            window.__ctConfig.loopA = video.currentTime;
            if (window.__ctShowToast) window.__ctShowToast('Loop A set: ' + video.currentTime.toFixed(1) + 's');
          } else if ('${kind}' === 'b') {
            window.__ctConfig.loopB = video.currentTime;
            if (window.__ctShowToast) window.__ctShowToast('Loop B set: ' + video.currentTime.toFixed(1) + 's');
          }
        }
        return { loopA: window.__ctConfig.loopA, loopB: window.__ctConfig.loopB };
      })();
    `).catch(() => ({ loopA: null, loopB: null }));
  }

  async captureVideoFrameDataUrl() {
    const wc = this.view?.webContents;
    if (!wc || wc.isDestroyed()) return null;
    try {
      const dataUrl = await wc.executeJavaScript(`
        (() => {
          const v = document.querySelector('video');
          if (!v || !v.videoWidth || !v.videoHeight) return null;
          const c = document.createElement('canvas');
          c.width = v.videoWidth;
          c.height = v.videoHeight;
          c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
          return c.toDataURL('image/png');
        })();
      `);
      if (dataUrl) return dataUrl;
      const img = await wc.capturePage();
      return img.toDataURL();
    } catch {
      return null;
    }
  }

  updateSettings(settings) {
    this.settings = settings;
    if (this.view && !this.view.webContents.isDestroyed()) {
      this.view.webContents.setZoomFactor(Number(settings.zoomFactor) || 1);
      this.injectGuardsAndTheme();
      this._lastEnhancedVideoId = null;
      this.enhanceActiveVideo();
    }
  }

  setBounds(bounds) {
    if (!bounds) return;
    const next = {
      x: Math.max(0, Math.round(bounds.x || 0)),
      y: Math.max(0, Math.round(bounds.y || 0)),
      width: Math.max(0, Math.round(bounds.width || 0)),
      height: Math.max(0, Math.round(bounds.height || 0))
    };
    this.lastBounds = next;
    if (this.view && !this.view.webContents.isDestroyed()) {
      this.view.setBounds(next);
    }
  }

  setVisible(flag) {
    this.visible = Boolean(flag);
    if (!this.view && this.visible) {
      this.ensureCreated();
    }
    if (this.view && !this.view.webContents.isDestroyed()) {
      this.view.setVisible(this.visible && this.lastBounds.width > 0 && this.lastBounds.height > 0);
      if (this.visible && !this._hasLoadedOnce) {
        this.loadURL(YT_HOME);
      }
    }
    this._emitState();
  }

  loadURL(url) {
    this.ensureCreated();
    const target = /^https?:\/\//i.test(url) ? url : YT_HOME;
    this._hasLoadedOnce = true;
    this.currentUrl = target;
    this.view.webContents.loadURL(target).catch(() => {});
    this._emitState();
  }

  goBack() {
    const wc = this.view?.webContents;
    if (wc?.navigationHistory?.canGoBack?.()) wc.navigationHistory.goBack();
  }

  goForward() {
    const wc = this.view?.webContents;
    if (wc?.navigationHistory?.canGoForward?.()) wc.navigationHistory.goForward();
  }

  reload() {
    this.view?.webContents?.reload();
  }

  setZoom(factor) {
    const clamped = Math.max(0.5, Math.min(2, Number(factor) || 1));
    if (this.view && !this.view.webContents.isDestroyed()) {
      this.view.webContents.setZoomFactor(clamped);
    }
    this._emitState();
    return clamped;
  }

  async captureSnapshot() {
    const wc = this.view?.webContents;
    if (!wc || wc.isDestroyed() || !this.visible) return null;
    try {
      const img = await wc.capturePage();
      return img.toDataURL();
    } catch {
      return null;
    }
  }

  async clearCachePreserveLogin() {
    await this.session.clearCache().catch(() => {});
    await this.session.clearStorageData({ storages: ['serviceworkers', 'cachestorage'] }).catch(() => {});
    if (this.view && !this.view.webContents.isDestroyed()) {
      this.view.webContents.reload();
    }
    return true;
  }

  destroy() {
    if (this.view && this.mounted) {
      try {
        this.mainWindow.contentView.removeChildView(this.view);
      } catch {
        // Ignore teardown errors
      }
    }
    this.view = null;
  }
}

module.exports = {
  YouTubeViewController,
  YT_HOME
};
