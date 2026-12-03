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
const { OcrEngine } = require('./ocr-engine');
const { AppUpdater } = require('./updater');
const { evaluateAugmentOffers } = require('../shared/recommender');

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
let lastOffers = [];
let lastOfferRois = null;
let lastSlotCount = 3;
let lastRecommendation = null;
let lastOfferSignature = '';
let consecutiveEmptyScans = 0;
let autoScanTimer = null;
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

  const cardSet = new Set((gs.cardHeroIds || []).map(String).filter(Boolean));
  const cards = [...cardSet]
    .map((id) => enrich(id, 'card'))
    .filter(Boolean)
    .sort((a, b) => (b.winRate ?? 0) - (a.winRate ?? 0));

  const seen = new Set(cardSet);
  const benchList = [];
  if (gs.heroId && !seen.has(String(gs.heroId))) {
    seen.add(String(gs.heroId));
    const cur = enrich(gs.heroId, 'current');
    if (cur) benchList.push(cur);
  }
  for (const bid of gs.benchHeroIds || []) {
    const sid = String(bid);
    if (!sid || seen.has(sid)) continue;
    seen.add(sid);
    const b = enrich(sid, 'bench');
    if (b) benchList.push(b);
  }
  benchList.sort((a, b) => (b.winRate ?? 0) - (a.winRate ?? 0));

  const items = [...cards, ...benchList].sort((a, b) => (b.winRate ?? 0) - (a.winRate ?? 0));
  return {
    phase: 'ChampSelect',
    cards,
    bench: benchList,
    items,
  };
}

function resetMatchSessionState({ clearManualHero = false } = {}) {
  ownedAugments = [];
  lastOffers = [];
  lastOfferRois = null;
  lastSlotCount = 3;
  lastOfferSignature = '';
  lastRecommendation = null;
  consecutiveEmptyScans = 0;
  if (clearManualHero) {
    manualHeroId = '';
  }
  broadcast('haidou:ocr-status', null);
}

