const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { spawn } = require('child_process');
const { app, net, shell } = require('electron');

const INDEX_NAME = 'downloads-index.json';
const MEDIA_DIR_NAME = 'offline-media';

function getMediaDir() {
  const dir = path.join(app.getPath('userData'), MEDIA_DIR_NAME);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function getIndexPath() {
  return path.join(app.getPath('userData'), INDEX_NAME);
}

function sanitizeId(raw) {
  return String(raw || '').replace(/[^\w-]+/g, '').slice(0, 32) || `item-${Date.now()}`;
}

function loadIndex() {
  try {
    const p = getIndexPath();
    if (!fs.existsSync(p)) return [];
    const arr = JSON.parse(fs.readFileSync(p, 'utf8'));
    if (!Array.isArray(arr)) return [];
    return arr.filter((item) => item && item.filePath && fs.existsSync(item.filePath));
  } catch {
    return [];
  }
}

function saveIndex(items) {
  const p = getIndexPath();
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(items, null, 2), 'utf8');
}

function decorate(item) {
  const fileUrl = item.filePath && fs.existsSync(item.filePath) ? pathToFileURL(item.filePath).href : '';
  const thumbUrl = item.thumbPath && fs.existsSync(item.thumbPath) ? pathToFileURL(item.thumbPath).href : item.thumbnail || '';
  return { ...item, fileUrl, thumbUrl };
}

class DownloadsStore {
  constructor(getYtDlpPath, emitProgress) {
    this.getYtDlpPath = getYtDlpPath;
    this.emitProgress = emitProgress || (() => {});
    this.items = loadIndex();
    this.active = new Map(); // key -> { key, videoId, kind, title, artist, pct, speed, eta, proc }
  }

  getSnapshot() {
    this.items = this.items.filter((i) => i.filePath && fs.existsSync(i.filePath));
    const totalBytes = this.items.reduce((sum, i) => sum + (Number(i.sizeBytes) || 0), 0);
    return {
      items: this.items.map(decorate),
      active: Array.from(this.active.values()).map(({ proc, ...rest }) => rest),
      totalBytes,
      mediaDir: getMediaDir()
    };
  }

  findOffline(videoId, preferredKind = null) {
    if (!videoId) return null;
    if (preferredKind) {
      const exact = this.items.find((i) => i.videoId === videoId && i.kind === preferredKind && fs.existsSync(i.filePath));
      if (exact) return decorate(exact);
    }
    const any = this.items.find((i) => i.videoId === videoId && fs.existsSync(i.filePath));
    return any ? decorate(any) : null;
  }

