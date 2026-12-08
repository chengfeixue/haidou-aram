'use strict';

const {
  app,
  BrowserWindow,
  Menu,
  Tray,
  desktopCapturer,
  dialog,
  globalShortcut,
  ipcMain,
  nativeImage,
  screen,
  shell,
} = require('electron');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const { ConfigStore, DEFAULT_ROIS_4 } = require('./config-store');
const { DataService } = require('./data-service');
const { GameWatcher } = require('./game-watcher');
const { MatchHistoryService } = require('./match-history-service');
const { OcrEngine } = require('./ocr-engine');
const { AppUpdater } = require('./updater');
const {
  buildDynamicLoadouts,
  evaluateAugmentOffers,
  getAugmentCard,
} = require('../shared/recommender');

// Enforce single instance so rapid double-clicks on Windows never launch duplicate apps
const gotSingleLock = app.requestSingleInstanceLock();
if (!gotSingleLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

let configStore;
let dataService;
let gameWatcher;
let matchHistoryService;
let ocrEngine;
let appUpdater;
let webServer;
let webPort = 0;

let mainWindow = null;
let overlayWindow = null;
let calibratorWindow = null;
let demoGameWindow = null;
let tray = null;

let manualHeroId = '';
let ownedAugments = [];
let roundHistory = {};
let lastOffers = [];
let lastOfferRois = null;
let lastSlotCount = 3;
let lastRecommendation = null;
let lastDynamicLoadouts = null;
let lastOfferSignature = '';
let overlayMode = 'offers'; // 'offers' | 'dock'
let consecutiveEmptyScans = 0;
let lastOcrBroadcastKey = '';
let autoScanTimer = null;
let cursorTrackTimer = null;
let cursorHoverState = { currentSlot: -1, enteredAt: 0, stableSlot: -1, stableAt: 0, offersShownAt: 0 };
let isQuitting = false;

const preloadPath = path.join(__dirname, '../preload/preload.js');
const rendererRoot = path.resolve(__dirname, '../renderer');
const webRoot = path.resolve(__dirname, '../../web');
const assetsRoot = path.resolve(__dirname, '../../assets');

function broadcast(channel, payload) {
  for (const win of [mainWindow, overlayWindow, calibratorWindow]) {
    if (win && !win.isDestroyed()) {
      win.webContents.send(channel, payload);
    }
  }
}

function getEffectiveHeroId() {
  const gs = gameWatcher?.getState();
  return gs?.heroId || manualHeroId || '';
}

function buildChampSelectSummary(gs = gameWatcher?.getState()) {
  if (!gs || gs.phase !== 'ChampSelect') {
    return { phase: gs?.phase || 'None', cards: [], bench: [], items: [] };
  }
  const data = dataService?.getData();
  const heroes = data?.stats?.heroes || {};
  const heroAugments = data?.stats?.hero_augments || {};
  const catalogAugments = data?.catalog?.augments || {};
  const allRanked = Object.entries(heroes)
    .map(([id, row]) => ({ id: String(id), ...row }))
    .sort((a, b) => (b.win_rate ?? 0) - (a.win_rate ?? 0));
  const total = allRanked.length || 1;
  const rankMap = new Map(
    allRanked.map((h, i) => {
      const rank = i + 1;
      const tier =
        rank <= Math.ceil(total * 0.1)
          ? 'S'
          : rank <= Math.ceil(total * 0.3)
            ? 'A'
            : rank <= Math.ceil(total * 0.65)
              ? 'B'
              : 'C';
      return [h.id, { ...h, winRank: rank, tier }];
    }),
  );

  const enrich = (id, source) => {
    const h = rankMap.get(String(id));
    if (!h) return null;
    const topAugs = Object.entries(heroAugments[h.id] || {})
      .filter(([, r]) => !r.low_sample && Number.isFinite(r.win_rate))
      .map(([aid, r]) => {
        const rec = catalogAugments[String(aid)];
        const mode = rec?.modes?.KIWI ?? rec?.modes?.KIWI_JADE;
        return {
          id: String(aid),
          name: mode?.name || data?.stats?.augments?.[String(aid)]?.name || String(aid),
          winRate: r.win_rate,
        };
      })
      .sort((a, b) => b.winRate - a.winRate)
      .slice(0, 2);

    return {
      id: h.id,
      name: h.name,
      title: h.title || '',
      icon: h.icon || '',
      winRate: h.win_rate,
      appearance: h.appearance,
      tier: h.tier,
      winRank: h.winRank,
      source, // 'card' | 'current' | 'bench'
      topAugs,
    };
  };

  const curId = String(gs.heroId || '');
  const tierOrder = { S: 0, A: 1, B: 2, C: 3 };
  const sortWithCurrentFirst = (list) =>
    list.sort((a, b) => {
      const aCur = a.id === curId ? 0 : 1;
      const bCur = b.id === curId ? 0 : 1;
      if (aCur !== bCur) return aCur - bCur;
      const ta = tierOrder[a.tier] ?? 9;
      const tb = tierOrder[b.tier] ?? 9;
      if (ta !== tb) return ta - tb;
      return (b.winRate ?? 0) - (a.winRate ?? 0);
    });

  const cardSet = new Set((gs.cardHeroIds || []).map(String).filter(Boolean));
  const cards = sortWithCurrentFirst(
    [...cardSet].map((id) => enrich(id, id === curId ? 'current' : 'card')).filter(Boolean),
  );

  const seen = new Set(cardSet);
  const benchList = [];
  if (curId && !seen.has(curId)) {
    seen.add(curId);
    const cur = enrich(curId, 'current');
    if (cur) benchList.push(cur);
  }
  for (const bid of gs.benchHeroIds || []) {
    const sid = String(bid);
    if (!sid || seen.has(sid)) continue;
    seen.add(sid);
    const b = enrich(sid, 'bench');
    if (b) benchList.push(b);
  }
  sortWithCurrentFirst(benchList);

  const items = sortWithCurrentFirst([...cards, ...benchList]);
  return {
    phase: 'ChampSelect',
    currentHeroId: curId,
    cards,
    bench: benchList,
    items,
  };
}

function resolveSlotFromCursor(point, bounds, rois) {
  if (!point || !bounds || !bounds.width || !bounds.height || !Array.isArray(rois) || !rois.length) {
    return -1;
  }
  const nx = (point.x - bounds.x) / bounds.width;
  const ny = (point.y - bounds.y) / bounds.height;
  if (nx < 0 || nx > 1 || ny < 0 || ny > 1) return -1;

  const minY = Math.max(0.06, Math.min(...rois.map((r) => r.y)) - 0.14);
  const maxY = Math.min(0.95, Math.max(...rois.map((r) => r.y + r.h)) + 0.44);
  if (ny < minY || ny > maxY) return -1;

  let bestSlot = -1;
  let bestDist = Infinity;
  for (let i = 0; i < rois.length; i++) {
    const r = rois[i];
    const cx = r.x + r.w / 2;
    const halfW = Math.max(r.w * 0.62, rois.length >= 4 ? 0.08 : 0.095);
    const dist = Math.abs(nx - cx);
    if (dist <= halfW && dist < bestDist) {
      bestDist = dist;
      bestSlot = i;
    }
  }
  return bestSlot;
}

function stopCursorTracking() {
  if (cursorTrackTimer) {
    clearInterval(cursorTrackTimer);
    cursorTrackTimer = null;
  }
}

function resetCursorHover(withOffersShownAt = false) {
  cursorHoverState = {
    currentSlot: -1,
    enteredAt: 0,
    stableSlot: -1,
    stableAt: 0,
    offersShownAt: withOffersShownAt ? Date.now() : 0,
  };
}

function startCursorTracking() {
  if (cursorTrackTimer) return;
  cursorTrackTimer = setInterval(() => {
    if (!lastOffers.some((o) => o && o.id)) {
      stopCursorTracking();
      return;
    }
    try {
      const point = screen.getCursorScreenPoint();
      const display = getTargetDisplay();
      const cfg = configStore.get();
      const rois =
        Array.isArray(lastOfferRois) && lastOfferRois.length
          ? lastOfferRois
          : lastSlotCount >= 4
            ? cfg.rois4 || DEFAULT_ROIS_4
            : cfg.rois;
      const slot = resolveSlotFromCursor(point, display.bounds, rois);
      const now = Date.now();
      if (slot >= 0 && lastOffers[slot]?.id) {
        if (slot !== cursorHoverState.currentSlot) {
          cursorHoverState.currentSlot = slot;
          cursorHoverState.enteredAt = now;
        } else if (now - cursorHoverState.enteredAt >= 320) {
          // Only commit as stable hover after >= 320ms dwell so quick pass-through never overrides selection
          cursorHoverState.stableSlot = slot;
          cursorHoverState.stableAt = now;
        }
      } else {
        cursorHoverState.currentSlot = -1;
        cursorHoverState.enteredAt = 0;
      }
    } catch {
      // Non-fatal
    }
  }, 100);
}

function lockAugmentInternal(aid, { offerIds = [], autoLocked = false } = {}) {
  const sid = String(aid || '');
  if (!sid) return false;
  if (!ownedAugments.includes(sid) && ownedAugments.length < 4) {
    ownedAugments.push(sid);
    if (offerIds.length) {
      roundHistory[sid] = {
        offerIds: [...new Set(offerIds.map(String).filter(Boolean))],
        autoLocked,
        timestamp: Date.now(),
      };
    }
    return true;
  }
  return false;
}

function resetMatchSessionState({ clearManualHero = false } = {}) {
  ownedAugments = [];
  roundHistory = {};
  lastOffers = [];
  lastOfferRois = null;
  lastSlotCount = 3;
  lastOfferSignature = '';
  lastRecommendation = null;
  resetCursorHover(false);
  consecutiveEmptyScans = 0;
  lastOcrBroadcastKey = '';
  stopCursorTracking();
  if (clearManualHero) {
    manualHeroId = '';
  }
  broadcast('haidou:ocr-status', null);
}

function recomputeAndBroadcast(elapsedMs = 0) {
  const data = dataService.getData();
  const gs = gameWatcher?.getState();
  const heroId = getEffectiveHeroId();
  const boughtItems = gs?.items || [];

  if (!lastOffers.some((o) => o && o.id)) {
    lastRecommendation = null;
    lastDynamicLoadouts = heroId
      ? buildDynamicLoadouts({
          heroId,
          ownedIds: ownedAugments,
          boughtItems,
          catalog: data.catalog,
          stats: data.stats,
        })
      : null;
  } else {
    const evaluated = evaluateAugmentOffers({
      heroId,
      offers: lastOffers,
      ownedIds: ownedAugments,
      boughtItems,
      catalog: data.catalog,
      stats: data.stats,
    });
    lastRecommendation = {
      ...evaluated,
      slotCount: lastSlotCount || lastOffers.length || 3,
      rois: lastOfferRois,
      elapsedMs,
      timestamp: Date.now(),
    };
    lastDynamicLoadouts = evaluated.dynamicLoadouts;
  }
  broadcast('haidou:recommendation', {
    recommendation: lastRecommendation,
    dynamicLoadouts: lastDynamicLoadouts,
    ownedAugments: [...ownedAugments],
    roundHistory: { ...roundHistory },
    overlayMode,
    heroId,
  });
  return lastRecommendation;
}

/**
 * Tiny localhost static server so the reused H5 frontend can fetch `data/*.json`
 * directly from live DataService memory (online-synced or cached) with zero CORS issues.
 */
function startLocalWebServer() {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const urlPath = (req.url || '/').split('?')[0];
      if (urlPath.startsWith('/data/') && urlPath.endsWith('.json')) {
        const key = path.basename(urlPath, '.json');
        const buf = dataService.getRawBuffer(key);
        if (!buf) {
          res.writeHead(404);
          return res.end('Not found');
        }
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-cache',
          'Content-Length': buf.length,
        });
        return res.end(buf);
      }

      const rel = urlPath === '/' ? 'desktop.html' : urlPath.replace(/^\/+/, '');
      const rendererCandidate = path.resolve(rendererRoot, rel);
      const webCandidate = path.resolve(webRoot, rel);
      const fullPath =
        rendererCandidate.startsWith(rendererRoot) && fs.existsSync(rendererCandidate)
          ? rendererCandidate
          : webCandidate.startsWith(webRoot) && fs.existsSync(webCandidate)
            ? webCandidate
            : null;
      if (!fullPath) {
        res.writeHead(404);
        return res.end('Not found');
      }
      const ext = path.extname(fullPath);
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Cache-Control': 'no-cache',
      });
      fs.createReadStream(fullPath).pipe(res);
    });

    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      webPort = server.address().port;
      webServer = server;
      resolve(webPort);
    });
  });
}