function recomputeAndBroadcast(elapsedMs = 0) {
  const data = dataService.getData();
  const heroId = getEffectiveHeroId();
  if (!lastOffers.some((o) => o && o.id)) {
    lastRecommendation = null;
  } else {
    lastRecommendation = {
      ...evaluateAugmentOffers({
        heroId,
        offers: lastOffers,
        ownedIds: ownedAugments,
        catalog: data.catalog,
        stats: data.stats,
      }),
      slotCount: lastSlotCount || lastOffers.length || 3,
      rois: lastOfferRois,
      elapsedMs,
      timestamp: Date.now(),
    };
  }
  broadcast('haidou:recommendation', {
    recommendation: lastRecommendation,
    ownedAugments: [...ownedAugments],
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
    backgroundColor: '#070b14',
    title: '海斗图谱 Desktop · 海克斯大乱斗实时助手',
    icon: fs.existsSync(appIconPath) ? appIconPath : undefined,
    ...getWindowsTitleBarOptions('#090f1d'),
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

function showOverlay() {
  if (!overlayWindow || overlayWindow.isDestroyed()) createOverlayWindow();
  const display = getTargetDisplay();
  overlayWindow.setBounds(display.bounds);
  overlayWindow.showInactive();
}

function hideOverlay() {
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.hide();
  }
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
  safeRegister(hotkeys.toggleOverlay, () => {
    if (overlayWindow?.isVisible()) hideOverlay();
    else showOverlay();
  });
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
      if (!ownedAugments.includes(offer.id) && ownedAugments.length < 4) {
        ownedAugments.push(offer.id);
      }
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
    broadcast('haidou:ocr-status', {
      ok: true,
      manual,
      matchedCount: res.matchedCount,
      slotCount,
      elapsedMs: res.elapsedMs,
      rawTexts: res.rawTexts,
      timestamp: res.timestamp,
    });

    if (res.matchedCount >= 2 || (manual && res.matchedCount >= 1)) {
      consecutiveEmptyScans = 0;
      const sig = `${slotCount}:${res.matches.map((m) => m?.id || '_').join('|')}`;
      if (manual || sig !== lastOfferSignature) {
        lastOfferSignature = sig;
        lastOffers = res.matches;
        lastOfferRois = Array.isArray(res.rois) ? res.rois : null;
        lastSlotCount = slotCount;
        recomputeAndBroadcast(res.elapsedMs);
      }
      if (cfg.overlayEnabled) showOverlay();
    } else if (!manual && lastOfferSignature) {
      consecutiveEmptyScans++;
      if (consecutiveEmptyScans >= 2) {
        lastOfferSignature = '';
        hideOverlay();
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
  }, 900);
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
      recommendation: lastRecommendation,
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
    const sid = String(aid);
    if (sid && !ownedAugments.includes(sid) && ownedAugments.length < 4) {
      ownedAugments.push(sid);
    }
    lastOffers = [];
    lastOfferRois = null;
    lastSlotCount = 3;
    lastOfferSignature = '';
    hideOverlay();
    return recomputeAndBroadcast(0);
  });

  ipcMain.handle('haidou:remove-owned', (_e, aid) => {
    ownedAugments = ownedAugments.filter((id) => id !== String(aid));
    return recomputeAndBroadcast(0);
  });

  ipcMain.handle('haidou:reset-owned', () => {
    ownedAugments = [];
    lastOffers = [];
    lastOfferRois = null;
    lastSlotCount = 3;
    lastOfferSignature = '';
    hideOverlay();
    return recomputeAndBroadcast(0);
  });

  ipcMain.handle('haidou:toggle-overlay', () => {
    if (overlayWindow?.isVisible()) {
      hideOverlay();
      return { visible: false };
    }
    showOverlay();
    return { visible: true };
  });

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
        benchHeroIds: payload?.benchHeroIds || ['4', '114'],
      });
      return state;
    }
    if (action === 'in-game') {
      const heroId = String(payload?.heroId || '11');
      ownedAugments = [];
      lastOffers = [];
      lastOfferRois = null;
      lastSlotCount = 3;
      const state = gameWatcher.setSimulator({
        phase: 'InProgress',
        heroId,
        gameMode: 'KIWI',
        gameTime: 65,
      });
      return state;
    }
    if (action === 'augment-roll-1') {
      if (!getEffectiveHeroId()) {
        gameWatcher.setSimulator({ phase: 'InProgress', heroId: '11', gameMode: 'KIWI', gameTime: 120 });
      }
      lastOffers = [
        { id: '1047', confidence: 0.99 }, // 关键暴击
        { id: '1068', confidence: 0.98 }, // 循环往复
        { id: '1141', confidence: 0.97 }, // 全心为你
      ];
      lastOfferRois = null;
      lastSlotCount = 3;
      const rec = recomputeAndBroadcast(58);
      if (configStore.get().overlayEnabled) showOverlay();
      return rec;
    }
    if (action === 'augment-roll-2-synergy') {
      if (!getEffectiveHeroId()) {
        gameWatcher.setSimulator({ phase: 'InProgress', heroId: '11', gameMode: 'KIWI', gameTime: 360 });
      }
      if (!ownedAugments.includes('1047')) ownedAugments = ['1047'];
      lastOffers = [
        { id: '1048', confidence: 0.99 }, // 珠光护手 (synergizes with 关键暴击!)
        { id: '1041', confidence: 0.98 }, // 歌利亚巨人
        { id: '1225', confidence: 0.99 }, // 双刀流
      ];
      lastOfferRois = null;
      lastSlotCount = 3;
      const rec = recomputeAndBroadcast(61);
      if (configStore.get().overlayEnabled) showOverlay();
      return rec;
    }
    if (action === 'augment-roll-4') {
      if (!getEffectiveHeroId()) {
        gameWatcher.setSimulator({ phase: 'InProgress', heroId: '11', gameMode: 'KIWI', gameTime: 240 });
      }
      lastOffers = [
        { id: '1047', confidence: 0.99 },
        { id: '1068', confidence: 0.98 },
        { id: '1041', confidence: 0.97 },
        { id: '1225', confidence: 0.98 },
      ];
      lastOfferRois = configStore.get().rois4 || DEFAULT_ROIS_4;
      lastSlotCount = 4;
      const rec = recomputeAndBroadcast(72);
      if (configStore.get().overlayEnabled) showOverlay();
      return rec;
    }
    if (action === 'reset') {
      ownedAugments = [];
      lastOffers = [];
      lastOfferRois = null;
      lastSlotCount = 3;
      lastOfferSignature = '';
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

  ocrEngine = new OcrEngine({
    getConfig: () => configStore.get(),
    getAugmentIndex: () => dataService.getData().augmentIndex,
  });

  appUpdater = new AppUpdater({
    currentVersion: app.getVersion(),
    getRepo: () => configStore.get().updateRepo || 'chengfeixue/haidou-aram',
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

    broadcast('haidou:game-state', gs);
    const champSelectSummary = buildChampSelectSummary(gs);
    broadcast('haidou:champ-select', champSelectSummary);
    if (gs.phase === 'ChampSelect') {
      if (configStore.get().overlayEnabled && champSelectSummary.items.length > 0) {
        showOverlay();
      } else {
        hideOverlay();
      }
    } else if (gs.phase !== 'InProgress') {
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
  gameWatcher?.stop();
  dataService?.stop();
  ocrEngine?.stop();
  webServer?.close();
});
