'use strict';

const fs = require('node:fs');
const path = require('node:path');

// Default 16:9 normalized ROI boxes for the 3 ARAM Mayhem / Arena augment title bars.
// Users can fine-tune visually via the built-in ROI Calibrator for any resolution (1080p/2K/4K/21:9).
const DEFAULT_ROIS = [
  { x: 0.215, y: 0.37, w: 0.165, h: 0.085 },
  { x: 0.418, y: 0.37, w: 0.165, h: 0.085 },
  { x: 0.62, y: 0.37, w: 0.165, h: 0.085 },
];

const DEFAULT_CONFIG = {
  serverUrl: '',
  updateRepo: 'chengfeixue/haidou-aram',
  autoCheckUpdate: true,
  autoScan: true,
  scanIntervalMs: 850,
  overlayEnabled: true,
  hotkeys: {
    scan: 'F8',
    toggleOverlay: 'Alt+X',
    toggleMain: 'Alt+H',
  },
  displayId: null,
  rois: DEFAULT_ROIS,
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
    };
    this._save();
    return this.get();
  }

  resetRois() {
    return this.update({ rois: structuredClone(DEFAULT_ROIS) });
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

module.exports = { ConfigStore, DEFAULT_CONFIG, DEFAULT_ROIS };
