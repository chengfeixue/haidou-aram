'use strict';

const EventEmitter = require('node:events');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { buildAugmentIndex } = require('../shared/augment-matcher');

const DEFAULT_PUBLIC_MIRRORS = [
  'http://47.101.35.248',
  'https://cdn.jsdelivr.net/gh/chengfeixue/haidou-aram@main/haidou/dist',
  'https://raw.githubusercontent.com/chengfeixue/haidou-aram/main/haidou/dist',
];

async function readJsonWithBuffer(filePath) {
  try {
    const buf = await fsp.readFile(filePath);
    return { buf, json: JSON.parse(buf.toString('utf-8')) };
  } catch {
    return null;
  }
}

async function writeBufferAtomic(filePath, buf) {
  await fsp.mkdir(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  await fsp.writeFile(tmp, buf);
  await fsp.rename(tmp, filePath);
}

async function fetchBuffer(url, timeoutMs = 12000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      cache: 'no-cache',
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const arr = await res.arrayBuffer();
    return Buffer.from(arr);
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
    this.rawBuffers = { catalog: null, stats: null, status: null };
    this.augmentIndex = [];
    this.source = 'bundled';
    this.lastError = null;
    this.timer = null;
    this.initDelayTimer = null;
  }

  /**
   * Non-blocking async load of cached or bundled JSON snapshots + raw HTTP buffers.
   */
  async init() {
    const [cachedStatus, bundledStatus] = await Promise.all([
      readJsonWithBuffer(path.join(this.cacheDir, 'status.json')),
      readJsonWithBuffer(path.join(this.bundledDataDir, 'status.json')),
    ]);

    const useCache =
      cachedStatus &&
      fs.existsSync(path.join(this.cacheDir, 'catalog.json')) &&
      fs.existsSync(path.join(this.cacheDir, 'stats.json')) &&
      (!bundledStatus ||
        (cachedStatus.json.checkedAt || '') >= (bundledStatus.json.checkedAt || ''));

    const dir = useCache ? this.cacheDir : this.bundledDataDir;
    const [catRes, statsRes, statusRes] = await Promise.all([
      readJsonWithBuffer(path.join(dir, 'catalog.json')),
      readJsonWithBuffer(path.join(dir, 'stats.json')),
      Promise.resolve(useCache ? cachedStatus : bundledStatus),
    ]);

    this.catalog = catRes?.json || null;
    this.stats = statsRes?.json || null;
    this.status = statusRes?.json || null;
    this.rawBuffers = {
      catalog: catRes?.buf || null,
      stats: statsRes?.buf || null,
      status: statusRes?.buf || null,
    };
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

  getRawBuffer(key) {
    return this.rawBuffers[key] || null;
  }

  async syncNow() {
    const customBase = String(this.getServerUrl() || '').replace(/\/+$/, '');
    const candidates = customBase ? [customBase, ...DEFAULT_PUBLIC_MIRRORS] : DEFAULT_PUBLIC_MIRRORS;
    let lastErr = null;

    for (const base of candidates) {
      try {
        const statusBuf = await fetchBuffer(`${base}/data/status.json`, 10000);
        const remoteStatus = JSON.parse(statusBuf.toString('utf-8'));
        const needsRefresh =
          !this.status ||
          remoteStatus.build !== this.status.build ||
          remoteStatus.stats !== this.status.stats ||
          remoteStatus.patch !== this.status.patch ||
          !this.catalog ||
          !this.stats;

        if (needsRefresh) {
          const [catBuf, statsBuf] = await Promise.all([
            fetchBuffer(`${base}/data/catalog.json`, 45000),
            fetchBuffer(`${base}/data/stats.json`, 90000),
          ]);
          const remoteCatalog = JSON.parse(catBuf.toString('utf-8'));
          const remoteStats = JSON.parse(statsBuf.toString('utf-8'));
          if (remoteCatalog?.augments && remoteStats?.heroes) {
            await Promise.all([
              writeBufferAtomic(path.join(this.cacheDir, 'catalog.json'), catBuf),
              writeBufferAtomic(path.join(this.cacheDir, 'stats.json'), statsBuf),
              writeBufferAtomic(path.join(this.cacheDir, 'status.json'), statusBuf),
            ]);
            this.catalog = remoteCatalog;
            this.stats = remoteStats;
            this.status = remoteStatus;
            this.rawBuffers = { catalog: catBuf, stats: statsBuf, status: statusBuf };
            this.augmentIndex = buildAugmentIndex(this.catalog);
            this.source = 'remote';
            this.lastError = null;
            this.emit('updated', this.getData());
            return { updated: true, source: 'remote', patch: remoteStatus.patch };
          }
        } else {
          this.status = remoteStatus;
          this.rawBuffers.status = statusBuf;
          this.source = 'remote';
          this.lastError = null;
        }
        return { updated: false, source: 'remote', patch: remoteStatus.patch };
      } catch (err) {
        lastErr = err;
      }
    }

    this.lastError = lastErr?.message || '同步失败';
    return { updated: false, source: this.source, error: this.lastError };
  }

  startAutoRefresh(intervalMs = 30 * 60 * 1000) {
    // Delay initial background sync slightly so UI renders immediately without contention
    if (this.initDelayTimer) clearTimeout(this.initDelayTimer);
    this.initDelayTimer = setTimeout(() => {
      this.syncNow().catch(() => {});
    }, 3500);
    if (this.timer) clearInterval(this.timer);
    this.timer = setInterval(() => {
      this.syncNow().catch(() => {});
    }, intervalMs);
  }

  stop() {
    if (this.initDelayTimer) clearTimeout(this.initDelayTimer);
    if (this.timer) clearInterval(this.timer);
    this.initDelayTimer = null;
    this.timer = null;
  }
}

module.exports = { DataService };