  async _saveThumbnail(videoId, thumbUrl) {
    if (!thumbUrl || !/^https?:\/\//i.test(thumbUrl)) return '';
    try {
      const res = await net.fetch(thumbUrl);
      if (!res.ok) return '';
      const buf = Buffer.from(await res.arrayBuffer());
      const outPath = path.join(getMediaDir(), `${sanitizeId(videoId)}.jpg`);
      fs.writeFileSync(outPath, buf);
      return outPath;
    } catch {
      return '';
    }
  }

  startDownload(meta = {}) {
    const videoId = sanitizeId(meta.videoId || '');
    const kind = meta.kind === 'audio' ? 'audio' : 'video';
    const key = `${kind}:${videoId}`;
    const sourceUrl = meta.url || `https://www.youtube.com/watch?v=${videoId}`;

    // Already downloaded?
    const existing = this.items.find((i) => i.videoId === videoId && i.kind === kind && fs.existsSync(i.filePath));
    if (existing) {
      return Promise.resolve({ ok: true, alreadyExists: true, item: decorate(existing), snapshot: this.getSnapshot() });
    }
    if (this.active.has(key)) {
      return Promise.resolve({ ok: false, error: 'Already downloading' });
    }

    const mediaDir = getMediaDir();
    const ext = kind === 'audio' ? 'm4a' : 'mp4';
    const outputPath = path.join(mediaDir, `${videoId}-${kind}.${ext}`);
    const tmpTemplate = path.join(mediaDir, `${videoId}-${kind}.%(ext)s`);

    const job = {
      key,
      videoId,
      kind,
      title: String(meta.title || 'Untitled').trim().slice(0, 140),
      channel: String(meta.channel || meta.artist || '').trim().slice(0, 120),
      artist: String(meta.artist || meta.channel || '').trim().slice(0, 120),
      album: String(meta.album || '').trim().slice(0, 120),
      duration: String(meta.duration || '').trim(),
      thumbnail: String(meta.thumbnail || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`),
      pct: 0,
      speed: '',
      eta: '',
      status: 'starting',
      proc: null
    };
    this.active.set(key, job);
    this.emitProgress(this.getSnapshot());

    return new Promise((resolve) => {
      const args = kind === 'audio'
        ? ['--no-playlist', '--no-warnings', '--no-check-certificates', '--newline', '--progress', '-f', 'bestaudio[ext=m4a]/bestaudio', '-o', outputPath, sourceUrl]
        : ['--no-playlist', '--no-warnings', '--no-check-certificates', '--newline', '--progress', '-f', 'best[ext=mp4]/best', '-o', tmpTemplate, sourceUrl];

      let proc;
      try {
        proc = spawn(this.getYtDlpPath(), args, { windowsHide: true });
      } catch (err) {
        this.active.delete(key);
        this.emitProgress(this.getSnapshot());
        return resolve({ ok: false, error: err?.message || 'Failed to start yt-dlp' });
      }
      job.proc = proc;
      job.status = 'downloading';
      let stderrBuf = '';

      const parseLine = (line) => {
        const m = line.match(/\[download\]\s+([\d.]+)%(?:.*?at\s+([^\s]+))?(?:.*?ETA\s+([^\s]+))?/);
        if (m) {
          job.pct = Math.max(0, Math.min(100, parseFloat(m[1]) || 0));
          if (m[2]) job.speed = m[2];
          if (m[3]) job.eta = m[3];
          this.emitProgress(this.getSnapshot());
        }
      };

      proc.stdout.on('data', (chunk) => {
        String(chunk).split(/\r?\n/).forEach(parseLine);
      });
      proc.stderr.on('data', (chunk) => {
        stderrBuf = (stderrBuf + String(chunk)).slice(-600);
      });

      proc.on('close', async (code) => {
        const wasCanceled = job.status === 'canceled';
        this.active.delete(key);

        if (wasCanceled || code !== 0) {
          this.emitProgress(this.getSnapshot());
          return resolve({ ok: false, canceled: wasCanceled, error: wasCanceled ? 'Canceled' : (stderrBuf.trim() || `Download exited with code ${code}`) });
        }

        // Locate actual saved file (handles audio webm/m4a or video mp4/mkv/webm)
        let savedPath = fs.existsSync(outputPath) ? outputPath : '';
        if (!savedPath) {
          const prefix = `${videoId}-${kind}.`;
          const found = fs.readdirSync(mediaDir).find((f) => f.startsWith(prefix) && !f.endsWith('.part') && !f.endsWith('.ytdl'));
          if (found) savedPath = path.join(mediaDir, found);
        }
        if (!savedPath || !fs.existsSync(savedPath)) {
          this.emitProgress(this.getSnapshot());
          return resolve({ ok: false, error: 'Downloaded file was not found on disk.' });
        }

        const stat = fs.statSync(savedPath);
        const thumbPath = await this._saveThumbnail(videoId, job.thumbnail);
        const entry = {
          id: key,
          videoId,
          kind,
          title: job.title,
          channel: job.channel,
          artist: job.artist,
          album: job.album,
          duration: job.duration,
          thumbnail: job.thumbnail,
          thumbPath,
          filePath: savedPath,
          sizeBytes: stat.size,
          quality: kind === 'audio' ? 'Best Audio' : 'Offline Video',
          downloadedAt: new Date().toISOString()
        };

        this.items = [entry, ...this.items.filter((i) => i.id !== key)];
        saveIndex(this.items);
        const snap = this.getSnapshot();
        this.emitProgress(snap);
        resolve({ ok: true, item: decorate(entry), snapshot: snap });
      });
    });
  }

  cancel(key) {
    const job = this.active.get(key);
    if (!job) return this.getSnapshot();
    job.status = 'canceled';
    try { job.proc?.kill(); } catch {}
    this.active.delete(key);
    const snap = this.getSnapshot();
    this.emitProgress(snap);
    return snap;
  }

  remove(id) {
    const item = this.items.find((i) => i.id === id);
    if (item) {
      try { if (item.filePath && fs.existsSync(item.filePath)) fs.unlinkSync(item.filePath); } catch {}
      // Only remove shared thumbnail if no other entry for same videoId remains
      const stillUsed = this.items.some((i) => i.id !== id && i.videoId === item.videoId);
      if (!stillUsed && item.thumbPath) {
        try { if (fs.existsSync(item.thumbPath)) fs.unlinkSync(item.thumbPath); } catch {}
      }
      this.items = this.items.filter((i) => i.id !== id);
      saveIndex(this.items);
    }
    const snap = this.getSnapshot();
    this.emitProgress(snap);
    return snap;
  }

  openFolder() {
    shell.openPath(getMediaDir());
    return true;
  }

  exportCopy(id, destPath) {
    const item = this.items.find((i) => i.id === id);
    if (!item || !fs.existsSync(item.filePath) || !destPath) return false;
    fs.copyFileSync(item.filePath, destPath);
    return true;
  }
}

module.exports = { DownloadsStore };
