'use strict';

const { spawn } = require('node:child_process');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const DEFAULT_MIRROR_URL = 'http://47.101.35.248';

function parseVersion(ver = '') {
  const cleaned = String(ver).trim().replace(/^v/i, '').split('-')[0];
  const parts = cleaned.split('.').map((n) => Number.parseInt(n, 10));
  if (!parts.length || parts.some((n) => !Number.isFinite(n))) return null;
  return [parts[0] || 0, parts[1] || 0, parts[2] || 0];
}

function compareVersions(latest, current) {
  const a = parseVersion(latest);
  const b = parseVersion(current);
  if (!a || !b) return 0;
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] > b[i] ? 1 : -1;
  }
  return 0;
}

function pickWindowsAsset(assets = []) {
  if (!Array.isArray(assets) || !assets.length) return null;
  const exes = assets.filter(
    (a) => a && typeof a.name === 'string' && /\.exe$/i.test(a.name) && a.browser_download_url,
  );
  if (!exes.length) return null;
  const setup = exes.find((a) => /setup/i.test(a.name));
  if (setup) return setup;
  const portable = exes.find((a) => /portable/i.test(a.name));
  if (portable) return portable;
  return exes[0];
}

function resolveMirrorUrl(baseUrl, relOrAbs) {
  const raw = String(relOrAbs || '').trim();
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw)) return raw;
  const base = String(baseUrl || DEFAULT_MIRROR_URL).replace(/\/+$/, '');
  return `${base}/${raw.replace(/^\/+/, '')}`;
}

function parseMirrorManifest(manifest, { baseUrl = DEFAULT_MIRROR_URL, platform = 'win32' } = {}) {
  if (!manifest || typeof manifest !== 'object') return null;
  const latestVersion = String(manifest.version || '').replace(/^v/i, '').trim();
  if (!parseVersion(latestVersion)) return null;

  let downloadUrl = '';
  let fileName = '';
  let size = 0;
  if (platform === 'win32') {
    if (manifest.setupUrl) {
      downloadUrl = resolveMirrorUrl(baseUrl, manifest.setupUrl);
      fileName = String(manifest.setupName || path.basename(manifest.setupUrl));
      size = Number(manifest.setupSize || 0);
    } else if (manifest.portableUrl) {
      downloadUrl = resolveMirrorUrl(baseUrl, manifest.portableUrl);
      fileName = String(manifest.portableName || path.basename(manifest.portableUrl));
      size = Number(manifest.portableSize || 0);
    }
  }

  return {
    latestVersion,
    releaseNotes: String(manifest.releaseNotes || '').trim(),
    publishedAt: String(manifest.publishedAt || ''),
    releaseUrl: resolveMirrorUrl(baseUrl, '#download'),
    githubReleaseUrl: String(manifest.releaseUrl || ''),
    downloadUrl,
    fileName,
    size,
  };
}

class AppUpdater {
  constructor({
    currentVersion,
    getRepo,
    getMirrorUrl,
    platform = process.platform,
    fetchImpl = globalThis.fetch,
  }) {
    this.currentVersion = String(currentVersion || '0.0.0');
    this.getRepo = getRepo || (() => 'chengfeixue/haidou-aram');
    this.getMirrorUrl = getMirrorUrl || (() => DEFAULT_MIRROR_URL);
    this.platform = platform;
    this.fetchImpl = fetchImpl;
    this.state = {
      status: 'idle', // idle | checking | available | up-to-date | downloading | ready | error
      source: '', // 'mirror' | 'github'
      sourceLabel: '',
      currentVersion: this.currentVersion,
      latestVersion: '',
      hasUpdate: false,
      releaseNotes: '',
      publishedAt: '',
      releaseUrl: '',
      downloadUrl: '',
      fallbackDownloadUrl: '',
      fileName: '',
      size: 0,
      percent: 0,
      receivedBytes: 0,
      totalBytes: 0,
      error: '',
      checkedAt: '',
    };
  }

  getState() {
    return { ...this.state };
  }

  _setState(patch) {
    this.state = { ...this.state, ...patch };
    return this.getState();
  }

