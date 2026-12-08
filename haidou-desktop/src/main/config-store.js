'use strict';

const fs = require('node:fs');
const path = require('node:path');

// Default 16:9 normalized ROI boxes for 3-card and 4-card (portal/region) augment title bars.
// Users can fine-tune visually via the built-in ROI Calibrator for any resolution (1080p/2K/4K/21:9).
const DEFAULT_ROIS = [
  { x: 0.215, y: 0.37, w: 0.165, h: 0.085 },
  { x: 0.418, y: 0.37, w: 0.165, h: 0.085 },
  { x: 0.62, y: 0.37, w: 0.165, h: 0.085 },
];

const DEFAULT_ROIS_4 = [
  { x: 0.138, y: 0.375, w: 0.15, h: 0.085 },
  { x: 0.329, y: 0.375, w: 0.15, h: 0.085 },
  { x: 0.52, y: 0.375, w: 0.15, h: 0.085 },
  { x: 0.711, y: 0.375, w: 0.15, h: 0.085 },
];

const DEFAULT_CONFIG = {
  serverUrl: '',
  updateMirrorUrl: 'http://47.101.35.248',
  updateRepo: 'chengfeixue/haidou-aram',
  autoCheckUpdate: true,
  autoScan: true,
  autoTrackAugment: true,
  scanIntervalMs: 1100,
  overlayEnabled: true,
  overlayOfferOffsetY: 38,
  overlayChampSelectTopPct: 11,
  hotkeys: {
    scan: 'F8',
    toggleOverlay: 'Alt+X',
    toggleMain: 'Alt+H',
  },
  displayId: null,
  rois: DEFAULT_ROIS,
  rois4: DEFAULT_ROIS_4,
};

class ConfigStore {
  constructor(userDataDir) {
    this.filePath = path.join(userDataDir, 'config.json');
    this.config = this._load();
  }

  _load() {
    try {
      if (!fs.existsSync(this.filePath)) return structuredClone(DEFAULT_CONFIG);
      const raw = JSON.parse(fs.readFileSync(this.filePath, 'utf-8'));
      return {
        ...structuredClone(DEFAULT_CONFIG),
        ...raw,
        hotkeys: { ...DEFAULT_CONFIG.hotkeys, ...(raw.hotkeys || {}) },
        rois:
          Array.isArray(raw.rois) && raw.rois.length === 3
            ? raw.rois
            : structuredClone(DEFAULT_ROIS),
        rois4:
          Array.isArray(raw.rois4) && raw.rois4.length === 4
            ? raw.rois4
            : structuredClone(DEFAULT_ROIS_4),
      };
    } catch {
      return structuredClone(DEFAULT_CONFIG);
    }
  }

  get() {
    return structuredClone(this.config);
  }

  update(patch) {
    this.config = {
      ...this.config,
      ...patch,
      hotkeys: patch.hotkeys
        ? { ...this.config.hotkeys, ...patch.hotkeys }
        : this.config.hotkeys,
      rois:
        Array.isArray(patch.rois) && patch.rois.length === 3
          ? patch.rois
          : this.config.rois,
      rois4:
        Array.isArray(patch.rois4) && patch.rois4.length === 4
          ? patch.rois4
          : this.config.rois4,
    };
    this._save();
    return this.get();
  }

  resetRois() {
    return this.update({
      rois: structuredClone(DEFAULT_ROIS),
      rois4: structuredClone(DEFAULT_ROIS_4),
    });
  }

  _save() {
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      fs.writeFileSync(this.filePath, JSON.stringify(this.config, null, 2), 'utf-8');
    } catch (err) {
      console.error('[config-store] Failed to save config:', err.message);
    }
  }
}

module.exports = { ConfigStore, DEFAULT_CONFIG, DEFAULT_ROIS, DEFAULT_ROIS_4 };
