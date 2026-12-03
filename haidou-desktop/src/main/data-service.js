'use strict';

const EventEmitter = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const { buildAugmentIndex } = require('../shared/augment-matcher');

function readJsonSafe(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  } catch {
    return null;
  }
}

function writeJsonAtomic(filePath, payload) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(payload), 'utf-8');
  fs.renameSync(tmp, filePath);
}

async function fetchJson(url, timeoutMs = 12000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      cache: 'no-cache',
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

class DataService extends EventEmitter {
  constructor({ bundledDataDir, cacheDir, getServerUrl }) {
    super();
    this.bundledDataDir = bundledDataDir;
    this.cacheDir = cacheDir;
    this.getServerUrl = getServerUrl;
    this.catalog = null;
    this.stats = null;
    this.status = null;
    this.augmentIndex = [];
    this.source = 'bundled';
    this.lastError = null;
    this.timer = null;

    this._loadLocal();
  }

  _loadLocal() {
    const cachedStatus = readJsonSafe(path.join(this.cacheDir, 'status.json'));
    const bundledStatus = readJsonSafe(path.join(this.bundledDataDir, 'status.json'));

    const useCache =
      cachedStatus &&
      fs.existsSync(path.join(this.cacheDir, 'catalog.json')) &&
      fs.existsSync(path.join(this.cacheDir, 'stats.json')) &&
      (!bundledStatus || (cachedStatus.checkedAt || '') >= (bundledStatus.checkedAt || ''));

    const dir = useCache ? this.cacheDir : this.bundledDataDir;
    this.catalog = readJsonSafe(path.join(dir, 'catalog.json'));
    this.stats = readJsonSafe(path.join(dir, 'stats.json'));
    this.status = readJsonSafe(path.join(dir, 'status.json'));
    this.source = useCache ? 'cache' : 'bundled';
    this.augmentIndex = buildAugmentIndex(this.catalog);
  }

  getData() {
    return {
      catalog: this.catalog,
      stats: this.stats,
      status: this.status,
      augmentIndex: this.augmentIndex,
      source: this.source,
      lastError: this.lastError,
    };
  }

  async syncNow() {
    const base = String(this.getServerUrl() || '').replace(/\/+$/, '');
    if (!base) return { updated: false, source: this.source };

    try {
      const remoteStatus = await fetchJson(`${base}/data/status.json`, 8000);
      const needsRefresh =
        !this.status ||
        remoteStatus.build !== this.status.build ||
        remoteStatus.stats !== this.status.stats ||
        remoteStatus.patch !== this.status.patch ||
        !this.catalog ||
        !this.stats;

      if (needsRefresh) {
        const [remoteCatalog, remoteStats] = await Promise.all([
          fetchJson(`${base}/data/catalog.json`, 20000),
          fetchJson(`${base}/data/stats.json`, 25000),
        ]);
        if (remoteCatalog?.augments && remoteStats?.heroes) {
          writeJsonAtomic(path.join(this.cacheDir, 'catalog.json'), remoteCatalog);
          writeJsonAtomic(path.join(this.cacheDir, 'stats.json'), remoteStats);
          writeJsonAtomic(path.join(this.cacheDir, 'status.json'), remoteStatus);
          this.catalog = remoteCatalog;
          this.stats = remoteStats;
          this.status = remoteStatus;
          this.augmentIndex = buildAugmentIndex(this.catalog);
          this.source = 'remote';
          this.lastError = null;
          this.emit('updated', this.getData());
          return { updated: true, source: 'remote', patch: remoteStatus.patch };
        }
      } else {
        this.status = remoteStatus;
        this.source = 'remote';
        this.lastError = null;
      }
      return { updated: false, source: 'remote', patch: remoteStatus.patch };
    } catch (err) {
      this.lastError = err.message;
      return { updated: false, source: this.source, error: err.message };
    }
  }

  startAutoRefresh(intervalMs = 30 * 60 * 1000) {
    this.syncNow().catch(() => {});
    if (this.timer) clearInterval(this.timer);
    this.timer = setInterval(() => {
      this.syncNow().catch(() => {});
    }, intervalMs);
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}

module.exports = { DataService };
