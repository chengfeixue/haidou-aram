// Desktop Companion Bridge — dynamically loaded ONLY inside Electron when window.haidouDesktop exists.

const esc = (s = '') =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );

export async function initDesktopBridge({
  getHeroName,
  onChampSelectBench,
  onLiveHero,
  onAugmentsDetected,
  onDataRefreshed,
}) {
  const api = window.haidouDesktop;
  if (!api) return;

  const boot = await api.getBootstrap();
  let config = boot.config;
  let gameState = boot.gameState;
  let dataInfo = boot.dataInfo;
  let lastOcr = null;
  let drawerOpen = false;

  const host = document.createElement('section');
  host.id = 'desktop-bar';
  host.className = 'desktop-bar';
  const topbar = document.querySelector('.topbar');
  topbar?.insertAdjacentElement('afterend', host);

  function phaseBadge() {
    if (gameState.source === 'simulator') {
      const heroName = gameState.heroId ? getHeroName(gameState.heroId) : '';
      return `<span class="dt-pill is-sim">🟣 模拟模式 · ${esc(gameState.phase)}${heroName ? ` · ${esc(heroName)}` : ''}</span>`;
    }
    if (gameState.phase === 'InProgress') {
      const heroName = gameState.heroId ? getHeroName(gameState.heroId) : '识别中';
      return `<span class="dt-pill is-live">🟢 对局中 · ${esc(heroName)}${config.autoScan ? ' · 自动扫描中' : ''}</span>`;
    }
    if (gameState.phase === 'ChampSelect') {
      const heroName = gameState.heroId ? getHeroName(gameState.heroId) : '未锁';
      const benchCount = gameState.benchHeroIds?.length || 0;
      return `<span class="dt-pill is-select">🟡 选人中 · ${esc(heroName)}${benchCount ? ` · 备选池 ${benchCount} 位` : ''}</span>`;
    }
    if (gameState.connected) {
      return `<span class="dt-pill is-lobby">🔵 已连接 LOL 客户端 (${esc(gameState.phase)})</span>`;
    }
    return '<span class="dt-pill is-idle">⚪ 等待英雄联盟启动（可点右侧「模拟器」直接体验）</span>';
  }

  function render() {
    const ocrNote = lastOcr
      ? lastOcr.ok
        ? `上次识别：命中 ${lastOcr.matchedCount}/3（${lastOcr.elapsedMs}ms）`
        : `识别提示：${lastOcr.error}`
      : `数据源：${dataInfo.source === 'remote' ? '在线同步' : dataInfo.source === 'cache' ? '本地缓存' : '内置快照'}`;

    host.innerHTML = `<div class="shell">
      <div class="dt-row">
        <div class="dt-status">
          ${phaseBadge()}
          <span class="dt-note">${esc(ocrNote)}</span>
        </div>
        <div class="dt-actions">
          <button type="button" class="btn btn-primary btn-sm" data-dt="scan">🔍 识别海克斯 (${esc(config.hotkeys?.scan || 'F8')})</button>
          <button type="button" class="btn btn-cyan btn-sm" data-dt="overlay">🪟 悬浮窗 (${esc(config.hotkeys?.toggleOverlay || 'Alt+X')})</button>
          <button type="button" class="btn btn-ghost btn-sm" data-dt="calibrator">🎯 校准</button>
          <button type="button" class="btn btn-ghost btn-sm" data-dt="demo">🎮 仿真画面</button>
          <button type="button" class="btn btn-ghost btn-sm" data-dt="drawer" aria-expanded="${drawerOpen}">⚙ 模拟器与设置</button>
        </div>
      </div>
      ${
        drawerOpen
          ? `<div class="dt-drawer">
              <div class="dt-drawer-col">
                <h4>内置对局模拟器（无需启动 LOL，Mac/Win 均可完整验收）</h4>
                <div class="dt-sim-btns">
                  <button type="button" class="btn btn-cyan btn-sm" data-sim="champ-select">① 模拟选人 + 备选池(4人)</button>
                  <button type="button" class="btn btn-cyan btn-sm" data-sim="in-game">② 模拟进对局（无极剑圣）</button>
                  <button type="button" class="btn btn-primary btn-sm" data-sim="augment-roll-1">③ 模拟第 1 轮海克斯三选一</button>
                  <button type="button" class="btn btn-primary btn-sm" data-sim="augment-roll-2-synergy">④ 模拟第 2 轮（触发强联动）</button>
                  <button type="button" class="btn btn-ghost btn-sm" data-sim="reset">结束模拟并重置</button>
                </div>
              </div>
              <div class="dt-drawer-col">
                <h4>客户端设置与同步</h4>
                <div class="dt-settings-row">
                  <label class="dt-check"><input type="checkbox" data-cfg="autoScan" ${config.autoScan ? 'checked' : ''} /> 对局自动检测海克斯刷新</label>
                  <label class="dt-check"><input type="checkbox" data-cfg="overlayEnabled" ${config.overlayEnabled ? 'checked' : ''} /> 允许透明置顶悬浮窗</label>
                </div>
                <div class="dt-settings-row" style="margin-top:8px">
                  <input class="control" style="flex:1;min-height:32px;padding:4px 10px;font-size:0.82rem" id="dt-server-url" value="${esc(config.serverUrl || '')}" placeholder="线上数据服务地址，如 http://47.101.35.248" />
                  <button type="button" class="btn btn-ghost btn-sm" data-dt="save-url">保存地址</button>
                  <button type="button" class="btn btn-cyan btn-sm" data-dt="sync">立即同步数据</button>
                </div>
              </div>
            </div>`
          : ''
      }
    </div>`;
  }

  host.addEventListener('click', async (e) => {
    const simBtn = e.target.closest('[data-sim]');
    if (simBtn) {
      await api.simulate(simBtn.dataset.sim);
      return;
    }
    const btn = e.target.closest('[data-dt]');
    if (!btn) return;
    const act = btn.dataset.dt;
    if (act === 'scan') await api.scanNow();
    if (act === 'overlay') await api.toggleOverlay();
    if (act === 'calibrator') await api.openCalibrator();
    if (act === 'demo') await api.openDemoGame();
    if (act === 'drawer') {
      drawerOpen = !drawerOpen;
      render();
    }
    if (act === 'save-url') {
      const val = host.querySelector('#dt-server-url')?.value?.trim();
      if (val) {
        config = await api.updateConfig({ serverUrl: val });
        await api.syncDataNow();
      }
    }
    if (act === 'sync') {
      const res = await api.syncDataNow();
      dataInfo = { ...dataInfo, source: res.source || dataInfo.source };
      render();
      if (res.updated) onDataRefreshed();
    }
  });

  host.addEventListener('change', async (e) => {
    const chk = e.target.closest('[data-cfg]');
    if (!chk) return;
    config = await api.updateConfig({ [chk.dataset.cfg]: chk.checked });
    render();
  });

  api.onGameState((gs) => {
    gameState = gs;
    render();
    if (gs.phase === 'ChampSelect') {
      const pool = [...new Set([gs.heroId, ...(gs.benchHeroIds || [])].filter(Boolean))];
      if (pool.length) onChampSelectBench(pool, gs.heroId);
    } else if (gs.phase === 'InProgress' && gs.heroId) {
      onLiveHero(gs.heroId);
    }
  });

  api.onRecommendation((payload) => {
    const rec = payload?.recommendation;
    const owned = payload?.ownedAugments || [];
    const heroId = payload?.heroId || gameState.heroId;
    if (rec?.offers) {
      const slotIds = rec.offers.map((o) => (o && !o.empty ? o.id : ''));
      while (slotIds.length < 3) slotIds.push('');
      onAugmentsDetected({ heroId, slots: slotIds.slice(0, 4), owned });
    } else if (heroId) {
      onAugmentsDetected({ heroId, slots: null, owned });
    }
  });

  api.onConfigUpdated((cfg) => {
    config = cfg;
    render();
  });

  api.onOcrStatus((st) => {
    lastOcr = st;
    render();
  });

  api.onDataUpdated((info) => {
    dataInfo = { ...dataInfo, ...info };
    render();
    onDataRefreshed();
  });

  render();
}
