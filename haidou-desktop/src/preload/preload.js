'use strict';

const { contextBridge, ipcRenderer } = require('electron');

function subscribe(channel, callback) {
  if (typeof callback !== 'function') return () => {};
  const handler = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

contextBridge.exposeInMainWorld('haidouDesktop', {
  platform: process.platform,

  // Bootstrap & Config
  getBootstrap: () => ipcRenderer.invoke('haidou:bootstrap'),
  updateConfig: (patch) => ipcRenderer.invoke('haidou:update-config', patch),
  resetRois: () => ipcRenderer.invoke('haidou:reset-rois'),

  // Data Sync & App Updates
  syncDataNow: () => ipcRenderer.invoke('haidou:sync-data'),
  checkForUpdates: () => ipcRenderer.invoke('haidou:check-update'),
  downloadAndInstallUpdate: () => ipcRenderer.invoke('haidou:download-update'),
  openExternal: (url) => ipcRenderer.invoke('haidou:open-external', url),

  // OCR & Calibration
  scanNow: () => ipcRenderer.invoke('haidou:scan-now'),
  capturePreviewFrame: () => ipcRenderer.invoke('haidou:capture-preview'),
  pickTestImage: () => ipcRenderer.invoke('haidou:pick-test-image'),
  testOcrDataUrl: (dataUrl, rois) => ipcRenderer.invoke('haidou:test-ocr-dataurl', { dataUrl, rois }),

  // Match & Owned Augments State
  setManualHero: (heroId) => ipcRenderer.invoke('haidou:set-manual-hero', heroId),
  lockOwnedAugment: (aid) => ipcRenderer.invoke('haidou:lock-owned', aid),
  addOwnedAugment: (aid) => ipcRenderer.invoke('haidou:add-owned', aid),
  replaceOwnedAugment: (oldId, newId) => ipcRenderer.invoke('haidou:replace-owned', { oldId, newId }),
  removeOwnedAugment: (aid) => ipcRenderer.invoke('haidou:remove-owned', aid),
  resetOwnedAugments: () => ipcRenderer.invoke('haidou:reset-owned'),

  // Match History & Premade Team Analysis
  getCurrentMatchHistory: () => ipcRenderer.invoke('haidou:match-current'),
  searchMatchHistory: (query) => ipcRenderer.invoke('haidou:match-search', query),
  getMatchHistoryByPuuid: (puuid) => ipcRenderer.invoke('haidou:match-by-puuid', puuid),
  analyzeMatchPremades: (gameId, participants) =>
    ipcRenderer.invoke('haidou:match-premades', { gameId, participants }),
  getDemoMatchHistory: () => ipcRenderer.invoke('haidou:match-demo'),

  // Windows & Overlay Controls
  toggleOverlay: () => ipcRenderer.invoke('haidou:toggle-overlay'),
  hideOverlay: () => ipcRenderer.invoke('haidou:hide-overlay'),
  showMainWindow: () => ipcRenderer.invoke('haidou:show-main'),
  openCalibrator: () => ipcRenderer.invoke('haidou:open-calibrator'),
  openDemoGame: () => ipcRenderer.invoke('haidou:open-demo-game'),
  setOverlayPassThrough: (ignore) => ipcRenderer.send('haidou:overlay-passthrough', Boolean(ignore)),

  // Built-in Simulator (for testing without launching LOL)
  simulate: (action, payload) => ipcRenderer.invoke('haidou:simulate', { action, payload }),

  // Live Event Streams
  onGameState: (cb) => subscribe('haidou:game-state', cb),
  onChampSelect: (cb) => subscribe('haidou:champ-select', cb),
  onRecommendation: (cb) => subscribe('haidou:recommendation', cb),
  onAutoLocked: (cb) => subscribe('haidou:auto-locked', cb),
  onDataUpdated: (cb) => subscribe('haidou:data-updated', cb),
  onConfigUpdated: (cb) => subscribe('haidou:config-updated', cb),
  onOcrStatus: (cb) => subscribe('haidou:ocr-status', cb),
  onUpdateStatus: (cb) => subscribe('haidou:update-status', cb),
});