  async _fetchJson(url, { timeoutMs = 8000, headers = {} } = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await this.fetchImpl(url, {
        cache: 'no-cache',
        headers: {
          'User-Agent': `Haidou-Desktop/${this.currentVersion}`,
          ...headers,
        },
        signal: controller.signal,
      });
      if (!res.ok) {
        const err = new Error(`HTTP ${res.status}`);
        err.status = res.status;
        throw err;
      }
      return await res.json();
    } finally {
      clearTimeout(timer);
    }
  }

  async checkForUpdates() {
    const repo = String(this.getRepo() || 'chengfeixue/haidou-aram').trim();
    const mirrorBase = String(this.getMirrorUrl() || DEFAULT_MIRROR_URL).trim().replace(/\/+$/, '');
    const mirrorPageFallback = mirrorBase ? `${mirrorBase}/#download` : `https://github.com/${repo}/releases`;
    const githubReleaseFallback = `https://github.com/${repo}/releases`;
    this._setState({ status: 'checking', error: '' });

    let mirrorErr = null;
    // 1. Prioritize domestic official mirror (fast & reliable in mainland China without VPN)
    if (mirrorBase) {
      try {
        const manifest = await this._fetchJson(`${mirrorBase}/downloads/latest.json`, {
          timeoutMs: 8000,
        });
        const parsed = parseMirrorManifest(manifest, {
          baseUrl: mirrorBase,
          platform: this.platform,
        });
        if (parsed) {
          const hasUpdate = compareVersions(parsed.latestVersion, this.currentVersion) > 0;
          const githubAssetUrl =
            parsed.fileName && repo
              ? `https://github.com/${repo}/releases/download/v${parsed.latestVersion}/${parsed.fileName}`
              : '';
          return this._setState({
            status: hasUpdate ? 'available' : 'up-to-date',
            source: 'mirror',
            sourceLabel: '国内高速直连',
            hasUpdate,
            latestVersion: parsed.latestVersion,
            releaseNotes: parsed.releaseNotes,
            publishedAt: parsed.publishedAt,
            releaseUrl: parsed.releaseUrl || mirrorPageFallback,
            downloadUrl: parsed.downloadUrl,
            fallbackDownloadUrl: githubAssetUrl,
            fileName: parsed.fileName,
            size: parsed.size,
            checkedAt: new Date().toISOString(),
            error: '',
          });
        }
      } catch (err) {
        mirrorErr = err;
      }
    }

    // 2. Fallback to GitHub Releases API if domestic mirror is temporarily unreachable
    try {
      const rel = await this._fetchJson(`https://api.github.com/repos/${repo}/releases/latest`, {
        timeoutMs: 12000,
        headers: { Accept: 'application/vnd.github+json' },
      });
      const latestVersion =
        String(rel.tag_name || rel.name || '').replace(/^v/i, '') || this.currentVersion;
      const hasUpdate = compareVersions(latestVersion, this.currentVersion) > 0;
      const winAsset = this.platform === 'win32' ? pickWindowsAsset(rel.assets) : null;

      return this._setState({
        status: hasUpdate ? 'available' : 'up-to-date',
        source: 'github',
        sourceLabel: 'GitHub 备用线路',
        hasUpdate,
        latestVersion,
        releaseNotes: String(rel.body || '').trim(),
        publishedAt: String(rel.published_at || ''),
        releaseUrl: String(rel.html_url || githubReleaseFallback),
        downloadUrl: winAsset?.browser_download_url || '',
        fallbackDownloadUrl: '',
        fileName: winAsset?.name || '',
        size: Number(winAsset?.size || 0),
        checkedAt: new Date().toISOString(),
        error: '',
      });
    } catch (err) {
      if (err?.status === 404) {
        return this._setState({
          status: 'up-to-date',
          source: 'github',
          sourceLabel: 'GitHub 备用线路',
          hasUpdate: false,
          latestVersion: this.currentVersion,
          releaseUrl: mirrorPageFallback,
          checkedAt: new Date().toISOString(),
          error: '',
        });
      }
      const msg =
        mirrorErr?.name === 'AbortError' || err?.name === 'AbortError'
          ? '检测更新超时，请稍后重试或前往官网下载'
          : `国内镜像与备用线路均不可达（${mirrorErr?.message || err?.message || '网络异常'}）`;
      return this._setState({
        status: 'error',
        error: msg,
        releaseUrl: mirrorPageFallback,
        checkedAt: new Date().toISOString(),
      });
    }
  }

  async _streamDownloadToFile(url, tmpPath, { expectedSize = 0, emitProgress }) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5 * 60 * 1000);
    let writeStream = null;
    try {
      const res = await this.fetchImpl(url, {
        headers: { 'User-Agent': `Haidou-Desktop/${this.currentVersion}` },
        redirect: 'follow',
        signal: controller.signal,
      });
      if (!res.ok || !res.body) {
        throw new Error(`下载安装包失败（HTTP ${res.status}）`);
      }

      const headerLen = Number(res.headers.get('content-length') || 0);
      const totalBytes = headerLen || expectedSize || 0;
      let receivedBytes = 0;
      let lastEmitAt = 0;

      writeStream = fs.createWriteStream(tmpPath);
      const reader = res.body.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const buf = Buffer.from(value);
        receivedBytes += buf.length;
        if (!writeStream.write(buf)) {
          await new Promise((resolve) => writeStream.once('drain', resolve));
        }
        const now = Date.now();
        if (now - lastEmitAt >= 120) {
          lastEmitAt = now;
          const percent =
            totalBytes > 0 ? Math.min(99, Math.round((receivedBytes / totalBytes) * 100)) : 0;
          emitProgress({ status: 'downloading', percent, receivedBytes, totalBytes });
        }
      }

      await new Promise((resolve, reject) => {
        writeStream.end((err) => (err ? reject(err) : resolve()));
      });
      writeStream = null;

      const stat = await fsp.stat(tmpPath);
      if (!stat.size || (totalBytes > 0 && stat.size < totalBytes * 0.98)) {
        throw new Error('下载的安装包不完整，请重试');
      }
      return stat.size;
    } catch (err) {
      if (writeStream) {
        try {
          writeStream.destroy();
        } catch {}
      }
      await fsp.unlink(tmpPath).catch(() => {});
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  async downloadAndInstall({ onProgress } = {}) {
    if (!this.state.downloadUrl) {
      await this.checkForUpdates();
    }
    const { downloadUrl, fallbackDownloadUrl, fileName, size, latestVersion } = this.state;
    const urls = [downloadUrl, fallbackDownloadUrl].filter(Boolean);
    if (!urls.length) {
      throw new Error('当前版本未找到 Windows 安装包，请前往官网下载页手动下载');
    }

    const safeName = (fileName || `Haidou-${latestVersion || 'latest'}-Setup.exe`).replace(
      /[^a-zA-Z0-9._-]/g,
      '_',
    );
    const destPath = path.join(os.tmpdir(), safeName);
    const tmpPath = `${destPath}.${process.pid}.part`;

    const emitProgress = (patch) => {
      const next = this._setState(patch);
      if (typeof onProgress === 'function') onProgress(next);
    };

    let lastErr = null;
    for (let i = 0; i < urls.length; i++) {
      const url = urls[i];
      const isFallback = i > 0;
      emitProgress({
        status: 'downloading',
        source: isFallback ? 'github' : this.state.source || 'mirror',
        sourceLabel: isFallback ? 'GitHub 备用线路' : this.state.sourceLabel || '国内高速直连',
        percent: 0,
        receivedBytes: 0,
        totalBytes: size || 0,
        error: '',
      });

      try {
        const finalSize = await this._streamDownloadToFile(url, tmpPath, {
          expectedSize: size,
          emitProgress,
        });
        await fsp.rename(tmpPath, destPath);
        emitProgress({
          status: 'ready',
          percent: 100,
          receivedBytes: finalSize,
          totalBytes: finalSize,
        });

        const child = spawn(destPath, [], {
          detached: true,
          stdio: 'ignore',
        });
        child.unref();
        return { ok: true, installerPath: destPath };
      } catch (err) {
        lastErr = err;
      }
    }

    const msg =
      lastErr?.name === 'AbortError'
        ? '下载超时，请重试或前往官网高速下载页'
        : lastErr?.message || '下载更新失败';
    emitProgress({ status: 'error', error: msg });
    throw new Error(msg);
  }
}

module.exports = {
  AppUpdater,
  DEFAULT_MIRROR_URL,
  compareVersions,
  parseVersion,
  pickWindowsAsset,
  resolveMirrorUrl,
  parseMirrorManifest,
};