function getTargetDisplay() {
  const cfg = configStore.get();
  const displays = screen.getAllDisplays();
  return displays.find((d) => String(d.id) === String(cfg.displayId)) || screen.getPrimaryDisplay();
}

function getWindowsTitleBarOptions(bgColor = '#090f1d') {
  if (process.platform !== 'win32') return {};
  return {
    autoHideMenuBar: true,
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: bgColor,
      symbolColor: '#c7d6ea',
      height: 36,
    },
  };
}

function createMainWindow() {
  const appIconPath = path.join(assetsRoot, 'icon.png');
  mainWindow = new BrowserWindow({
    width: 1240,
    height: 820,
    minWidth: 960,
    minHeight: 640,
    show: false,
    backgroundColor: '#141821',
    title: '海斗图谱 Desktop · 海克斯大乱斗实时助手',
    icon: fs.existsSync(appIconPath) ? appIconPath : undefined,
    ...getWindowsTitleBarOptions('#181d28'),
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (process.platform !== 'darwin') {
    mainWindow.setMenuBarVisibility(false);
  }

  mainWindow.once('ready-to-show', () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.show();
  });

  mainWindow.loadURL(`http://127.0.0.1:${webPort}/desktop.html`);

  mainWindow.on('close', (event) => {
    if (!isQuitting && tray) {
      event.preventDefault();
      mainWindow.hide();
    }
  });
}

function createOverlayWindow() {
  const display = getTargetDisplay();
  const { x, y, width, height } = display.bounds;

  overlayWindow = new BrowserWindow({
    x,
    y,
    width,
    height,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    focusable: false,
    show: false,
    alwaysOnTop: true,
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  overlayWindow.setAlwaysOnTop(true, 'screen-saver');
  overlayWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  // CRITICAL for Windows: NEVER pass { forward: true } on win32!
  // { forward: true } installs a global WH_MOUSE_LL hook that freezes the OS mouse cursor on lag.
  // Pure setIgnoreMouseEvents(true) uses zero-overhead WS_EX_TRANSPARENT click-through!
  if (process.platform === 'win32') {
    overlayWindow.setIgnoreMouseEvents(true);
  } else {
    overlayWindow.setIgnoreMouseEvents(true, { forward: true });
  }
  overlayWindow.loadFile(path.join(__dirname, '../renderer/overlay.html'));
  overlayWindow.on('closed', () => {
    overlayWindow = null;
  });
}

function showOverlay(mode = null) {
  const modeChanged = Boolean(mode && mode !== overlayMode);
  if (mode) overlayMode = mode;
  if (!overlayWindow || overlayWindow.isDestroyed()) createOverlayWindow();
  const wasVisible = overlayWindow.isVisible();
  if (!wasVisible) {
    const display = getTargetDisplay();
    overlayWindow.setBounds(display.bounds);
    overlayWindow.showInactive();
  }
  // Never spam recomputeAndBroadcast on every 1s poll if overlay is already visible in same mode!
  if (modeChanged || !wasVisible) {
    recomputeAndBroadcast(0);
  }
}

function hideOverlay() {
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.hide();
  }
}

function toggleOverlaySmart() {
  if (overlayWindow?.isVisible()) {
    hideOverlay();
    return { visible: false };
  }
  const hasOffers = lastOffers.some((o) => o && o.id);
  showOverlay(hasOffers ? 'offers' : 'dock');
  return { visible: true };
}

function openCalibrator() {
  if (calibratorWindow && !calibratorWindow.isDestroyed()) {
    calibratorWindow.focus();
    return;
  }
  calibratorWindow = new BrowserWindow({
    width: 1180,
    height: 700,
    backgroundColor: '#070b14',
    title: '海斗图谱 · 识别区域校准器',
    ...getWindowsTitleBarOptions('#0f1729'),
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  if (process.platform !== 'darwin') {
    calibratorWindow.setMenuBarVisibility(false);
  }
  calibratorWindow.loadFile(path.join(__dirname, '../renderer/calibrator.html'));
  calibratorWindow.on('closed', () => {
    calibratorWindow = null;
  });
}

function openDemoGame() {
  if (demoGameWindow && !demoGameWindow.isDestroyed()) {
    demoGameWindow.focus();
    return;
  }
  demoGameWindow = new BrowserWindow({
    width: 1280,
    height: 720,
    backgroundColor: '#060a14',
    autoHideMenuBar: true,
    title: '海克斯三选一仿真画面（按 F8 实测真机 OCR）',
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  if (process.platform !== 'darwin') {
    demoGameWindow.setMenuBarVisibility(false);
  }
  demoGameWindow.loadURL(`http://127.0.0.1:${webPort}/demo-augment.html`);
  demoGameWindow.on('closed', () => {
    demoGameWindow = null;
  });
}

function createTray() {
  const trayPath = path.join(assetsRoot, process.platform === 'win32' ? 'icon.ico' : 'tray.png');
  let icon = fs.existsSync(trayPath)
    ? nativeImage.createFromPath(trayPath)
    : nativeImage.createEmpty();
  if (process.platform === 'darwin' && !icon.isEmpty()) {
    icon = icon.resize({ width: 18, height: 18 });
  }
  tray = new Tray(icon);
  tray.setToolTip('海斗图谱 Desktop');
  const rebuildMenu = () => {
    const cfg = configStore.get();
    const menu = Menu.buildFromTemplate([
      { label: '打开主窗口 (Alt+H)', click: () => { mainWindow?.show(); mainWindow?.focus(); } },
      { label: '立即识别屏幕海克斯 (F8)', click: () => runScan({ manual: true }) },
      { label: '显隐游戏内悬浮窗 (Alt+X)', click: () => (overlayWindow?.isVisible() ? hideOverlay() : showOverlay()) },
      { type: 'separator' },
      {
        label: `自动扫描：${cfg.autoScan ? '已开启' : '已暂停'}`,
        click: () => {
          const updated = configStore.update({ autoScan: !cfg.autoScan });
          broadcast('haidou:config-updated', updated);
          rebuildMenu();
        },
      },
      { label: '校准识别区域…', click: openCalibrator },
      { label: '打开仿真测试画面…', click: openDemoGame },
      { label: '立即同步最新国服数据', click: () => dataService.syncNow() },
      { type: 'separator' },
      {
        label: '退出海斗图谱',
        click: () => {
          isQuitting = true;
          app.quit();
        },
      },
    ]);
    tray.setContextMenu(menu);
  };
  rebuildMenu();
  tray.on('double-click', () => {
    mainWindow?.show();
    mainWindow?.focus();
  });
}

function registerShortcuts() {
  globalShortcut.unregisterAll();
  const { hotkeys } = configStore.get();
  const safeRegister = (accel, fn) => {
    if (!accel) return;
    try {
      globalShortcut.register(accel, fn);
    } catch (err) {
      console.warn(`[shortcuts] Failed to register ${accel}:`, err.message);
    }
  };
  safeRegister(hotkeys.scan, () => runScan({ manual: true }));
  safeRegister(hotkeys.toggleOverlay, () => toggleOverlaySmart());
  safeRegister(hotkeys.toggleMain, () => {
    if (!mainWindow) return;
    if (mainWindow.isVisible() && mainWindow.isFocused()) mainWindow.hide();
    else {
      mainWindow.show();
      mainWindow.focus();
    }
  });
  // Instant keyboard lock for overlay cards 1/2/3/4 (zero mouse interference on Windows!)
  [0, 1, 2, 3].forEach((idx) => {
    safeRegister(`Alt+${idx + 1}`, () => {
      const offer = lastRecommendation?.offers?.[idx];
      if (!offer || offer.empty || !offer.id) return;
      const offerIds = (lastRecommendation?.offers || [])
        .filter((o) => o && !o.empty && o.id)
        .map((o) => o.id);
      lockAugmentInternal(offer.id, { offerIds, autoLocked: false });
      stopCursorTracking();
      resetCursorHover(false);
      lastOffers = [];
      lastOfferRois = null;
      lastSlotCount = 3;
      lastOfferSignature = '';
      hideOverlay();
      recomputeAndBroadcast(0);
    });
  });
}
async function runScan({ manual = false } = {}) {
  const cfg = configStore.get();
  try {
    const res = await ocrEngine.scanScreen(desktopCapturer, screen);
    if (!res) return null;

    const slotCount = res.slotCount || res.matches?.length || 3;
    const ocrKey = `${res.matchedCount}/${slotCount}:${res.matches.map((m) => m?.id || '_').join('|')}`;
    // Only broadcast OCR status on manual F8 or when matched state genuinely changes (eliminates 0.9s UI flicker!)
    if (manual || ocrKey !== lastOcrBroadcastKey) {
      lastOcrBroadcastKey = ocrKey;
      broadcast('haidou:ocr-status', {
        ok: true,
        manual,
        matchedCount: res.matchedCount,
        slotCount,
        elapsedMs: res.elapsedMs,
        rawTexts: res.rawTexts,
        timestamp: res.timestamp,
      });
    }

    if (res.matchedCount >= 2 || (manual && res.matchedCount >= 1)) {
      consecutiveEmptyScans = 0;
      const sig = `${slotCount}:${res.matches.map((m) => m?.id || '_').join('|')}`;
      if (manual || sig !== lastOfferSignature) {
        lastOfferSignature = sig;
        lastOffers = res.matches;
        lastOfferRois = Array.isArray(res.rois) ? res.rois : null;
        lastSlotCount = slotCount;
        resetCursorHover(true);
        overlayMode = 'offers';
        startCursorTracking();
        recomputeAndBroadcast(res.elapsedMs);
      }
      if (cfg.overlayEnabled) showOverlay('offers');
    } else if (!manual && lastOfferSignature) {
      consecutiveEmptyScans++;
      if (consecutiveEmptyScans >= 2) {
        stopCursorTracking();
        const now = Date.now();
        const shownLongEnough = cursorHoverState.offersShownAt > 0 && now - cursorHoverState.offersShownAt >= 1000;
        const picked =
          cfg.autoTrackAugment !== false &&
          shownLongEnough &&
          cursorHoverState.stableSlot >= 0 &&
          now - cursorHoverState.stableAt < 10000
            ? lastOffers[cursorHoverState.stableSlot]
            : null;
        const offerIds = lastOffers.filter((o) => o?.id).map((o) => o.id);
        let autoLockedCard = null;
        if (picked?.id && lockAugmentInternal(picked.id, { offerIds, autoLocked: true })) {
          const data = dataService.getData();
          autoLockedCard = getAugmentCard(picked.id, data.catalog, data.stats);
        }

        resetCursorHover(false);
        lastOfferSignature = '';
        lastOffers = [];
        lastOfferRois = null;
        lastSlotCount = 3;
        hideOverlay();
        recomputeAndBroadcast(0);

        if (autoLockedCard) {
          broadcast('haidou:auto-locked', {
            augment: autoLockedCard,
            offerIds,
            timestamp: Date.now(),
          });
        }
      }
    }
    return res;
  } catch (err) {
    broadcast('haidou:ocr-status', {
      ok: false,
      manual,
      error: err.message,
      timestamp: Date.now(),
    });
    return { error: err.message };
  }
}

function startAutoScanLoop() {
  if (autoScanTimer) clearInterval(autoScanTimer);
  autoScanTimer = setInterval(() => {
    const cfg = configStore.get();
    if (!cfg.autoScan) return;
    const gs = gameWatcher.getState();
    // Auto-scan only during real live matches (not simulator unless manual F8)
    if (gs.phase === 'InProgress' && gs.source === 'live') {
      runScan({ manual: false }).catch(() => {});
    }
  }, 1100);
}

function wireIpc() {
  ipcMain.handle('haidou:bootstrap', () => {
    const macBin = path.resolve(__dirname, '../../bin/mac-ocr').replace('app.asar', 'app.asar.unpacked');
    const winScript = path.resolve(__dirname, 'ocr/win-ocr.ps1').replace('app.asar', 'app.asar.unpacked');
    const ocrHealth =
      process.platform === 'darwin'
        ? { ready: fs.existsSync(macBin), label: fs.existsSync(macBin) ? 'Apple Vision 就绪' : '需编译 mac-ocr' }
        : process.platform === 'win32'
          ? { ready: fs.existsSync(winScript), label: fs.existsSync(winScript) ? 'WinRT OCR 就绪' : '缺少 OCR 脚本' }
          : { ready: false, label: '当前系统不支持' };
    return {
      appVersion: app.getVersion(),
      config: configStore.get(),
      gameState: gameWatcher.getState(),
      dataInfo: {
        source: dataService.source,
        patch: dataService.status?.patch || dataService.catalog?.patch || '',
        checkedAt: dataService.status?.checkedAt || '',
        lastError: dataService.lastError,
      },
      ocrHealth,
      ownedAugments: [...ownedAugments],
      roundHistory: { ...roundHistory },
      recommendation: lastRecommendation,
      dynamicLoadouts: lastDynamicLoadouts,
      overlayMode,
      champSelectSummary: buildChampSelectSummary(gameWatcher.getState()),
      updateState: appUpdater?.getState() || null,
      displays: screen.getAllDisplays().map((d, idx) => ({
        id: String(d.id),
        label: `显示器 ${idx + 1} (${d.size.width}×${d.size.height})`,
        primary: d.id === screen.getPrimaryDisplay().id,
      })),
    };
  });

  ipcMain.handle('haidou:update-config', (_e, patch) => {
    const updated = configStore.update(patch);
    registerShortcuts();
    broadcast('haidou:config-updated', updated);
    return updated;
  });

  ipcMain.handle('haidou:reset-rois', () => {
    const updated = configStore.resetRois();
    broadcast('haidou:config-updated', updated);
    return updated;
  });

  ipcMain.handle('haidou:sync-data', () => dataService.syncNow());
  ipcMain.handle('haidou:check-update', async () => {
    if (!appUpdater) return { status: 'error', error: '更新模块未初始化' };
    const st = await appUpdater.checkForUpdates();
    broadcast('haidou:update-status', st);
    return st;
  });
  ipcMain.handle('haidou:download-update', async () => {
    if (!appUpdater) return { ok: false, error: '更新模块未初始化' };
    try {
      const res = await appUpdater.downloadAndInstall({
        onProgress: (st) => broadcast('haidou:update-status', st),
      });
      broadcast('haidou:update-status', appUpdater.getState());
      if (res?.ok) {
        setTimeout(() => {
          isQuitting = true;
          app.quit();
        }, 700);
      }
      return res;
    } catch (err) {
      const st = appUpdater.getState();
      broadcast('haidou:update-status', st);
      return { ok: false, error: err?.message || '更新失败' };
    }
  });
  ipcMain.handle('haidou:open-external', async (_e, rawUrl) => {
    const url = String(rawUrl || '').trim();
    if (!/^https:\/\/[a-zA-Z0-9.-]+/.test(url)) return { ok: false };
    await shell.openExternal(url);
    return { ok: true };
  });
  ipcMain.handle('haidou:scan-now', () => runScan({ manual: true }));

  ipcMain.handle('haidou:capture-preview', async () => {
    try {
      const cfg = configStore.get();
      const cap = await ocrEngine.captureScreenPng(desktopCapturer, screen, cfg.displayId);
      return { dataUrl: cap.dataUrl };
    } catch (err) {
      return { error: err.message };
    }
  });

  ipcMain.handle('haidou:pick-test-image', async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog({
      title: '选择游戏海克斯三选一截图',
      filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
      properties: ['openFile'],
    });
    if (canceled || !filePaths.length) return { canceled: true };
    const fp = filePaths[0];
    const ext = path.extname(fp).slice(1).toLowerCase() || 'png';
    const b64 = fs.readFileSync(fp).toString('base64');
    return {
      canceled: false,
      name: path.basename(fp),
      dataUrl: `data:image/${ext === 'jpg' ? 'jpeg' : ext};base64,${b64}`,
    };
  });

  ipcMain.handle('haidou:test-ocr-dataurl', async (_e, { dataUrl, rois }) => {
    const tmp = path.join(os.tmpdir(), `haidou-cal-${process.pid}.png`);
    try {
      const b64 = String(dataUrl).replace(/^data:image\/\w+;base64,/, '');
      fs.writeFileSync(tmp, Buffer.from(b64, 'base64'));
      return await ocrEngine.recognizeImageFile(tmp, rois);
    } catch (err) {
      return { error: err.message };
    } finally {
      try {
        if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
      } catch {
        // Ignore
      }
    }
  });

  ipcMain.handle('haidou:set-manual-hero', (_e, heroId) => {
    manualHeroId = String(heroId || '');
    return recomputeAndBroadcast(0);
  });

  ipcMain.handle('haidou:lock-owned', (_e, aid) => {
    const offerIds = lastOffers.filter((o) => o?.id).map((o) => o.id);
    lockAugmentInternal(aid, { offerIds, autoLocked: false });
    stopCursorTracking();
    resetCursorHover(false);
    lastOffers = [];
    lastOfferRois = null;
    lastSlotCount = 3;
    lastOfferSignature = '';
    hideOverlay();
    return recomputeAndBroadcast(0);
  });

  ipcMain.handle('haidou:add-owned', (_e, aid) => {
    lockAugmentInternal(aid, { offerIds: [], autoLocked: false });
    return recomputeAndBroadcast(0);
  });

  ipcMain.handle('haidou:replace-owned', (_e, { oldId, newId }) => {
    const oStr = String(oldId || '');
    const nStr = String(newId || '');
    if (!oStr || !nStr || oStr === nStr) return recomputeAndBroadcast(0);
    const idx = ownedAugments.indexOf(oStr);
    if (idx >= 0 && !ownedAugments.includes(nStr)) {
      ownedAugments[idx] = nStr;
      if (roundHistory[oStr]) {
        roundHistory[nStr] = { ...roundHistory[oStr], autoLocked: false };
        delete roundHistory[oStr];
      }
    }
    return recomputeAndBroadcast(0);
  });

  ipcMain.handle('haidou:remove-owned', (_e, aid) => {
    const sid = String(aid);
    ownedAugments = ownedAugments.filter((id) => id !== sid);
    delete roundHistory[sid];
    return recomputeAndBroadcast(0);
  });

  ipcMain.handle('haidou:reset-owned', () => {
    ownedAugments = [];
    roundHistory = {};
    lastOffers = [];
    lastOfferRois = null;
    lastSlotCount = 3;
    lastOfferSignature = '';
    stopCursorTracking();
    hideOverlay();
    return recomputeAndBroadcast(0);
  });

  // Match History & Premade Analysis IPCs
  ipcMain.handle('haidou:match-current', async () => {
    try {
      return await matchHistoryService.getCurrentHistory(20);
    } catch (err) {
      return { error: err.message };
    }
  });
  ipcMain.handle('haidou:match-search', async (_e, query) => {
    try {
      return await matchHistoryService.searchHistory(query, 20);
    } catch (err) {
      return { error: err.message };
    }
  });
  ipcMain.handle('haidou:match-by-puuid', async (_e, puuid) => {
    try {
      return await matchHistoryService.getHistoryByPuuid(puuid, 20);
    } catch (err) {
      return { error: err.message };
    }
  });
  ipcMain.handle('haidou:match-premades', async (_e, { gameId, participants }) => {
    try {
      return await matchHistoryService.analyzeMatchPremades(gameId, participants);
    } catch (err) {
      return { error: err.message };
    }
  });
  ipcMain.handle('haidou:match-demo', () => matchHistoryService.getDemoHistory());

  ipcMain.handle('haidou:toggle-overlay', () => toggleOverlaySmart());

  ipcMain.handle('haidou:hide-overlay', () => {
    hideOverlay();
    return { visible: false };
  });

  ipcMain.handle('haidou:show-main', () => {
    mainWindow?.show();
    mainWindow?.focus();
  });

  ipcMain.handle('haidou:open-calibrator', openCalibrator);
  ipcMain.handle('haidou:open-demo-game', openDemoGame);

  ipcMain.on('haidou:overlay-passthrough', (_e, ignore) => {
    // On Windows keep pure WS_EX_TRANSPARENT without WH_MOUSE_LL forward hook
    if (process.platform === 'win32') return;
    if (overlayWindow && !overlayWindow.isDestroyed()) {
      overlayWindow.setIgnoreMouseEvents(Boolean(ignore), { forward: true });
    }
  });

  // Simulator endpoints for zero-LOL end-to-end testing on Mac/Windows
  ipcMain.handle('haidou:simulate', (_e, { action, payload }) => {
    if (action === 'champ-select') {
      const state = gameWatcher.setSimulator({
        phase: 'ChampSelect',
        heroId: payload?.heroId || '11',
        cardHeroIds: payload?.cardHeroIds || ['157', '11', '81'],
        benchHeroIds: payload?.benchHeroIds || ['4', '114', '16'],
      });
      return state;
    }
    if (action === 'champ-select-swap') {
      const cur = gameWatcher.getState();
      const pool = [...new Set([cur.heroId, ...(cur.cardHeroIds || []), ...(cur.benchHeroIds || [])].filter(Boolean))];
      const nextHero = payload?.heroId || pool[1] || '81';
      const state = gameWatcher.setSimulator({
        phase: 'ChampSelect',
        heroId: nextHero,
        cardHeroIds: cur.cardHeroIds || [],
        benchHeroIds: pool.filter((id) => id !== nextHero),
      });
      return state;
    }
    if (action === 'in-game') {
      const heroId = String(payload?.heroId || '11');
      ownedAugments = [];
      roundHistory = {};
      lastOffers = [];
      lastOfferRois = null;
      lastSlotCount = 3;
      const state = gameWatcher.setSimulator({
        phase: 'InProgress',
        heroId,
        gameMode: 'KIWI',
        gameTime: 65,
        items: [],
      });
      return state;
    }
    if (action === 'augment-roll-1') {
      if (!getEffectiveHeroId()) {
        gameWatcher.setSimulator({ phase: 'InProgress', heroId: '11', gameMode: 'KIWI', gameTime: 120, items: [] });
      }
      lastOffers = [
        { id: '1047', confidence: 0.99 },
        { id: '1068', confidence: 0.98 },
        { id: '1141', confidence: 0.97 },
      ];
      lastOfferRois = null;
      lastSlotCount = 3;
      overlayMode = 'offers';
      const rec = recomputeAndBroadcast(58);
      if (configStore.get().overlayEnabled) showOverlay('offers');
      return rec;
    }
    if (action === 'auto-pick-1') {
      const curHero = getEffectiveHeroId() || '11';
      ownedAugments = ['1047'];
      roundHistory = { '1047': { offerIds: ['1047', '1068', '1141'], autoLocked: true, timestamp: Date.now() } };
      lastOffers = [];
      lastOfferRois = null;
      lastSlotCount = 3;
      lastOfferSignature = '';
      hideOverlay();
      gameWatcher.setSimulator({
        phase: 'InProgress',
        heroId: curHero,
        gameMode: 'KIWI',
        gameTime: 240,
        items: ['6676'],
      });
      const data = dataService.getData();
      broadcast('haidou:auto-locked', {
        augment: getAugmentCard('1047', data.catalog, data.stats),
        offerIds: ['1047', '1068', '1141'],
        timestamp: Date.now(),
      });
      return recomputeAndBroadcast(0);
    }
    if (action === 'augment-roll-2-synergy') {
      if (!getEffectiveHeroId()) {
        gameWatcher.setSimulator({ phase: 'InProgress', heroId: '11', gameMode: 'KIWI', gameTime: 360, items: ['6676'] });
      }
      if (!ownedAugments.includes('1047')) {
        ownedAugments = ['1047'];
        roundHistory['1047'] = { offerIds: ['1047', '1068', '1141'], autoLocked: true, timestamp: Date.now() };
      }
      lastOffers = [
        { id: '1048', confidence: 0.99 },
        { id: '1041', confidence: 0.98 },
        { id: '1225', confidence: 0.99 },
      ];
      lastOfferRois = null;
      lastSlotCount = 3;
      overlayMode = 'offers';
      const rec = recomputeAndBroadcast(61);
      if (configStore.get().overlayEnabled) showOverlay('offers');
      return rec;
    }
    if (action === 'auto-pick-2') {
      const curHero = getEffectiveHeroId() || '11';
      ownedAugments = ['1047', '1048'];
      roundHistory = {
        '1047': { offerIds: ['1047', '1068', '1141'], autoLocked: true, timestamp: Date.now() },
        '1048': { offerIds: ['1048', '1041', '1225'], autoLocked: true, timestamp: Date.now() },
      };
      lastOffers = [];
      lastOfferRois = null;
      lastSlotCount = 3;
      lastOfferSignature = '';
      hideOverlay();
      gameWatcher.setSimulator({
        phase: 'InProgress',
        heroId: curHero,
        gameMode: 'KIWI',
        gameTime: 520,
        items: ['6676', '3006'],
      });
      const data = dataService.getData();
      broadcast('haidou:auto-locked', {
        augment: getAugmentCard('1048', data.catalog, data.stats),
        offerIds: ['1048', '1041', '1225'],
        timestamp: Date.now(),
      });
      return recomputeAndBroadcast(0);
    }
    if (action === 'augment-roll-weak') {
      const curHero = getEffectiveHeroId() || '11';
      const statsData = dataService.getData().stats;
      const heroAvg = statsData?.heroes?.[curHero]?.win_rate ?? 0.52;
      const weakIds = Object.entries(statsData?.hero_augments?.[curHero] || {})
        .filter(([, r]) => !r.low_sample && Number.isFinite(r.win_rate) && r.win_rate < heroAvg - 0.025)
        .sort((a, b) => a[1].win_rate - b[1].win_rate)
        .slice(0, 3)
        .map(([id]) => ({ id, confidence: 0.98 }));
      lastOffers = weakIds.length >= 2
        ? weakIds
        : [
            { id: '1141', confidence: 0.98 },
            { id: '1037', confidence: 0.97 },
            { id: '1095', confidence: 0.96 },
          ];
      lastOfferRois = null;
      lastSlotCount = 3;
      overlayMode = 'offers';
      const rec = recomputeAndBroadcast(52);
      if (configStore.get().overlayEnabled) showOverlay('offers');
      return rec;
    }
    if (action === 'augment-roll-4') {
      if (!getEffectiveHeroId()) {
        gameWatcher.setSimulator({ phase: 'InProgress', heroId: '11', gameMode: 'KIWI', gameTime: 240, items: [] });
      }
      lastOffers = [
        { id: '1047', confidence: 0.99 },
        { id: '1068', confidence: 0.98 },
        { id: '1041', confidence: 0.97 },
        { id: '1225', confidence: 0.98 },
      ];
      lastOfferRois = configStore.get().rois4 || DEFAULT_ROIS_4;
      lastSlotCount = 4;
      overlayMode = 'offers';
      const rec = recomputeAndBroadcast(72);
      if (configStore.get().overlayEnabled) showOverlay('offers');
      return rec;
    }
    if (action === 'reset') {
      ownedAugments = [];
      roundHistory = {};
      lastOffers = [];
      lastOfferRois = null;
      lastSlotCount = 3;
      lastOfferSignature = '';
      stopCursorTracking();
      hideOverlay();
      gameWatcher.setSimulator(null);
      recomputeAndBroadcast(0);
      return { reset: true };
    }
    return null;
  });
}

app.whenReady().then(async () => {
  if (process.platform !== 'darwin') {
    Menu.setApplicationMenu(null);
  }
  const userDataDir = app.getPath('userData');
  configStore = new ConfigStore(userDataDir);

  dataService = new DataService({
    bundledDataDir: path.join(webRoot, 'data'),
    cacheDir: path.join(userDataDir, 'cache'),
    getServerUrl: () => configStore.get().serverUrl,
  });
  await dataService.init();

  gameWatcher = new GameWatcher({
    getStats: () => dataService.getData().stats,
  });

  matchHistoryService = new MatchHistoryService({
    lcuClient: gameWatcher.lcu,
    getData: () => dataService.getData(),
  });

  ocrEngine = new OcrEngine({
    getConfig: () => configStore.get(),
    getAugmentIndex: () => dataService.getData().augmentIndex,
  });

  appUpdater = new AppUpdater({
    currentVersion: app.getVersion(),
    getRepo: () => configStore.get().updateRepo || 'chengfeixue/haidou-aram',
    getMirrorUrl: () => configStore.get().updateMirrorUrl || configStore.get().serverUrl || 'http://47.101.35.248',
  });

  await startLocalWebServer();
  wireIpc();
  createMainWindow();
  // Lazy-create overlayWindow ONLY when needed (prevents startup GPU/mouse-hook overhead on Windows)
  createTray();
  registerShortcuts();

  dataService.on('updated', (info) => {
    broadcast('haidou:data-updated', {
      source: info.source,
      patch: info.status?.patch || info.catalog?.patch || '',
      checkedAt: info.status?.checkedAt || '',
    });
    recomputeAndBroadcast(0);
  });

  gameWatcher.on('new-match', () => {
    resetMatchSessionState({ clearManualHero: true });
    hideOverlay();
    recomputeAndBroadcast(0);
  });

  let prevPhase = 'None';
  gameWatcher.on('state-changed', (gs) => {
    const enteringChampSelect = gs.phase === 'ChampSelect' && prevPhase !== 'ChampSelect';
    const leavingInProgress = prevPhase === 'InProgress' && gs.phase !== 'InProgress';
    const matchEndedPhase = ['EndOfGame', 'PreEndOfGame', 'WaitingForStats', 'Lobby', 'Matchmaking', 'ReadyCheck'].includes(gs.phase);

    if (enteringChampSelect || leavingInProgress || (matchEndedPhase && (lastOffers.length || ownedAugments.length || lastRecommendation))) {
      resetMatchSessionState({ clearManualHero: true });
    }
    prevPhase = gs.phase;

    if (gs.phase === 'InProgress' && Array.isArray(gs.liveAugments) && gs.liveAugments.length) {
      const merged = [...new Set(gs.liveAugments.map(String))].slice(0, 4);
      if (JSON.stringify(merged) !== JSON.stringify(ownedAugments)) {
        ownedAugments = merged;
      }
    }

    broadcast('haidou:game-state', gs);
    const champSelectSummary = buildChampSelectSummary(gs);
    broadcast('haidou:champ-select', champSelectSummary);
    if (gs.phase === 'ChampSelect') {
      stopCursorTracking();
      if (configStore.get().overlayEnabled && champSelectSummary.items.length > 0) {
        showOverlay('offers');
      } else {
        hideOverlay();
      }
    } else if (gs.phase !== 'InProgress') {
      stopCursorTracking();
      hideOverlay();
    }
    recomputeAndBroadcast(0);
  });

  dataService.startAutoRefresh();
  setTimeout(() => {
    if (!isQuitting && configStore.get().autoCheckUpdate !== false) {
      appUpdater
        .checkForUpdates()
        .then((st) => broadcast('haidou:update-status', st))
        .catch(() => {});
    }
  }, 8000);
  setTimeout(() => {
    if (!isQuitting) {
      gameWatcher.start(2500);
      startAutoScanLoop();
    }
  }, 1500);

  app.on('activate', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
      mainWindow.focus();
    } else {
      createMainWindow();
    }
  });
});

app.on('before-quit', () => {
  isQuitting = true;
  globalShortcut.unregisterAll();
  if (autoScanTimer) clearInterval(autoScanTimer);
  stopCursorTracking();
  gameWatcher?.stop();
  dataService?.stop();
  ocrEngine?.stop();
  webServer?.close();
});
