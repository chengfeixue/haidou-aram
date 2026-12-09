import {
  SYNERGY_ARCHETYPES,
  archetypePairs,
  findSynergiesWithOwned,
  relatedAugments,
} from './augment-synergies.js?v=20261203v4';
import { completeLoadout, needsTearStack } from './loadouts.js?v=20261203v4';
import { matchAugment, matchHero } from './search.js?v=20261203v4';
import {
  addToDraft,
  clearDraft,
  getDraft,
  getFavorites,
  getHeroView,
  getPicker,
  getRecent,
  inDraft,
  isFavorite,
  recordRecent,
  removeFromDraft,
  resetPickerMatch,
  setHeroView,
  toggleDraft,
  toggleFavorite,
  updatePicker,
} from './storage.js?v=20261203v4';

const main = document.querySelector('#main');
const footer = document.querySelector('#footer');
const draftDock = document.querySelector('#draft-dock');
const searchModal = document.querySelector('#search-modal');

const fmt = new Intl.NumberFormat('zh-CN');
const dateFmt = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  dateStyle: 'short',
  timeStyle: 'short',
});

const labels = {
  win_rate: '胜率',
  appearance: '登场率',
  pick: '登场率',
  delta_win: '版本涨幅',
};

const rarityNames = { silver: '白银', gold: '黄金', prismatic: '棱彩' };
const rarityStyles = { 白银: 'silver', 黄金: 'gold', 棱彩: 'prismatic' };
const rarityOrder = ['棱彩', '黄金', '白银'];

const heroRoles = {
  fighter: '战士',
  mage: '法师',
  marksman: '射手',
  tank: '坦克',
  assassin: '刺客',
  support: '辅助',
};

const upgradeItems = {
  ARAM_Upgrade_Collector: ['6676'],
  ARAM_Upgrade_IE: ['3031'],
  ARAM_Upgrade_Immolate: ['3068'],
  ARAM_Upgrade_ZH: ['3157'],
  Upgrade_SwordOfBlossom: ['124011'],
  Upgrade_SunderedSky: ['6610'],
  Upgrade_Ravenous: ['3074'],
  Upgrade_DeathDance: ['6333'],
  Upgrade_Stormsurge: ['4646'],
};

const pageSize = 40;
const fittingHeroLimit = 8;

const state = {
  route: '',
  query: '',
  sort: 'win_rate',
  rarity: '',
  role: '',
  tab: 'augments',
  limit: pageSize,
  gearAugment: '',
  open: new Set(),
  // Catalog sub-view
  catalogTab: 'list',
  catalogPreviewId: '',
  archetype: SYNERGY_ARCHETYPES[0].id,
  // Black Tech & Meta Red/Black Lists (#combos)
  comboTab: 'gods', // 'gods' | 'redblack' | 'archetypes'
  comboSort: 'delta', // 'delta' | 'win_rate'
  comboRarity: '',
  comboRole: '',
  trapRarity: '',
  // Helper sub-view (legacy fallback)
  helperTab: 'pick',
  pickerHeroQuery: '',
  pickerAugQuery: '',
  pickerActiveSlot: 0,
  draftQuery: '',
  // Global command palette
  cmdOpen: false,
  cmdQuery: '',
  cmdIndex: 0,
};

let catalog = null;
let stats = null;
let status = null;
let catalogListState = null;
let pagedList = null;
let desktopRelease = {
  loaded: false,
  loading: false,
  repo: 'chengfeixue/haidou-aram',
  version: '2.1.0',
  publishedAt: '',
  setupUrl: '',
  setupName: '',
  setupSize: 0,
  portableUrl: '',
  portableName: '',
  portableSize: 0,
  releaseUrl: 'https://github.com/chengfeixue/haidou-aram/releases',
  source: 'fallback',
};

async function loadDesktopReleaseInfo() {
  if (desktopRelease.loaded || desktopRelease.loading) return;
  desktopRelease.loading = true;
  try {
    // 1. Optional self-hosted download manifest (e.g. /downloads/latest.json on custom H5 server)
    try {
      const localRes = await fetch('downloads/latest.json', { cache: 'no-cache' });
      if (localRes.ok) {
        const local = await localRes.json();
        if (local?.setupUrl || local?.portableUrl) {
          Object.assign(desktopRelease, {
            loaded: true,
            loading: false,
            version: String(local.version || desktopRelease.version).replace(/^v/i, ''),
            publishedAt: local.publishedAt || '',
            setupUrl: local.setupUrl || '',
            setupName: local.setupName || 'Haidou-Setup-x64.exe',
            setupSize: Number(local.setupSize || 0),
            portableUrl: local.portableUrl || '',
            portableName: local.portableName || 'Haidou-Portable-x64.exe',
            portableSize: Number(local.portableSize || 0),
            releaseUrl: local.releaseUrl || desktopRelease.releaseUrl,
            source: 'self-hosted',
          });
          if (state.route.startsWith('download')) paint();
          return;
        }
      }
    } catch {
      // No local manifest; query GitHub Releases next
    }

    // 2. GitHub Releases latest API
    const ghRes = await fetch(`https://api.github.com/repos/${desktopRelease.repo}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json' },
    });
    if (ghRes.ok) {
      const rel = await ghRes.json();
      const assets = Array.isArray(rel.assets) ? rel.assets : [];
      const setup = assets.find((a) => /setup.*\.exe$/i.test(a.name || '')) || assets.find((a) => /\.exe$/i.test(a.name || ''));
      const portable = assets.find((a) => /portable.*\.exe$/i.test(a.name || ''));
      Object.assign(desktopRelease, {
        loaded: true,
        loading: false,
        version: String(rel.tag_name || rel.name || desktopRelease.version).replace(/^v/i, ''),
        publishedAt: rel.published_at || '',
        setupUrl: setup?.browser_download_url || '',
        setupName: setup?.name || '',
        setupSize: Number(setup?.size || 0),
        portableUrl: portable?.browser_download_url || '',
        portableName: portable?.name || '',
        portableSize: Number(portable?.size || 0),
        releaseUrl: rel.html_url || desktopRelease.releaseUrl,
        source: 'github',
      });
    } else {
      desktopRelease.loaded = true;
      desktopRelease.loading = false;
    }
  } catch {
    desktopRelease.loaded = true;
    desktopRelease.loading = false;
  }
  if (state.route.startsWith('download')) paint();
}

function showDownload() {
  if (!desktopRelease.loaded && !desktopRelease.loading) {
    loadDesktopReleaseInfo();
  }
  const rel = desktopRelease;
  const fmtSize = (b) => (b > 0 ? ` (${(b / 1024 / 1024).toFixed(1)} MB)` : '');
  const setupHref = rel.setupUrl || rel.releaseUrl;
  const portableHref = rel.portableUrl || rel.releaseUrl;
  const isDirectSetup = Boolean(rel.setupUrl);
  const isDirectPortable = Boolean(rel.portableUrl);

  return `<div class="dl-page">
    <section class="dl-hero">
      <div class="dl-intro">
        <div class="dl-badge-row">
          <span class="dl-pill">Windows 10 / 11 (64 位)</span>
          <span class="dl-pill">v${esc(rel.version)}</span>
          <span class="dl-pill">零内存注入 · 本地 WinRT OCR</span>
        </div>
        <h1>海斗图谱 PC 实时助手</h1>
        <p class="dl-tagline">大乱斗专属 LCU 实时同步与局内追踪</p>
        <p class="dl-lead">
          通过只读 LCU 同步选人与战绩，本地 OCR 识别局内海克斯，并实时重排 6 格推荐出装。
        </p>
        <div class="dl-actions">
          <a class="dl-btn dl-btn-primary" href="${esc(setupHref)}" target="_blank" rel="noreferrer"${isDirectSetup ? ' download' : ''}>
            ↓ ${isDirectSetup ? `下载 Windows 安装版${fmtSize(rel.setupSize)}` : '前往 GitHub Releases 下载安装包'}
          </a>
          ${
            isDirectPortable
              ? `<a class="dl-btn dl-btn-secondary" href="${esc(portableHref)}" target="_blank" rel="noreferrer" download>下载绿色免安装版${fmtSize(rel.portableSize)}</a>`
              : `<a class="dl-btn dl-btn-secondary" href="${esc(portableHref)}" target="_blank" rel="noreferrer">查看绿色免安装版</a>`
          }
          <a class="dl-btn dl-btn-ghost" href="${esc(rel.releaseUrl)}" target="_blank" rel="noreferrer">查看全部版本与更新日志 →</a>
        </div>
        <div class="dl-meta">
          ${
            rel.loading
              ? '正在检测最新客户端发行版…'
              : isDirectSetup
                ? `文件：${esc(rel.setupName)}${rel.publishedAt ? ` · 发布时间：${esc(time(rel.publishedAt))}` : ''} · 支持客户端内置一键检测更新`
                : '提示：仓库发布新版本 Release 后，此页面会自动显示一键直链安装包。'
          }
        </div>
      </div>
      <figure class="dl-preview">
        <img src="assets/overlay-preview.webp" alt="嚎哭深渊实景上的三选一推荐浮窗与动态出装条" width="960" height="540">
        <figcaption>局内悬浮窗预览</figcaption>
      </figure>
    </section>

    <section class="dl-feature-grid" aria-label="客户端功能">
      <article class="dl-feature-card">
        <span class="dl-feature-mark" aria-hidden="true">⚔</span><strong>选人置顶与实时出装联动</strong>
        <p>通过本地只读 LCU 接口自动捕获初始 2~3 张英雄卡牌与备选池，当前选中固定排首位、其余按 S→C 等级排序，下方直接展开 6 格推荐出装与核心海克斯，换英雄即刻刷新。</p>
      </article>
      <article class="dl-feature-card">
        <span class="dl-feature-mark" aria-hidden="true">◎</span><strong>战绩复盘与 10 人开黑识别</strong>
        <p>免 API Key 拉取自己或任意玩家近 20 场战绩与海克斯选取，自动生成海斗复盘看板（本命英雄、本命海克斯、搭子红黑榜），展开单场自动识别红蓝双方所有开黑车队。</p>
      </article>
      <article class="dl-feature-card">
        <span class="dl-feature-mark" aria-hidden="true">⬡</span><strong>海克斯自动追踪 & 动态最优出装</strong>
        <p>支持 3 卡与 4 卡传送门离线 OCR 与重随提醒，选卡关闭后零钩子自动同步已选海克斯，综合全部已选海克斯实时重算第 1→6 件最优出装顺序并标记已购与下一件。</p>
      </article>
      <article class="dl-feature-card">
        <span class="dl-feature-mark" aria-hidden="true">▣</span><strong>极简悬浮窗 & 一键在线升级</strong>
        <p>卡顶显示组合胜率与联动提示，支持数据热同步和 GitHub Releases 在线更新。</p>
      </article>
    </section>

    <section class="dl-steps-card">
      <h2>3 步快速上手</h2>
      <ol class="dl-steps-list">
        <li><strong>1. 下载并安装客户端</strong>推荐下载安装版（Setup.exe）或绿色便携版，双击启动后可在后台托盘常驻。</li>
        <li><strong>2. 游戏画面设为「无边框」</strong>在英雄联盟视频设置中选择「无边框窗口」，即可在游戏画面上方直接看到透明推荐浮层。</li>
        <li><strong>3. 开局自动联动 / F8 随时重扫</strong>选人与进游戏均全自动识别；局内重随海克斯后按 <kbd>F8</kbd> 即可重扫，<kbd>Alt+X</kbd> 随时显隐浮窗。</li>
      </ol>
    </section>
  </div>`;
}

// ==================== UTILITIES ====================
const esc = (value = '') =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (sign) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[sign],
  );

const pct = (value) =>
  !Number.isFinite(value)
    ? '—'
    : value > 0 && value < 0.00005
      ? '＜0.01%'
      : `${(value * 100).toFixed(2)}%`;

const count = (value) => (Number.isFinite(value) ? fmt.format(value) : '—');
const time = (value) => (value ? dateFmt.format(new Date(value)) : '待更新');
const patchLabel = (patch) =>
  patch ? `${10 + Number(patch.split('.')[0])}.${patch.split('.')[1]}` : '待更新';

const sortBy = (key) => (a, b) =>
  (b[key] ?? -999) - (a[key] ?? -999) || (b.games ?? 0) - (a.games ?? 0);

const activeStats = () => (stats?.patch === (status?.patch ?? catalog?.patch) ? stats : null);
const catalogStats = () => {
  const current = activeStats();
  return current?.patch === catalog?.patch ? current : null;
};

const picture = (url, cls, loading = 'lazy') =>
  url
    ? `<img class="${cls}" src="${esc(url)}" alt="" loading="${loading}" width="44" height="44">`
    : `<span class="${cls}" aria-hidden="true"></span>`;

const augmentEmblem = (row, loading = 'lazy') =>
  `<span class="augment-emblem rarity-${rarityStyles[row.rarity] ?? 'unknown'}">${picture(row.icon, 'emblem-img', loading)}</span>`;

const rarityBadge = (value) =>
  value
    ? `<small class="rarity-badge rarity-${rarityStyles[value] ?? 'unknown'}">${esc(value)}</small>`
    : '';

function cardData(aid) {
  const record = catalog?.augments?.[String(aid)];
  return record
    ? {
        id: String(aid),
        ...(record.modes.KIWI ?? record.modes.KIWI_JADE),
        variant: !record.modes.KIWI,
      }
    : null;
}

function catalogAugment(id) {
  const sid = String(id);
  const card = cardData(sid);
  const current = catalogStats();
  const reference = current?.augments?.[sid];
  if (!card && !reference) return null;
  return {
    id: sid,
    ...card,
    name: card?.name ?? reference.name,
    rarity: card?.rarity ?? rarityNames[reference?.rarity] ?? '',
    icon: card?.icon ?? catalog?.extraIcons?.[sid],
    stats: current?.augment_totals?.[sid] ?? null,
  };
}

function eligibleSynergyCard(id) {
  const card = cardData(id);
  const current = catalogStats();
  return current?.augment_totals && !current.augment_totals[String(id)] ? null : card;
}

function heroTier(rank, total) {
  if (rank <= Math.ceil(total * 0.1)) return 'S';
  if (rank <= Math.ceil(total * 0.3)) return 'A';
  if (rank <= Math.ceil(total * 0.65)) return 'B';
  return 'C';
}

function getAllRankedHeroes() {
  const current = activeStats();
  if (!current?.heroes) return [];
  const deltas = current.comparison?.deltas ?? {};
  return Object.entries(current.heroes)
    .map(([id, row]) => ({
      id: String(id),
      ...row,
      deltaWin: deltas[id]?.win_rate ?? null,
      deltaApp: deltas[id]?.appearance ?? null,
    }))
    .sort(sortBy('win_rate'))
    .map((row, index, all) => ({
      ...row,
      winRank: index + 1,
      tier: heroTier(index + 1, all.length),
    }));
}

function getHeroMap() {
  const map = new Map();
  for (const row of getAllRankedHeroes()) map.set(row.id, row);
  return map;
}

function winBar(rate) {
  if (!Number.isFinite(rate)) return '';
  // Scale 42%..60% visually across 12%..100% bar width for crisp discrimination
  const norm = Math.max(8, Math.min(100, ((rate - 0.42) / 0.18) * 100));
  return `<span class="win-bar${rate < 0.49 ? ' is-low' : ''}" aria-hidden="true"><i style="width:${norm.toFixed(1)}%"></i></span>`;
}

function trendBadge(delta) {
  if (!Number.isFinite(delta)) return '<small class="trend">—</small>';
  const points = delta * 100;
  if (Math.abs(points) < 0.0005) return '<small class="trend">持平</small>';
  const up = points > 0;
  const mag = Math.abs(points);
  const val = mag < 0.005 ? '<0.01' : mag.toFixed(2);
  const sym = mag < 0.005 ? (up ? '↑ ' : '↓ ') : up ? '↑ +' : '↓ −';
  return `<small class="trend trend-${up ? 'up' : 'down'}">${sym}${esc(val)}</small>`;
}

function rankBadge(rank) {
  return `<span class="rank-number${rank && rank <= 3 ? ` rank-top rank-${rank}` : ''}">${rank ?? '—'}</span>`;
}

function tierBadge(tier, winRank) {
  return `<span class="tier tier-${tier.toLowerCase()}" title="胜率第 ${winRank} 名">${tier}</span>`;
}

const empty = (text) => `<p class="empty">${text}</p>`;

const opts = (entries, value) =>
  entries
    .map(
      ([key, label]) =>
        `<option value="${esc(key)}" ${String(key) === String(value) ? 'selected' : ''}>${esc(label)}</option>`,
    )
    .join('');

const selectControl = (field, label, entries) =>
  `<select class="control" data-control="${field}" aria-label="${label}">${opts(entries, state[field])}</select>`;

const searchInput = (label, placeholder = label) =>
  `<input class="control" type="search" data-control="query" placeholder="${placeholder}" aria-label="${label}" value="${esc(state.query)}">`;

function rarityPills(currentValue, action = 'filter-rarity') {
  const items = [['', '全部'], ['棱彩', '棱彩'], ['黄金', '黄金'], ['白银', '白银']];
  return `<div class="segments" role="group" aria-label="稀有度筛选">${items
    .map(
      ([val, text]) =>
        `<button type="button" class="segment" data-action="${action}" data-id="${val}" aria-pressed="${currentValue === val}">${val ? `<span class="rarity-glyph rarity-${rarityStyles[val]}" aria-hidden="true"></span>` : ''}${text}</button>`,
    )
    .join('')}</div>`;
}

function metaStrip(rows) {
  return `<dl class="meta-strip">${rows
    .map(([label, value]) => `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`)
    .join('')}</dl>`;
}

// ==================== PAGINATION OBSERVER ====================
const pageObserver =
  'IntersectionObserver' in window
    ? new IntersectionObserver(
        (entries) => {
          const sentinel = entries.find(
            (entry) => entry.isIntersecting && entry.target.isConnected,
          )?.target;
          const container = main.querySelector('[data-page-items]');
          if (!sentinel || !container || !pagedList) return;
          const { rows, render } = pagedList;
          const next = rows.slice(state.limit, state.limit + pageSize);
          container.insertAdjacentHTML('beforeend', next.map(render).join(''));
          state.limit += next.length;
          pageObserver.unobserve(sentinel);
          if (state.limit < rows.length) pageObserver.observe(sentinel);
          else sentinel.remove();
        },
        { rootMargin: '0px 0px 200px' },
      )
    : null;

function pageRows(rows, render) {
  pagedList = { rows, render };
  return (pageObserver ? rows.slice(0, state.limit) : rows).map(render).join('');
}

function pageEnd(total) {
  return pageObserver && total > state.limit
    ? '<p class="page-end fine" data-page-end>继续滚动加载更多…</p>'
    : '';
}

// ==================== HERO RANKING VIEW (#heroes) ====================
function renderQuickDock(heroMap) {
  const favs = getFavorites().map((id) => heroMap.get(id)).filter(Boolean);
  const recent = getRecent()
    .filter((id) => !favs.some((f) => f.id === id))
    .map((id) => heroMap.get(id))
    .filter(Boolean);
  if (!favs.length && !recent.length) return '';

  const chip = (h) =>
    `<a class="quick-hero-chip" href="#hero/${h.id}">${picture(h.icon, '', 'eager')}<span>${esc(h.name)}</span><span class="tier tier-${h.tier.toLowerCase()}" style="width:20px;height:20px;font-size:0.68rem;border-radius:5px">${h.tier}</span></a>`;

  return `<div class="quick-dock" aria-label="快捷入口">
    ${favs.length ? `<div class="quick-group"><span class="quick-label">★ 本命收藏</span>${favs.map(chip).join('')}</div>` : ''}
    ${favs.length && recent.length ? '<span class="quick-divider" aria-hidden="true"></span>' : ''}
    ${recent.length ? `<div class="quick-group"><span class="quick-label">⏱ 最近查过</span>${recent.map(chip).join('')}</div>` : ''}
  </div>`;
}

function renderMetaTrends(allHeroes) {
  const withDelta = allHeroes.filter(
    (h) => Number.isFinite(h.deltaWin) && !h.low_sample && (h.games ?? 0) >= 3000,
  );
  if (!withDelta.length) return '';
  const risers = [...withDelta].sort((a, b) => b.deltaWin - a.deltaWin).slice(0, 3);
  const fallers = [...withDelta].sort((a, b) => a.deltaWin - b.deltaWin).slice(0, 3);

  const item = (h, up) =>
    `<a class="trend-hero" href="#hero/${h.id}">${picture(h.icon, '', 'lazy')}<span class="trend-hero-info"><strong>${esc(h.name)}</strong><small class="${up ? 'trend-up' : 'trend-down'}">${up ? '↑ +' : '↓ −'}${Math.abs(h.deltaWin * 100).toFixed(2)}% · ${pct(h.win_rate)}</small></span></a>`;

  return `<section class="meta-trends" aria-label="版本风向标">
    <div class="trend-card">
      <div class="trend-card-head">
        <span class="trend-card-title is-up"><svg class="hx-ico" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><use href="assets/hextech/role-icons.svg#trend-up"/></svg>版本飙升</span>
      </div>
      <div class="trend-chips">${risers.map((h) => item(h, true)).join('')}</div>
    </div>
    <div class="trend-card">
      <div class="trend-card-head">
        <span class="trend-card-title is-down"><svg class="hx-ico" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><use href="assets/hextech/role-icons.svg#trend-down"/></svg>版本降温</span>
      </div>
      <div class="trend-chips">${fallers.map((h) => item(h, false)).join('')}</div>
    </div>
  </section>`;
}

function renderTierWall(filtered) {
  const tiers = ['S', 'A', 'B', 'C'];
  return `<div class="tier-wall">${tiers
    .map((t) => {
      const group = filtered.filter((h) => h.tier === t);
      if (!group.length) return '';
      return `<div class="tier-row tier-row-${t.toLowerCase()}">
        <div class="tier-row-badge">
          <span class="tier tier-${t.toLowerCase()}">${t}</span>
          <small>${group.length} 位</small>
        </div>
        <div class="tier-grid">${group
          .map((h) => {
            const drafted = inDraft(h.id);
            return `<div style="position:relative">
              <a class="tier-hero-card" href="#hero/${h.id}">
                ${picture(h.icon, '', 'lazy')}
                <strong>${esc(h.name)}</strong>
                <span class="tier-wr">${pct(h.win_rate)}</span>
              </a>
              <button type="button" class="tier-card-draft" data-action="toggle-draft" data-id="${h.id}" aria-pressed="${drafted}" title="${drafted ? '移出选人对比' : '加入选人对比'}">${drafted ? '✓' : '+'}</button>
            </div>`;
          })
          .join('')}</div>
      </div>`;
    })
    .join('')}</div>`;
}

function showHeroes() {
  const current = activeStats();
  if (!current) {
    return `<section class="page">
      <div class="page-header"><div class="page-title-group"><h1>国服英雄排行</h1></div></div>
      ${empty('当前版本的国服常规对局样本尚未就绪，可先前往海克斯图鉴查阅。')}
    </section>`;
  }

  const allHeroes = getAllRankedHeroes();
  const heroMap = new Map(allHeroes.map((h) => [h.id, h]));
  const earlier = current.comparison;
  const heroView = getHeroView();

  const sortKey = state.sort === 'delta_win' ? 'deltaWin' : state.sort;
  const sorted = [...allHeroes].sort(sortBy(sortKey)).map((row, idx) => ({ ...row, rank: idx + 1 }));
  const filtered = sorted.filter(
    (row) => (!state.role || row.roles?.includes(state.role)) && matchHero(state.query, row) > 0,
  );
  if (state.query.trim()) {
    filtered.sort(
      (a, b) => matchHero(state.query, b) - matchHero(state.query, a) || a.rank - b.rank,
    );
  }

  const roleBar = `<div class="segments role-segments" role="group" aria-label="英雄职业">${[
    ['', '全部'],
    ...Object.entries(heroRoles),
  ]
    .map(
      ([id, label]) =>
        `<button type="button" class="segment" data-action="filter-role" data-id="${id}" aria-pressed="${state.role === id}"><svg class="hx-role-ico" viewBox="0 0 20 20" width="15" height="15" aria-hidden="true"><use href="assets/hextech/role-icons.svg#role-${id || 'all'}"/></svg><span>${label}</span></button>`,
    )
    .join('')}</div>`;

  const viewSwitch = `<div class="segmented-switch" role="group" aria-label="榜单视图">
    <button type="button" class="segment" data-action="hero-view" data-id="table" aria-pressed="${heroView === 'table'}">排行表</button>
    <button type="button" class="segment" data-action="hero-view" data-id="tier" aria-pressed="${heroView === 'tier'}">梯队墙</button>
  </div>`;

  const renderRow = (row) => {
    const roles = (row.roles ?? []).map((r) => heroRoles[r]).filter(Boolean).join(' · ');
    const fav = isFavorite(row.id);
    const drafted = inDraft(row.id);
    const core = current.core_builds?.[row.id]?.reduce((best, entry) => !best || entry.games > best.games ? entry : best, null);
    const coreItems = (core?.items ?? []).map((id) => current.item_metadata?.[id]).filter(Boolean);
    return `<tr>
      <td>${rankBadge(row.rank)}</td>
      <td>
        <a class="hero-link" href="#hero/${row.id}">
          ${picture(row.icon, 'portrait')}
          <span class="hero-meta-col">
            <span>${esc(row.name)}</span>
            ${roles ? `<small class="hero-roles">${roles}</small>` : ''}
          </span>
        </a>
      </td>
      <td>${tierBadge(row.tier, row.winRank)}</td>
      <td>
        <div class="rate-cell">
          <span class="rank-rate${state.sort === 'win_rate' ? ' rate-active' : ''}">${pct(row.win_rate)}</span>
          ${winBar(row.win_rate)}
          ${trendBadge(row.deltaWin)}
        </div>
      </td>
      <td>
        <div class="rate-cell">
          <span class="rank-rate${state.sort === 'appearance' ? ' rate-active' : ''}">${pct(row.appearance)}</span>
          ${trendBadge(row.deltaApp)}
        </div>
      </td>
      <td class="hero-core-column">${coreItems.length
        ? `<div class="hero-core-items" aria-label="最高样本核心出装">${coreItems.map((item) => `<img src="${esc(item.icon)}" alt="${esc(item.name)}" title="${esc(item.name)}" loading="lazy" width="24" height="24">`).join('')}</div>`
        : '—'}</td>
      <td>
        <div class="row-actions">
          <button type="button" class="icon-btn" data-action="toggle-fav" data-id="${row.id}" aria-pressed="${fav}" title="${fav ? '取消收藏' : '收藏本命'}">★</button>
          <button type="button" class="icon-btn is-draft" data-action="toggle-draft" data-id="${row.id}" aria-pressed="${drafted}" title="${drafted ? '移出选人对比' : '加入选人对比'}">${drafted ? '✓ 已加入' : 'VS 对比'}</button>
        </div>
      </td>
    </tr>`;
  };

  return `<section class="page ranking-page" aria-labelledby="ranking-title">
    <header class="page-header ranking-banner">
      <div class="page-title-group">
        <h1 id="ranking-title">国服英雄强度榜</h1>
        <span class="ranking-kicker" lang="en">HEXTECH ARAM CHAMPION TIER LIST</span>
        <p class="page-subtitle">支持拼音首字母与外号速查（如 js / vn / 瞎子 / 狗头），点 VS 即可加入选人对比</p>
      </div>
      ${metaStrip([
        ['版本', patchLabel(current.patch)],
        ['有效对局', count(current.matches)],
      ])}
    </header>

    ${!state.query && !state.role ? renderMetaTrends(allHeroes) : ''}
    ${renderQuickDock(heroMap)}

    <div class="panel ranking-panel">
      <div class="panel-toolbar">
        ${roleBar}
        <div class="controls">
          ${searchInput('搜索英雄', '搜英雄 / 拼音 / 外号…')}
          ${selectControl('sort', '排序方式', [
            ['win_rate', '胜率优先'],
            ['appearance', '登场率优先'],
            ['delta_win', '版本涨幅优先'],
          ])}
          ${viewSwitch}
        </div>
      </div>
      <div class="panel-subbar">
        <span>共 ${filtered.length} 位英雄${state.role ? ` · ${heroRoles[state.role]}` : ''}</span>
        <details>
          <summary>梯队与环比口径</summary>
          <p>按全榜胜率名次划档：前 10% 为 S 级，至前 30% 为 A 级，至前 65% 为 B 级，其余为 C 级。<br>${earlier ? `环比升降对比上期样本（${patchLabel(earlier.patch)}，截至 ${time(earlier.snapshot_at)}），单位为百分点。` : '上期样本暂未就绪。'}</p>
        </details>
      </div>
      ${
        filtered.length
          ? heroView === 'tier'
            ? renderTierWall(filtered)
            : `<div class="table-wrap"><table class="hero-table">
                <thead>
                  <tr>
                    <th scope="col">排名</th>
                    <th scope="col">英雄</th>
                    <th scope="col">梯队</th>
                    <th scope="col" class="${state.sort === 'win_rate' ? 'rate-active' : ''}">胜率</th>
                    <th scope="col" class="${state.sort === 'appearance' ? 'rate-active' : ''}">登场率</th>
                    <th scope="col" class="hero-core-column">核心出装</th>
                    <th scope="col">操作</th>
                  </tr>
                </thead>
                <tbody data-page-items>${pageRows(filtered, renderRow)}</tbody>
              </table></div>`
          : empty('没有找到匹配的英雄，试试输入拼音首字母或外号。')
      }
    </div>
    ${heroView === 'table' ? pageEnd(filtered.length) : ''}
  </section>`;
}

// ==================== HERO DETAIL VIEW (#hero/:id) ====================
function itemInline(current, id, name) {
  const row = current.item_metadata?.[String(id)];
  return `<span>${picture(row?.icon, 'gear-icon')}<span>${esc(name ?? row?.name ?? id)}</span></span>`;
}

const withWinRate = (rows) =>
  rows.map((row) => ({ ...row, win_rate: row.wins / row.games })).sort(sortBy('win_rate'));

function loadoutList(entries, current) {
  return `<ol class="build-items">${entries
    .map(
      ({ id, label }) =>
        `<li>${itemInline(current, id)}<span class="build-slot-tag${label.includes('联动') ? ' is-featured' : ''}">${esc(label)}</span></li>`,
    )
    .join('')}</ol>${needsTearStack(entries) ? '<p class="fine">提示：多件女神泪叠层装备需等前一件叠满后再购买。</p>' : ''}`;
}

function showHeroAugmentsTab(id, heroRow, current) {
  const rows = Object.entries(current.hero_augments?.[id] ?? {})
    .map(([aid, row]) => {
      const card = cardData(aid);
      const ref = current.augments?.[aid];
      return {
        ...row,
        win_rate: row.low_sample ? null : row.win_rate,
        id: String(aid),
        card,
        name: card?.name ?? ref?.name ?? aid,
        rarity: card?.rarity ?? rarityNames[ref?.rarity] ?? '',
        description: card?.description ?? '',
      };
    })
    .filter(
      (row) => (!state.rarity || state.rarity === row.rarity) && matchAugment(state.query, row) > 0,
    )
    .sort((a, b) => {
      if (state.query.trim()) {
        const diff = matchAugment(state.query, b) - matchAugment(state.query, a);
        if (diff) return diff;
      }
      return sortBy(state.sort)(a, b);
    });

  return `<div class="panel">
    <div class="panel-toolbar">
      ${rarityPills(state.rarity)}
      <div class="controls">
        ${searchInput('搜索海克斯', '搜海克斯 / 拼音首字母…')}
        ${selectControl('sort', '排序方式', [
          ['win_rate', '胜率优先'],
          ['pick', '登场率优先'],
        ])}
      </div>
    </div>
    <div class="panel-subbar">
      <span>${rows.length} 项海克斯样本</span>
      <details>
        <summary>统计口径</summary>
        <p>胜差 = 该英雄选此海克斯的胜率 − 该英雄全榜均值胜率（单位：百分点）。样本不足时隐藏胜率与胜差。</p>
      </details>
    </div>
    ${
      rows.length
        ? `<div class="table-wrap"><table class="augment-table">
            <thead>
              <tr>
                <th scope="col">海克斯</th>
                <th scope="col" class="${state.sort === 'win_rate' ? 'rate-active' : ''}">组合胜率</th>
                <th scope="col">胜差</th>
                <th scope="col" class="${state.sort === 'pick' ? 'rate-active' : ''}">持有率</th>
              </tr>
            </thead>
            <tbody data-page-items>${pageRows(rows, (row) => {
              const expanded = state.open.has(row.id);
              const delta = Number.isFinite(row.win_rate)
                ? (row.win_rate - heroRow.win_rate) * 100
                : null;
              const deltaClass = delta > 0 ? 'trend-up' : delta < 0 ? 'trend-down' : 'fine';
              const winCell = row.low_sample
                ? '<span class="sample-insufficient">样本不足</span>'
                : `<div class="rate-cell"><span class="rank-rate${state.sort === 'win_rate' ? ' rate-active' : ''}">${pct(row.win_rate)}</span>${winBar(row.win_rate)}</div>`;
              return `<tr>
                <td>
                  <button type="button" class="augment-row rarity-${rarityStyles[row.rarity] ?? 'unknown'}" data-action="expand" data-id="${row.id}" aria-expanded="${expanded}">
                    ${picture(row.card?.icon ?? catalog?.extraIcons?.[row.id], 'augment-icon')}
                    <span class="augment-row-name"><strong>${esc(row.name)}</strong>${rarityBadge(row.rarity)}</span>
                  </button>
                </td>
                <td>${winCell}</td>
                <td class="${deltaClass}" style="font-weight:700">${Number.isFinite(delta) ? `${delta > 0 ? '+' : ''}${delta.toFixed(2)}` : '—'}</td>
                <td><span class="rank-rate${state.sort === 'pick' ? ' rate-active' : ''}">${pct(row.pick)}</span></td>
              </tr>
              ${
                expanded
                  ? `<tr><td class="row-detail" colspan="4">
                      <p>${esc(row.description || '当前卡池暂无已解析说明。')}</p>
                      <div class="row-detail-links">
                        <button type="button" class="btn btn-cyan btn-sm" data-action="send-to-picker" data-hero="${id}" data-id="${row.id}">+ 加入该英雄三选一对比</button>
                        ${row.card ? `<a href="#augments/${row.id}">查看图鉴与联动详情 →</a>` : ''}
                      </div>
                    </td></tr>`
                  : ''
              }`;
            })}</tbody>
          </table></div>`
        : empty('当前筛选条件下暂无匹配海克斯。')
    }
  </div>${pageEnd(rows.length)}`;
}

function showHeroGearTab(id, current) {
  const builds = withWinRate(current.core_builds?.[id] ?? []);
  const items = current.item_recommendations?.[id] ?? [];
  const core = current.meta?.components?.core;
  const patch = core?.hero_overrides?.[id]?.patch ?? core?.reused_from?.patch ?? current.patch;
  const plans = (builds.length ? builds : [null]).map((build) => ({
    build,
    entries: completeLoadout(current, id, build?.items),
  }));
  const buildNote = builds.length
    ? `核心三件参考 ${patchLabel(patch)} 实战，鞋子和补位按 ${patchLabel(current.patch)} 持有数据补全。`
    : `出装按 ${patchLabel(current.patch)} 装备持有数据推荐。`;

  // Augment-specific gear
  const measured = current.hero_augment_items?.[id] ?? {};
  const measuredOptions = Object.entries(measured)
    .filter(([, row]) => row.items?.length)
    .map(([aid, row]) => ({ id: String(aid), card: cardData(aid), measured: row }));
  const gearOptions = [
    ...measuredOptions,
    ...Object.keys(current.hero_augments?.[id] ?? {})
      .flatMap((aid) => {
        const card = cardData(aid);
        const mapped = upgradeItems[card?.key]?.filter((itemId) => current.item_metadata?.[itemId]);
        return mapped?.length && !measured[aid]?.items?.length
          ? [{ id: String(aid), card, items: mapped }]
          : [];
      })
      .sort((a, b) => a.card.name.localeCompare(b.card.name, 'zh-CN')),
  ];
  const selectedGear =
    gearOptions.find((row) => row.id === state.gearAugment) ?? gearOptions[0] ?? null;

  let augmentGearHtml = '';
  if (!selectedGear) {
    augmentGearHtml = `<section class="gear-section"><h2>海克斯联动出装</h2>${empty('该英雄暂无可查的海克斯专属装备联动。')}</section>`;
  } else {
    const gName = (row) => row.card?.name ?? current.augments?.[row.id]?.name ?? row.id;
    const measuredItems = withWinRate(selectedGear.measured?.items ?? []);
    const featuredId = measuredItems[0]?.item ?? selectedGear.items?.[0];
    const bestCore = builds[0]?.items;
    const plan = completeLoadout(current, id, bestCore, {
      id: String(featuredId),
      first: measuredItems.length > 0,
    });
    augmentGearHtml = `<section class="gear-section">
      <div class="section-head">
        <h2>海克斯联动出装</h2>
        <select class="control" data-control="gearAugment" aria-label="选择联动海克斯">
          ${opts(
            gearOptions.map((row) => [row.id, gName(row)]),
            selectedGear.id,
          )}
        </select>
      </div>
      <article class="card">
        <div class="card-head">
          ${picture(selectedGear.card?.icon, 'augment-icon')}
          <div>
            <h3>${esc(gName(selectedGear))}</h3>
            ${rarityBadge(selectedGear.card?.rarity)}
          </div>
        </div>
        ${
          selectedGear.measured
            ? `<p class="fine">实战样本 · 拿到此海克斯后的首件传说装备统计</p>
               <div class="table-wrap"><table><thead><tr><th style="text-align:left">首件传说装备</th>${selectedGear.measured.show_winrate ? '<th>样本胜率</th>' : ''}<th>样本数</th></tr></thead><tbody>${measuredItems
                 .map(
                   (gear) =>
                     `<tr><td style="text-align:left"><div class="item-strip">${itemInline(current, String(gear.item), gear.name)}${gear.style && gear.style !== '不拆' ? `<small class="fine">${esc(gear.style)}</small>` : ''}</div></td>${selectedGear.measured.show_winrate ? `<td class="num-win" style="font-weight:700">${pct(gear.win_rate)}</td>` : ''}<td>${count(gear.games)}</td></tr>`,
                 )
                 .join('')}</tbody></table></div>`
            : `<p class="fine">机制强化 · 此海克斯会直接升级以下装备</p><div class="item-strip">${selectedGear.items.map((itemId) => itemInline(current, itemId)).join('')}</div>`
        }
        ${plan.length ? `<div class="synergy-build"><h3>这套联动六格参考</h3>${loadoutList(plan, current)}</div>` : ''}
      </article>
    </section>`;
  }

  return `<section class="gear-section">
    <h2>完整六格出装推荐</h2>
    <p class="results-meta">${buildNote}</p>
    ${
      plans.some(({ entries }) => entries.length)
        ? `<div class="grid">${plans
            .map(
              ({ build, entries }, idx) => `<article class="card build-card">
                <h3>${idx === 0 ? '★ 首推方案' : `备选方案 ${idx}`}</h3>
                ${loadoutList(entries, current)}
                ${build ? `<div class="build-rate"><small>核心三件胜率</small><strong class="num-win">${pct(build.win_rate)}</strong></div>` : '<p class="fine">按本版本装备持有数据推荐</p>'}
              </article>`,
            )
            .join('')}</div>`
        : empty('该英雄暂无足够的装备推荐样本。')
    }
    ${
      items.length
        ? `<div class="item-recommendations">
            <h3 style="margin-bottom:4px">${patchLabel(current.patch)} 单件高胜率成装</h3>
            <p class="results-meta">单件持有样本 ≥ 1,000 场且占合格样本 1% 以上。</p>
            <div class="grid">${items
              .map(
                (row) => `<article class="card"><div class="item-strip">${itemInline(current, String(row.item))}</div><div class="build-rate"><strong class="num-win">${pct(row.wins / row.games)}</strong><small>${count(row.games)} 场</small></div></article>`,
              )
              .join('')}</div>
          </div>`
        : ''
    }
  </section>${augmentGearHtml}`;
}

function showHero(id) {
  const current = activeStats();
  const heroMap = getHeroMap();
  const row = heroMap.get(String(id));
  if (!row) {
    return `<div class="back-bar"><a class="back" href="#heroes">← 返回英雄榜</a></div>
      <div class="detail-heading"><div class="detail-identity"><div><h1>英雄详情</h1><p class="detail-subtitle">等待当前版本对局样本或未找到该英雄。</p></div></div></div>`;
  }
  recordRecent(row.id);

  const fav = isFavorite(row.id);
  const drafted = inDraft(row.id);
  const roles = (row.roles ?? []).map((r) => heroRoles[r]).filter(Boolean).join(' · ');

  return `<div class="back-bar">
      <a class="back" href="#heroes">← 返回英雄榜</a>
      <span class="fine">胜率全榜第 ${row.winRank} 名</span>
    </div>
    <header class="detail-heading">
      <div class="detail-identity">
        ${picture(row.icon, 'detail-portrait', 'eager')}
        <div>
          <div class="detail-title-row">
            <h1>${esc(row.name)}</h1>
            ${tierBadge(row.tier, row.winRank)}
          </div>
          <p class="detail-subtitle">${esc(row.title)}${roles ? ` · ${roles}` : ''}</p>
        </div>
      </div>
      <div class="detail-right">
        <dl class="detail-metrics">
          <div><dt>胜率</dt><dd class="${row.win_rate >= 0.5 ? 'num-win' : ''}">${pct(row.win_rate)}</dd>${trendBadge(row.deltaWin)}</div>
          <div><dt>登场率</dt><dd>${pct(row.appearance)}</dd>${trendBadge(row.deltaApp)}</div>
        </dl>
        <div class="detail-cta">
          <a class="btn btn-primary" href="#helper/pick/${row.id}">⚡ 去三选一决策</a>
          <button type="button" class="btn btn-ghost" data-action="toggle-fav" data-id="${row.id}" aria-pressed="${fav}">${fav ? '★ 已收藏' : '☆ 收藏'}</button>
          <button type="button" class="btn btn-ghost" data-action="toggle-draft" data-id="${row.id}" aria-pressed="${drafted}">${drafted ? '✓ 已在对比' : '+ 加入对比'}</button>
        </div>
      </div>
    </header>
    <div class="segmented-switch" role="group" aria-label="英雄详情栏目">
      <button type="button" class="segment" data-action="tab" data-id="augments" aria-pressed="${state.tab === 'augments'}">海克斯排行</button>
      <button type="button" class="segment" data-action="tab" data-id="gear" aria-pressed="${state.tab === 'gear'}">装备联动</button>
    </div>
    <section class="panes">
      ${state.tab === 'gear' ? showHeroGearTab(row.id, current) : showHeroAugmentsTab(row.id, row, current)}
    </section>`;
}

// ==================== IN-GAME HELPER (#helper) ====================
function evaluateCandidate(heroId, heroRow, aid, ownedIds, current) {
  const aug = catalogAugment(aid);
  if (!aug) return null;
  const sample = current?.hero_augments?.[heroId]?.[aid] ?? null;
  const hasHeroWin = sample && !sample.low_sample && Number.isFinite(sample.win_rate);
  const globalWin = aug.stats?.win_rate ?? null;
  const effectiveWin = hasHeroWin ? sample.win_rate : globalWin;
  const delta = hasHeroWin && heroRow ? (sample.win_rate - heroRow.win_rate) * 100 : null;
  const synergies = findSynergiesWithOwned(aid, ownedIds, eligibleSynergyCard);

  // Scoring rule: Hero win rate primary + verified synergy bonus (+1.5%) - small reliability discount for low-sample fallback (-2.5%)
  let score = Number.isFinite(effectiveWin) ? effectiveWin : 0;
  if (!hasHeroWin) score -= 0.025;
  if (synergies.length) score += 0.015 * Math.min(synergies.length, 2);

  return {
    id: String(aid),
    aug,
    sample,
    hasHeroWin,
    heroWin: hasHeroWin ? sample.win_rate : null,
    globalWin,
    effectiveWin,
    delta,
    pick: sample?.pick ?? aug.stats?.appearance ?? null,
    synergies,
    score,
  };
}

function pickerRecommendationReason(evalItem, isWinner) {
  const parts = [];
  if (evalItem.hasHeroWin) {
    const deltaStr =
      Number.isFinite(evalItem.delta) && evalItem.delta !== 0
        ? `（较均值 ${evalItem.delta > 0 ? '+' : ''}${evalItem.delta.toFixed(2)}%）`
        : '';
    parts.push(isWinner ? `组合胜率领先 ${pct(evalItem.heroWin)}${deltaStr}` : `组合胜率 ${pct(evalItem.heroWin)}${deltaStr}`);
  } else if (Number.isFinite(evalItem.globalWin)) {
    parts.push(`该英雄样本偏少，参考全英雄胜率 ${pct(evalItem.globalWin)}`);
  } else {
    parts.push('暂无足够对局胜率统计，建议结合机制与阵容判断');
  }

  if (evalItem.synergies.length) {
    const names = evalItem.synergies.map((s) => `【${s.card.name}】`).join('、');
    parts.push(`与本局已选 ${names} 形成强联动`);
  }
  return parts.join('；') + '。';
}

function renderPickerLinkedBuild(heroId, bestAid, current) {
  if (!heroId || !bestAid || !current) return '';
  const measured = current.hero_augment_items?.[heroId]?.[bestAid];
  const card = cardData(bestAid);
  const upgradeMapped = upgradeItems[card?.key]?.filter((iid) => current.item_metadata?.[iid]);
  const measuredItems = withWinRate(measured?.items ?? []);
  const featuredId = measuredItems[0]?.item ?? upgradeMapped?.[0] ?? null;
  const bestCore = withWinRate(current.core_builds?.[heroId] ?? [])[0]?.items;
  const plan = completeLoadout(
    current,
    heroId,
    bestCore,
    featuredId ? { id: String(featuredId), first: measuredItems.length > 0 } : null,
  );
  if (!plan.length) return '';

  return `<section class="card" style="margin-top:6px">
    <div class="section-head" style="margin-bottom:0">
      <div>
        <h3>${featuredId ? `★ 选【${esc(card?.name ?? bestAid)}】联动六格出装` : '该英雄当前版本核心六格出装'}</h3>
        <p class="fine">${featuredId ? '已结合该海克斯的联动/首件数据与当前版本补位推荐' : '该海克斯无特殊装备绑定，按本版本最高胜率核心三件补全'}</p>
      </div>
      <a class="btn btn-ghost btn-sm" href="#hero/${heroId}">查看全部出装 →</a>
    </div>
    <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(220px,1fr))">
      ${plan
        .map(
          ({ id: itemId, label }) => `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;border-radius:9px;background:rgba(7,11,20,0.6);border:1px solid var(--line)">
            <span style="display:inline-flex;align-items:center;gap:8px;font-size:0.86rem;font-weight:600">${itemInline(current, itemId)}</span>
            <span class="build-slot-tag${label.includes('联动') ? ' is-featured' : ''}">${esc(label)}</span>
          </div>`,
        )
        .join('')}
    </div>
  </section>`;
}

function showHelperPick(current, heroMap) {
  const picker = getPicker();
  const hero = picker.heroId ? heroMap.get(picker.heroId) : null;

  // Quick hero switcher dropdown results
  const heroMatches = state.pickerHeroQuery.trim()
    ? [...heroMap.values()]
        .map((h) => ({ h, s: matchHero(state.pickerHeroQuery, h) }))
        .filter((x) => x.s > 0)
        .sort((a, b) => b.s - a.s || a.h.winRank - b.h.winRank)
        .slice(0, 8)
    : [];

  // Suggested quick heroes when none chosen
  const quickHeroIds = [...new Set([...getRecent(), ...getFavorites()])].slice(0, 8);
  const quickHeroes = quickHeroIds.map((id) => heroMap.get(id)).filter(Boolean);
  const fallbackTop = quickHeroes.length
    ? quickHeroes
    : [...heroMap.values()].slice(0, 8);

  const heroBar = `<div class="picker-hero-bar">
    ${
      hero
        ? `<div class="picker-hero-selected">
            ${picture(hero.icon, '', 'eager')}
            <div>
              <div class="detail-title-row">
                <strong>${esc(hero.name)}</strong>
                ${tierBadge(hero.tier, hero.winRank)}
                <span class="fine">均值胜率 ${pct(hero.win_rate)}</span>
              </div>
              <div style="margin-top:4px;display:flex;gap:10px;align-items:center">
                <a href="#hero/${hero.id}" style="font-size:0.8rem">查看英雄全部海克斯 →</a>
              </div>
            </div>
          </div>`
        : `<div>
            <strong>先选择本局使用的英雄</strong>
            <p class="fine">选定后自动按该英雄国服样本计算「三选一」胜率与联动出装</p>
          </div>`
    }
    <div class="picker-hero-search-wrap">
      <input
        class="control"
        type="search"
        data-control="pickerHeroQuery"
        placeholder="${hero ? '切换英雄（支持拼音/外号）…' : '搜本局英雄（如 js / vn / 瞎子）…'}"
        value="${esc(state.pickerHeroQuery)}"
        aria-label="搜索并切换本局英雄"
      >
      ${
        heroMatches.length
          ? `<div class="inline-dropdown">${heroMatches
              .map(
                ({ h }) => `<button type="button" class="dropdown-item" data-action="picker-set-hero" data-id="${h.id}">
                  ${picture(h.icon, '', 'eager')}
                  <span class="dropdown-item-meta"><strong>${esc(h.name)}</strong><small>${esc(h.title)}</small></span>
                  ${tierBadge(h.tier, h.winRank)}
                  <span class="dropdown-item-stat">${pct(h.win_rate)}</span>
                </button>`,
              )
              .join('')}</div>`
          : ''
      }
    </div>
  </div>`;

  if (!hero) {
    return `${heroBar}
      <div class="card">
        <h3>${quickHeroes.length ? '快速选用（最近 / 收藏）' : '热门强势英雄快选'}</h3>
        <div class="tier-grid" style="margin-top:4px">
          ${fallbackTop
            .map(
              (h) => `<button type="button" class="tier-hero-card" data-action="picker-set-hero" data-id="${h.id}">
                ${picture(h.icon, '', 'lazy')}
                <strong>${esc(h.name)}</strong>
                <span class="tier-wr">${pct(h.win_rate)}</span>
              </button>`,
            )
            .join('')}
        </div>
      </div>`;
  }

  // Owned augments bar
  const ownedCards = picker.owned.map((aid) => catalogAugment(aid)).filter(Boolean);
  const ownedBar = `<div class="owned-bar">
    <span class="owned-label">◆ 本局已选 (${ownedCards.length}/4)</span>
    <div class="owned-list">
      ${
        ownedCards.length
          ? ownedCards
              .map(
                (c) => `<span class="owned-chip rarity-${rarityStyles[c.rarity] ?? 'unknown'}">
                  ${picture(c.icon, '', 'eager')}
                  <span>${esc(c.name)}</span>
                  <button type="button" data-action="picker-remove-owned" data-id="${c.id}" aria-label="移除 ${esc(c.name)}">×</button>
                </span>`,
              )
              .join('')
          : '<span class="fine">选完一轮后点卡片上的「锁定为已选」，下一轮会自动高亮联动海克斯</span>'
      }
    </div>
    ${
      ownedCards.length || picker.slots.some(Boolean)
        ? '<button type="button" class="btn btn-ghost btn-sm" data-action="picker-reset">新一局重置</button>'
        : ''
    }
  </div>`;

  // All selectable augments for this hero
  const allAugIds = new Set([
    ...Object.keys(catalog?.augments ?? {}),
    ...Object.keys(current?.hero_augments?.[hero.id] ?? {}),
  ]);
  const augPool = [...allAugIds]
    .map(catalogAugment)
    .filter((a) => a && (!picker.rarity || a.rarity === picker.rarity));

  const augMatches = state.pickerAugQuery.trim()
    ? augPool
        .map((a) => ({ a, s: matchAugment(state.pickerAugQuery, a) }))
        .filter((x) => x.s > 0)
        .sort((x, y) => {
          if (y.s !== x.s) return y.s - x.s;
          const xw = current?.hero_augments?.[hero.id]?.[x.a.id]?.win_rate ?? x.a.stats?.win_rate ?? 0;
          const yw = current?.hero_augments?.[hero.id]?.[y.a.id]?.win_rate ?? y.a.stats?.win_rate ?? 0;
          return yw - xw;
        })
        .slice(0, 10)
    : [];

  const activeSlot = Math.min(state.pickerActiveSlot, picker.slots.length - 1);

  const inputBar = `<div class="picker-input-bar">
    ${rarityPills(picker.rarity, 'picker-rarity')}
    <div class="picker-search-box">
      <input
        class="control"
        type="search"
        data-control="pickerAugQuery"
        placeholder="输入海克斯名或拼音首字母（如 zg / 珠光 / 歌利亚），选中填入第 ${activeSlot + 1} 槽…"
        value="${esc(state.pickerAugQuery)}"
        aria-label="搜索候选海克斯"
      >
      ${
        augMatches.length
          ? `<div class="inline-dropdown">${augMatches
              .map(({ a }) => {
                const sample = current?.hero_augments?.[hero.id]?.[a.id];
                const hasWin = sample && !sample.low_sample && Number.isFinite(sample.win_rate);
                const syn = findSynergiesWithOwned(a.id, picker.owned, eligibleSynergyCard);
                return `<button type="button" class="dropdown-item" data-action="picker-fill-slot" data-id="${a.id}">
                  ${picture(a.icon, '', 'eager')}
                  <span class="dropdown-item-meta">
                    <strong>${esc(a.name)} ${rarityBadge(a.rarity)}${syn.length ? ' <span style="color:var(--cyan-bright);font-size:0.72rem">⚡ 联动</span>' : ''}</strong>
                    <small>${esc((a.description || '').slice(0, 42))}</small>
                  </span>
                  <span class="dropdown-item-stat">${hasWin ? pct(sample.win_rate) : a.stats?.win_rate ? `全 ${pct(a.stats.win_rate)}` : '—'}</span>
                </button>`;
              })
              .join('')}</div>`
          : ''
      }
    </div>
    <div class="controls">
      <button type="button" class="btn btn-ghost btn-sm" data-action="picker-toggle-fourth">${picker.slots.length === 4 ? '收起第 4 槽' : '+ 重随第 4 槽'}</button>
      ${picker.slots.some(Boolean) ? '<button type="button" class="btn btn-ghost btn-sm" data-action="picker-clear-slots">清空本轮</button>' : ''}
    </div>
  </div>`;

  // Evaluate filled slots & find winner
  const evaluated = picker.slots.map((aid) =>
    aid ? evaluateCandidate(hero.id, hero, aid, picker.owned, current) : null,
  );
  const rankedFilled = evaluated
    .filter(Boolean)
    .sort((a, b) => b.score - a.score);
  const winnerId = rankedFilled.length >= 2 ? rankedFilled[0].id : rankedFilled[0]?.id ?? null;
  const secondId = rankedFilled.length >= 2 ? rankedFilled[1].id : null;

  const slotsHtml = `<div class="picker-slots${picker.slots.length === 4 ? ' has-four' : ''}">
    ${picker.slots
      .map((aid, idx) => {
        const item = evaluated[idx];
        const isActive = idx === activeSlot;
        if (!item) {
          return `<div class="slot-card is-empty${isActive ? ' is-active-slot' : ''}" data-action="picker-select-slot" data-id="${idx}" tabindex="0" role="button">
            <div class="slot-empty-icon">+</div>
            <strong>候选槽位 ${idx + 1}${idx === 3 ? '（重随）' : ''}</strong>
            <p class="fine">${isActive ? '当前激活：在上方输入名称或拼音填入' : '点击激活此槽位'}</p>
          </div>`;
        }
        const isWinner = rankedFilled.length >= 1 && item.id === winnerId;
        const isSecond = rankedFilled.length >= 2 && item.id === secondId;
        const deltaText = Number.isFinite(item.delta)
          ? `${item.delta > 0 ? '+' : ''}${item.delta.toFixed(2)}%`
          : '—';
        const deltaClass = item.delta > 0 ? 'trend-up' : item.delta < 0 ? 'trend-down' : '';

        return `<article class="slot-card${isWinner ? ' is-winner' : ''}${isActive ? ' is-active-slot' : ''}">
          <div class="slot-top-bar">
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
              ${
                isWinner
                  ? '<span class="verdict-badge is-best">★ 推荐首选</span>'
                  : isSecond
                    ? '<span class="verdict-badge is-second">备选次优</span>'
                    : `<span class="fine">槽位 ${idx + 1}</span>`
              }
              ${!item.hasHeroWin ? '<span class="verdict-badge is-low">样本偏少</span>' : ''}
            </div>
            <button type="button" class="icon-btn" data-action="picker-clear-one" data-id="${idx}" title="移出此槽">×</button>
          </div>

          <div class="card-head">
            ${picture(item.aug.icon, 'augment-icon', 'eager')}
            <div>
              <h3><a href="#augments/${item.id}" style="color:inherit;text-decoration:none">${esc(item.aug.name)}</a></h3>
              <div style="margin-top:3px">${rarityBadge(item.aug.rarity)}</div>
            </div>
          </div>

          <div class="slot-metrics">
            <div>
              <small>${item.hasHeroWin ? '组合胜率' : '全英雄胜率'}</small>
              <strong class="${(item.effectiveWin ?? 0) >= 0.5 ? 'num-win' : ''}">${pct(item.effectiveWin)}</strong>
            </div>
            <div>
              <small>相对胜差</small>
              <strong class="${deltaClass}">${deltaText}</strong>
            </div>
            <div>
              <small>${item.sample ? '英雄持有' : '全榜登场'}</small>
              <strong>${pct(item.pick)}</strong>
            </div>
          </div>

          ${
            item.synergies.length
              ? `<div class="synergy-callout">
                  <strong>⚡ 已选强联动：${item.synergies.map((s) => esc(s.card.name)).join(' + ')}</strong>
                  <span>${esc(item.synergies[0].reason)}</span>
                </div>`
              : ''
          }

          <p class="slot-reason">${esc(pickerRecommendationReason(item, isWinner))}</p>
          <p class="fine" style="display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden">${esc(item.aug.description || '')}</p>

          <div class="slot-actions">
            <button type="button" class="btn ${isWinner ? 'btn-primary' : 'btn-cyan'} btn-sm" data-action="picker-lock" data-id="${item.id}">锁定为已选</button>
            <button type="button" class="btn btn-ghost btn-sm" data-action="picker-select-slot" data-id="${idx}">替换</button>
          </div>
        </article>`;
      })
      .join('')}
  </div>`;

  // Quick-pick top high-winrate augments for this hero when slots are empty (great for quick testing & learning!)
  const heroTopAugs = !picker.slots.some(Boolean)
    ? Object.entries(current?.hero_augments?.[hero.id] ?? {})
        .filter(([, row]) => !row.low_sample && Number.isFinite(row.win_rate))
        .map(([aid, row]) => ({ aid, row, card: catalogAugment(aid) }))
        .filter((x) => x.card && (!picker.rarity || x.card.rarity === picker.rarity))
        .sort((a, b) => b.row.win_rate - a.row.win_rate)
        .slice(0, 6)
    : [];

  const quickFillHint = heroTopAugs.length
    ? `<div class="card">
        <div class="section-head" style="margin-bottom:0">
          <h3>${esc(hero.name)} 当前高胜率海克斯参考（点击可快速填入对比）</h3>
          <span class="fine">${picker.rarity || '全稀有度'} Top ${heroTopAugs.length}</span>
        </div>
        <div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(220px,1fr))">
          ${heroTopAugs
            .map(
              ({ aid, row, card }) => `<button type="button" class="dropdown-item" style="border:1px solid var(--line);background:rgba(7,11,20,0.55)" data-action="picker-fill-slot" data-id="${aid}">
                ${picture(card.icon, '', 'lazy')}
                <span class="dropdown-item-meta"><strong>${esc(card.name)}</strong><small>${rarityBadge(card.rarity)}</small></span>
                <span class="dropdown-item-stat">${pct(row.win_rate)}</span>
              </button>`,
            )
            .join('')}
        </div>
      </div>`
    : '';

  return `${heroBar}${ownedBar}${inputBar}${slotsHtml}${quickFillHint}${renderPickerLinkedBuild(hero.id, winnerId, current)}`;
}

function showHelperDraft(current, heroMap) {
  const draftIds = getDraft();
  const heroes = draftIds.map((id) => heroMap.get(id)).filter(Boolean);
  const bestId = heroes.length
    ? [...heroes].sort((a, b) => b.win_rate - a.win_rate)[0].id
    : null;

  const draftMatches = state.draftQuery.trim()
    ? [...heroMap.values()]
        .filter((h) => !draftIds.includes(h.id))
        .map((h) => ({ h, s: matchHero(state.draftQuery, h) }))
        .filter((x) => x.s > 0)
        .sort((a, b) => b.s - a.s || a.h.winRank - b.h.winRank)
        .slice(0, 8)
    : [];

  const addBar = `<div class="draft-add-bar">
    <div class="picker-hero-search-wrap" style="max-width:420px">
      <input
        class="control"
        type="search"
        data-control="draftQuery"
        placeholder="添加大乱斗备选英雄（最多 5 位，支持拼音/外号）…"
        value="${esc(state.draftQuery)}"
        ${draftIds.length >= 5 ? 'disabled' : ''}
        aria-label="添加候选英雄对比"
      >
      ${
        draftMatches.length
          ? `<div class="inline-dropdown">${draftMatches
              .map(
                ({ h }) => `<button type="button" class="dropdown-item" data-action="draft-add" data-id="${h.id}">
                  ${picture(h.icon, '', 'eager')}
                  <span class="dropdown-item-meta"><strong>${esc(h.name)}</strong><small>${esc(h.title)}</small></span>
                  ${tierBadge(h.tier, h.winRank)}
                  <span class="dropdown-item-stat">${pct(h.win_rate)}</span>
                </button>`,
              )
              .join('')}</div>`
          : ''
      }
    </div>
    <div class="controls">
      <span class="fine">已选 ${heroes.length} / 5 位</span>
      ${heroes.length ? '<button type="button" class="btn btn-ghost btn-sm" data-action="draft-clear">清空对比</button>' : ''}
    </div>
  </div>`;

  if (!heroes.length) {
    const samplePicks = [...heroMap.values()].slice(0, 8);
    return `${addBar}
      <div class="card">
        <h3>大乱斗选人备选池对比</h3>
        <p class="fine">摇完骰子纠结拿哪个英雄？从上方搜索添加 2~5 位候选英雄（或在英雄榜点击 VS 按钮），一屏对比梯队、胜率、版本升降和核心高胜率海克斯。</p>
        <div class="tier-grid" style="margin-top:6px">
          ${samplePicks
            .map(
              (h) => `<button type="button" class="tier-hero-card" data-action="draft-add" data-id="${h.id}">
                ${picture(h.icon, '', 'lazy')}
                <strong>${esc(h.name)}</strong>
                <span class="tier-wr">${pct(h.win_rate)}</span>
              </button>`,
            )
            .join('')}
        </div>
      </div>`;
  }

  const ordered = [...heroes].sort((a, b) => b.win_rate - a.win_rate);
  return `${addBar}
    <div class="draft-grid">
      ${ordered
        .map((h) => {
          const isBest = heroes.length >= 2 && h.id === bestId;
          const roles = (h.roles ?? []).map((r) => heroRoles[r]).filter(Boolean).join(' · ');
          const topAugs = Object.entries(current?.hero_augments?.[h.id] ?? {})
            .filter(([, row]) => !row.low_sample && Number.isFinite(row.win_rate))
            .map(([aid, row]) => ({ aid, row, card: catalogAugment(aid) }))
            .filter((x) => x.card)
            .sort((a, b) => b.row.win_rate - a.row.win_rate)
            .slice(0, 3);

          return `<article class="draft-card${isBest ? ' is-winner' : ''}">
            <div class="slot-top-bar">
              ${isBest ? '<span class="verdict-badge is-best">★ 推荐拿取</span>' : `<span class="fine">全榜 #${h.winRank}</span>`}
              <button type="button" class="icon-btn" data-action="draft-remove" data-id="${h.id}" title="移出对比">×</button>
            </div>
            <div class="card-head">
              ${picture(h.icon, 'portrait', 'eager')}
              <div>
                <div class="detail-title-row">
                  <h3>${esc(h.name)}</h3>
                  ${tierBadge(h.tier, h.winRank)}
                </div>
                <small class="fine">${roles || h.title}</small>
              </div>
            </div>
            <div class="slot-metrics" style="grid-template-columns:repeat(2,minmax(0,1fr))">
              <div>
                <small>国服胜率</small>
                <strong class="${h.win_rate >= 0.5 ? 'num-win' : ''}">${pct(h.win_rate)}</strong>
                ${trendBadge(h.deltaWin)}
              </div>
              <div>
                <small>登场率</small>
                <strong>${pct(h.appearance)}</strong>
                ${trendBadge(h.deltaApp)}
              </div>
            </div>
            <div class="draft-top-augs">
              <small class="fine" style="font-weight:700;color:var(--gold)">核心高胜率海克斯</small>
              ${
                topAugs.length
                  ? topAugs
                      .map(
                        ({ row, card }) => `<div class="draft-aug-mini">
                          ${picture(card.icon, '', 'lazy')}
                          <span>${esc(card.name)}</span>
                          <strong>${pct(row.win_rate)}</strong>
                        </div>`,
                      )
                      .join('')
                  : '<small class="fine">暂无足够样本</small>'
              }
            </div>
            <div class="slot-actions">
              <a class="btn ${isBest ? 'btn-primary' : 'btn-cyan'} btn-sm" href="#helper/pick/${h.id}">三选一决策</a>
              <a class="btn btn-ghost btn-sm" href="#hero/${h.id}">详情</a>
            </div>
          </article>`;
        })
        .join('')}
    </div>`;
}

function buildGodCombos(current) {
  const heroMap = getHeroMap();
  const list = [];
  for (const [heroId, augMap] of Object.entries(current.hero_augments || {})) {
    const hero = heroMap.get(String(heroId));
    if (!hero || !Number.isFinite(hero.win_rate)) continue;
    for (const [aid, row] of Object.entries(augMap || {})) {
      if (row.low_sample || !Number.isFinite(row.win_rate) || (row.games || 0) < 3000) continue;
      const aug = catalogAugment(aid);
      if (!aug) continue;
      const delta = (row.win_rate - hero.win_rate) * 100;
      const measured = current.hero_augment_items?.[heroId]?.[aid]?.items || [];
      const topItemRow = [...measured]
        .filter((x) => x.games >= 1000 && !x.low_sample)
        .sort((a, b) => b.wins / b.games - a.wins / a.games)[0];
      const topItem = topItemRow ? current.item_metadata?.[String(topItemRow.item)] : null;
      list.push({
        hero,
        aug,
        winRate: row.win_rate,
        delta,
        pick: row.pick,
        games: row.games,
        topItem,
      });
    }
  }
  return list;
}

function showCombosGods(current) {
  const allCombos = buildGodCombos(current);
  const filtered = allCombos
    .filter(
      (c) =>
        (!state.comboRarity || c.aug.rarity === state.comboRarity) &&
        (!state.comboRole || c.hero.roles?.includes(state.comboRole)),
    )
    .sort((a, b) =>
      state.comboSort === 'win_rate'
        ? b.winRate - a.winRate || b.delta - a.delta
        : b.delta - a.delta || b.winRate - a.winRate,
    )
    .slice(0, 30);

  return `
    <div class="combo-filter-bar">
      <div class="pill-group" role="group" aria-label="排序维度">
        <button type="button" class="pill" data-action="combo-sort" data-id="delta" aria-pressed="${state.comboSort === 'delta'}">胜差优先</button>
        <button type="button" class="pill" data-action="combo-sort" data-id="win_rate" aria-pressed="${state.comboSort === 'win_rate'}">组合胜率优先</button>
      </div>
      <div class="pill-group" role="group" aria-label="海克斯稀有度">
        ${['', '棱彩', '黄金', '白银']
          .map(
            (r) =>
              `<button type="button" class="pill" data-action="combo-rarity" data-id="${r}" aria-pressed="${state.comboRarity === r}">${r || '全部稀有度'}</button>`,
          )
          .join('')}
      </div>
      <div class="pill-group" role="group" aria-label="英雄职业">
        ${[['', '全职业'], ...Object.entries(heroRoles)]
          .map(
            ([id, label]) =>
              `<button type="button" class="pill" data-action="combo-role" data-id="${id}" aria-pressed="${state.comboRole === id}">${label}</button>`,
          )
          .join('')}
      </div>
    </div>

    <div class="god-combo-grid">
      ${
        filtered.length
          ? filtered
              .map((c, i) => {
                const featured = i < 3;
                const splash = featured && c.hero.alias
                  ? `https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${encodeURIComponent(c.hero.alias)}_0.jpg`
                  : '';
                const signClass = c.delta >= 0 ? 'num-win' : 'num-loss';
                return `<a class="god-combo-card rarity-${rarityStyles[c.aug.rarity] ?? 'unknown'}${featured ? ' is-featured' : ''}" href="#hero/${c.hero.id}">
                  ${splash ? picture(splash, 'god-splash', 'eager') : ''}
                  <span class="god-rank">TOP ${i + 1} · ${esc(c.aug.rarity)}${featured ? '神级质变' : ''}</span>
                  <div class="god-pair-row">
                    <div class="god-entity">${picture(c.hero.icon, 'god-hero-img')}<strong>${esc(c.hero.name)}</strong></div>
                    <span class="god-connector" aria-hidden="true"></span>
                    <div class="god-entity">${augmentEmblem(c.aug)}<strong>${esc(c.aug.name)}</strong></div>
                  </div>
                  <div class="god-combo-foot">
                    <div class="god-delta ${signClass}">${c.delta > 0 ? '+' : ''}${c.delta.toFixed(2)}% <small>胜差</small></div>
                    <dl class="god-stat">
                      <div><dt>胜率跃迁</dt><dd>${pct(c.hero.win_rate)} → <strong>${pct(c.winRate)}</strong></dd></div>
                      <div><dt>样本</dt><dd>${count(c.games)} 场</dd></div>
                      ${Number.isFinite(c.pick) ? `<div><dt>持有率</dt><dd>${pct(c.pick)}</dd></div>` : ''}
                    </dl>
                    ${c.topItem ? `<span class="god-item-hint">${picture(c.topItem.icon, 'god-item-img')}搭 ${esc(c.topItem.name)}</span>` : ''}
                  </div>
                </a>`;
              })
              .join('')
          : empty('当前筛选条件下暂无达标大样本组合，试试放宽职业或稀有度。')
      }
    </div>`;
}

function showCombosRedBlack(current) {
  const heroes = getAllRankedHeroes();
  const withDelta = heroes.filter((h) => Number.isFinite(h.deltaWin));
  const risers = [...withDelta].sort((a, b) => b.deltaWin - a.deltaWin).slice(0, 10);
  const fallers = [...withDelta].sort((a, b) => a.deltaWin - b.deltaWin).slice(0, 10);

  const augList = Object.keys(catalog?.augments || {})
    .map(catalogAugment)
    .filter(
      (a) =>
        a &&
        a.stats &&
        (a.stats.games || 0) >= 20000 &&
        Number.isFinite(a.stats.win_rate) &&
        (!state.trapRarity || a.rarity === state.trapRarity),
    );
  const topAugs = [...augList].sort((a, b) => b.stats.win_rate - a.stats.win_rate).slice(0, 8);
  const trapAugs = [...augList].sort((a, b) => a.stats.win_rate - b.stats.win_rate).slice(0, 8);

  const renderHeroMoveList = (rows, isRise) =>
    rows
      .map((h, i) => {
        const dPct = (h.deltaWin * 100).toFixed(2);
        return `<a class="rb-row" href="#hero/${h.id}">
          <span class="rb-rank">${i + 1}</span>
          ${picture(h.icon, 'rb-avatar', 'lazy')}
          <span class="rb-info">
            <strong>${esc(h.name)} ${tierBadge(h.tier, h.winRank)}</strong>
            <small>当前胜率 ${pct(h.win_rate)} · 登场 ${pct(h.appearance)}</small>
          </span>
          <strong class="${isRise ? 'num-win' : 'num-loss'} rb-delta">${isRise ? '+' : ''}${dPct}%</strong>
        </a>`;
      })
      .join('');

  const renderAugRankList = (rows, isGood) =>
    rows
      .map((a, i) => {
        const rCls = rarityStyles[a.rarity] || 'silver';
        return `<a class="rb-row" href="#augments/${a.id}">
          <span class="rb-rank">${i + 1}</span>
          ${picture(a.icon, `rb-avatar aug-tone-${rCls}`, 'lazy')}
          <span class="rb-info">
            <strong>${esc(a.name)} ${rarityBadge(a.rarity)}</strong>
            <small>全服 ${count(a.stats.games)} 人次样本</small>
          </span>
          <strong class="${isGood ? 'num-win' : 'num-loss'} rb-delta">${pct(a.stats.win_rate)}</strong>
        </a>`;
      })
      .join('');

  return `
    <div class="rb-section-grid">
      <div class="rb-panel is-red">
        <div class="rb-panel-head">
          <div>
            <h3>版本飙升红榜 Top 10</h3>
            <p class="fine">对比上期常规样本胜率涨幅最大，吃满当前版本红利</p>
          </div>
          <span class="rb-tag is-rise">红榜推荐</span>
        </div>
        <div class="rb-list">${risers.length ? renderHeroMoveList(risers, true) : empty('暂无上期对比数据')}</div>
      </div>

      <div class="rb-panel is-black">
        <div class="rb-panel-head">
          <div>
            <h3>版本暴跌黑榜 Top 10</h3>
            <p class="fine">对比上期胜率跌幅最大，备选池遇到建议慎选或换人</p>
          </div>
          <span class="rb-tag is-fall">黑榜预警</span>
        </div>
        <div class="rb-list">${fallers.length ? renderHeroMoveList(fallers, false) : empty('暂无上期对比数据')}</div>
      </div>
    </div>

    <div class="combo-filter-bar" style="margin-top:6px">
      <strong style="font-size:0.9rem;color:var(--text-soft)">全服通用海克斯红黑榜筛选：</strong>
      <div class="pill-group">
        ${['', '棱彩', '黄金', '白银']
          .map(
            (r) =>
              `<button type="button" class="pill" data-action="trap-rarity" data-id="${r}" aria-pressed="${state.trapRarity === r}">${r || '全部稀有度'}</button>`,
          )
          .join('')}
      </div>
    </div>

    <div class="rb-section-grid">
      <div class="rb-panel is-red">
        <div class="rb-panel-head">
          <div>
            <h3>全服万金油神卡 Top 8</h3>
            <p class="fine">跨英雄泛用胜率最高的强势海克斯，不知道选啥时无脑拿</p>
          </div>
          <span class="rb-tag is-rise">高胜率</span>
        </div>
        <div class="rb-list">${renderAugRankList(topAugs, true)}</div>
      </div>

      <div class="rb-panel is-black">
        <div class="rb-panel-head">
          <div>
            <h3>全服避坑陷阱海克斯 Top 8</h3>
            <p class="fine">大样本下全服胜率垫底，看着爽但实际容易掉胜率</p>
          </div>
          <span class="rb-tag is-fall">慎选避坑</span>
        </div>
        <div class="rb-list">${renderAugRankList(trapAugs, false)}</div>
      </div>
    </div>`;
}

function showCombosArchetypes(current) {
  const active =
    SYNERGY_ARCHETYPES.find((a) => a.id === state.archetype) ?? SYNERGY_ARCHETYPES[0];
  const pairList = archetypePairs(active, eligibleSynergyCard);

  // Auto-derive top 6 fitting heroes for this archetype from its included augments
  const archAugIds = new Set();
  for (const p of pairList) {
    archAugIds.add(String(p.a.id));
    archAugIds.add(String(p.b.id));
  }
  const heroMap = getHeroMap();
  const heroScores = [];
  for (const [hid, augMap] of Object.entries(current.hero_augments || {})) {
    const hero = heroMap.get(String(hid));
    if (!hero) continue;
    let hits = 0;
    let scoreSum = 0;
    let bestWr = 0;
    for (const aid of archAugIds) {
      const r = augMap[aid];
      if (!r || r.low_sample || !Number.isFinite(r.win_rate)) continue;
      hits += 1;
      scoreSum += (r.win_rate - hero.win_rate) * 100 + r.pick * 35;
      if (r.win_rate > bestWr) bestWr = r.win_rate;
    }
    if (hits >= 2) {
      heroScores.push({ hero, hits, score: scoreSum / hits + hits * 0.8, bestWr });
    }
  }
  const topArchetypeHeroes = heroScores.sort((a, b) => b.score - a.score).slice(0, 6);

  return `
    <div class="archetype-bar" role="tablist" aria-label="七大强联动流派">
      ${SYNERGY_ARCHETYPES.map(
        (arch) =>
          `<button type="button" class="pill" data-action="select-archetype" data-id="${arch.id}" aria-pressed="${arch.id === active.id}">${esc(arch.name)}</button>`,
      ).join('')}
    </div>

    <div class="archetype-hero-banner">
      <div>
        <h2>${esc(active.name)}</h2>
        <p class="fine">${esc(active.tagline)} · 当前版本收录 ${pairList.length} 组高胜率强联动</p>
      </div>
      ${
        topArchetypeHeroes.length
          ? `<div class="arch-fit-heroes">
              <span class="fine">最契合英雄：</span>
              ${topArchetypeHeroes
                .map(
                  ({ hero, bestWr }) => `<a class="arch-hero-chip" href="#hero/${hero.id}">
                    ${picture(hero.icon, 'arch-hero-img', 'lazy')}
                    <span>${esc(hero.name)}</span>
                    <strong class="num-win">${pct(bestWr)}</strong>
                  </a>`,
                )
                .join('')}
            </div>`
          : ''
      }
    </div>

    ${
      pairList.length
        ? `<div class="grid grid-2">${pairList
            .map(
              ({ a, b, reason }) => `<article class="card pair-card">
                <div class="pair-header">
                  <a class="pair-node rarity-${rarityStyles[a.rarity] ?? 'unknown'}" href="#augments/${a.id}">
                    ${picture(a.icon, `aug-tone-${rarityStyles[a.rarity] ?? 'silver'}`, 'lazy')}
                    <span class="pair-node-info">
                      <strong>${esc(a.name)}</strong>
                      ${rarityBadge(a.rarity)}
                    </span>
                  </a>
                  <span class="pair-plus" aria-hidden="true">+</span>
                  <a class="pair-node rarity-${rarityStyles[b.rarity] ?? 'unknown'}" href="#augments/${b.id}">
                    ${picture(b.icon, `aug-tone-${rarityStyles[b.rarity] ?? 'silver'}`, 'lazy')}
                    <span class="pair-node-info">
                      <strong>${esc(b.name)}</strong>
                      ${rarityBadge(b.rarity)}
                    </span>
                  </a>
                </div>
                <p class="card-description">${esc(reason)}</p>
              </article>`,
            )
            .join('')}</div>`
        : empty('当前版本该流派暂无已验证联动。')
    }`;
}

function showCombos() {
  const current = activeStats();
  const sampleText = current?.matches ? `${Math.round(current.matches / 10000)} 万场` : '最新';
  return `<section class="page tactical-page" aria-labelledby="combos-title">
    <div class="helper-mode-bar">
      <div class="page-title-group">
        <h1 id="combos-title">黑科技与版本红黑榜</h1>
        <p class="page-subtitle">基于国服 ${sampleText}有效样本，发掘高胜差英雄与海克斯组合</p>
      </div>
      <div class="segmented-switch" role="group" aria-label="黑科技板块切换">
        <button type="button" class="segment" data-action="combo-tab" data-id="gods" aria-pressed="${state.comboTab === 'gods'}">神级质变榜</button>
        <button type="button" class="segment" data-action="combo-tab" data-id="redblack" aria-pressed="${state.comboTab === 'redblack'}">版本红黑榜</button>
        <button type="button" class="segment" data-action="combo-tab" data-id="archetypes" aria-pressed="${state.comboTab === 'archetypes'}">七大联动流派</button>
      </div>
    </div>

    ${
      current
        ? state.comboTab === 'redblack'
          ? showCombosRedBlack(current)
          : state.comboTab === 'archetypes'
            ? showCombosArchetypes(current)
            : showCombosGods(current)
        : empty('等待当前版本的国服对局样本就绪。')
    }

    <div class="combo-cta-strip">
      <div>
        <strong>想在游戏里刷出这些质变组合时自动弹窗提醒？</strong>
        <p class="fine">使用 Windows 桌面客户端，零内存注入、本地离线 OCR 40ms 识别并自动按海克斯重排出装顺序。</p>
      </div>
      <a class="btn btn-primary btn-sm" href="#download">了解 Windows 客户端 →</a>
    </div>
  </section>`;
}

function showHelper() {
  const current = activeStats();
  const heroMap = getHeroMap();
  const draftCount = getDraft().length;

  return `<section class="page" aria-labelledby="helper-title">
    <div class="helper-mode-bar">
      <div class="page-title-group">
        <h1 id="helper-title">局内决策助手</h1>
        <p class="page-subtitle">选人备选池 PK 与海克斯三选一实时对比，自动追踪已选联动与出装</p>
      </div>
      <div class="segmented-switch" role="group" aria-label="局内助手模式">
        <button type="button" class="segment" data-action="helper-tab" data-id="pick" aria-pressed="${state.helperTab === 'pick'}">⚡ 海克斯三选一</button>
        <button type="button" class="segment" data-action="helper-tab" data-id="draft" aria-pressed="${state.helperTab === 'draft'}">⚖ 选人对比${draftCount ? ` (${draftCount})` : ''}</button>
      </div>
    </div>
    ${
      current
        ? state.helperTab === 'draft'
          ? showHelperDraft(current, heroMap)
          : showHelperPick(current, heroMap)
        : empty('等待当前版本的国服对局样本就绪。')
    }
  </section>`;
}

// ==================== AUGMENT CATALOG & SYNERGY ARCHETYPES (#augments) ====================
function showArchetypesView() {
  const active =
    SYNERGY_ARCHETYPES.find((a) => a.id === state.archetype) ?? SYNERGY_ARCHETYPES[0];
  const pairList = archetypePairs(active, eligibleSynergyCard);

  return `<div class="archetype-tabs" role="group" aria-label="海克斯流派">
      ${SYNERGY_ARCHETYPES.map(
        (arch) =>
          `<button type="button" class="segment" data-action="select-archetype" data-id="${arch.id}" aria-pressed="${active.id === arch.id}">${esc(arch.name)}</button>`,
      ).join('')}
    </div>
    <div class="archetype-banner">
      <div>
        <h2>${esc(active.name)}</h2>
        <p>${esc(active.tagline)}</p>
      </div>
      <span class="fine">本流派收录 ${pairList.length} 组当前版本已验证联动</span>
    </div>
    ${
      pairList.length
        ? `<div class="grid grid-2">${pairList
            .map(
              ({ a, b, reason }) => `<article class="card pair-card">
                <div class="pair-header">
                  <a class="pair-node rarity-${rarityStyles[a.rarity] ?? 'unknown'}" href="#augments/${a.id}">
                    ${picture(a.icon, '', 'lazy')}
                    <span class="pair-node-info">
                      <strong>${esc(a.name)}</strong>
                      ${rarityBadge(a.rarity)}
                    </span>
                  </a>
                  <span class="pair-plus" aria-hidden="true">+</span>
                  <a class="pair-node rarity-${rarityStyles[b.rarity] ?? 'unknown'}" href="#augments/${b.id}">
                    ${picture(b.icon, '', 'lazy')}
                    <span class="pair-node-info">
                      <strong>${esc(b.name)}</strong>
                      ${rarityBadge(b.rarity)}
                    </span>
                  </a>
                </div>
                <p class="card-description">${esc(reason)}</p>
              </article>`,
            )
            .join('')}</div>`
        : empty('当前版本该流派暂无已验证联动。')
    }`;
}

function fittingHeroes(row, limit = fittingHeroLimit) {
  const current = catalogStats();
  return Object.entries(current?.hero_augments ?? {})
    .flatMap(([heroId, augs]) => {
      const heroRow = current.heroes?.[heroId];
      const sample = augs[row.id];
      return heroRow && sample && !sample.low_sample && sample.games > 0 && Number.isFinite(sample.pick)
        ? [
            {
              id: heroId,
              name: heroRow.name,
              icon: heroRow.icon,
              pick: sample.pick,
              win_rate: sample.win_rate,
              games: sample.games,
            },
          ]
        : [];
    })
    .sort(sortBy('pick'))
    .slice(0, limit);
}

function renderCatalogPreview(row, ratedAugments) {
  if (!row) return empty('筛选结果中的海克斯会在这里显示。');

  const fitting = fittingHeroes(row, 4);
  const rate = row.stats?.win_rate;
  const peers = ratedAugments.filter((entry) => entry.rarity === row.rarity && Number.isFinite(entry.stats?.win_rate));
  const stars = Number.isFinite(rate) && peers.length
    ? Math.max(1, Math.ceil(5 * peers.filter((entry) => entry.stats.win_rate <= rate).length / peers.length))
    : 0;
  return `<div class="catalog-preview-content">
    <div class="preview-identity">
      ${augmentEmblem(row, 'eager')}
      <div><h3>${esc(row.name)}</h3>${rarityBadge(row.rarity)}</div>
    </div>
    <dl class="preview-metrics">
      <div><dt>全榜胜率</dt><dd class="core-rate">${pct(rate)}</dd></div>
      <div><dt>登场率</dt><dd>${pct(row.stats?.appearance)}</dd></div>
      <div title="按同稀有度全榜胜率分为五档"><dt>推荐度</dt><dd class="preview-stars" aria-label="${stars ? `${stars} 星，满分 5 星` : '暂无样本'}">${stars ? '★'.repeat(stars) + '☆'.repeat(5 - stars) : '—'}</dd></div>
    </dl>
    <p class="preview-description">${esc(row.description || '当前版本暂无强化说明。')}</p>
    <h4>最佳契合英雄 Top 4</h4>
    ${fitting.length ? `<ul class="preview-heroes">${fitting.map((hero) => `<li>
      <a href="#hero/${hero.id}" title="持有率 ${pct(hero.pick)} · ${count(hero.games)} 场">
        ${picture(hero.icon, 'portrait')}<strong>${esc(hero.name)}</strong><small>${pct(hero.win_rate)}</small>
      </a>
    </li>`).join('')}</ul>` : '<p class="fine">暂无样本充足的适配英雄。</p>'}
    <a class="btn btn-primary preview-link" href="#augments/${row.id}">查看完整详情与联动 →</a>
  </div>`;
}

function showCatalog() {
  if (!catalog) {
    return `<section class="page"><div class="page-header"><h1>海克斯图鉴</h1></div>${empty('等待客户端海克斯资料就绪。')}</section>`;
  }
  const current = catalogStats();
  const viewSwitch = `<div class="segmented-switch" role="group" aria-label="图鉴模式">
    <button type="button" class="segment" data-action="catalog-tab" data-id="list" aria-pressed="${state.catalogTab === 'list'}">全图鉴排行</button>
    <button type="button" class="segment" data-action="catalog-tab" data-id="synergies" aria-pressed="${state.catalogTab === 'synergies'}">✦ 流派联动图谱</button>
  </div>`;

  let bodyHtml = '';
  let tailTotal = 0;

  if (state.catalogTab === 'synergies') {
    bodyHtml = showArchetypesView();
  } else {
    const ids = new Set([
      ...Object.keys(catalog.augments),
      ...Object.keys(current?.augments ?? {}),
    ]);
    const list = [...ids]
      .map(catalogAugment)
      .filter(Boolean)
      .sort(
        (a, b) =>
          (b.stats?.[state.sort] ?? -1) - (a.stats?.[state.sort] ?? -1) ||
          (b.stats?.games ?? 0) - (a.stats?.games ?? 0) ||
          a.name.localeCompare(b.name, 'zh-CN'),
      );
    const filtered = list
      .map((row, idx) => ({ row, rank: row.stats ? idx + 1 : null }))
      .filter(
        ({ row }) =>
          (!state.rarity || row.rarity === state.rarity) && matchAugment(state.query, row) > 0,
      );
    if (state.query.trim()) {
      filtered.sort(
        (a, b) => matchAugment(state.query, b.row) - matchAugment(state.query, a.row),
      );
    }
    tailTotal = filtered.length;
    const selected = filtered.find(({ row }) => row.id === state.catalogPreviewId)?.row ?? filtered[0]?.row;

    const renderEntry = ({ row, rank }) => {
      const snippet = (row.description || '').replace(/\s+/g, ' ');
      return `<li><button type="button" class="catalog-entry" data-action="catalog-preview" data-id="${row.id}" aria-controls="catalog-preview" aria-pressed="${row.id === selected?.id}">
        <span class="catalog-rank">${rankBadge(rank)}</span>
        <span class="catalog-name">
          ${augmentEmblem(row)}
          <span class="catalog-name-meta">
            <span class="catalog-name-line"><strong>${esc(row.name)}</strong>${rarityBadge(row.rarity)}</span>
            ${snippet ? `<span class="catalog-snippet">${esc(snippet)}</span>` : ''}
          </span>
        </span>
        <span class="catalog-rate"><span class="rank-rate${state.sort === 'win_rate' ? ' rate-active' : ''}">${pct(row.stats?.win_rate)}</span>${winBar(row.stats?.win_rate)}</span>
        <span class="catalog-rate"><span class="rank-rate${state.sort === 'appearance' ? ' rate-active' : ''}">${pct(row.stats?.appearance)}</span></span>
      </button></li>`;
    };

    bodyHtml = `<div class="catalog-layout">
    <div class="catalog-rankings">
      <div class="panel-toolbar">
        ${rarityPills(state.rarity)}
        <div class="controls">
          ${searchInput('搜索海克斯', '搜名称 / 拼音 / 效果…')}
          ${selectControl('sort', '排序方式', [
            ['win_rate', '胜率优先'],
            ['appearance', '登场率优先'],
          ])}
        </div>
      </div>
      <div class="panel-subbar">
        <span>共 ${filtered.length} 项海克斯</span>
      </div>
      ${
        filtered.length
          ? `<div class="catalog-table">
              <div class="catalog-columns" aria-hidden="true">
                <span>排名</span>
                <span>海克斯与效果</span>
                <span class="${state.sort === 'win_rate' ? 'rate-active' : ''}">全榜胜率</span>
                <span class="${state.sort === 'appearance' ? 'rate-active' : ''}">登场率</span>
              </div>
              <ol class="catalog-list" data-page-items>${pageRows(filtered, renderEntry)}</ol>
            </div>`
          : empty('没有匹配的海克斯，试试换个关键词或拼音首字母。')
      }
    </div>
    <aside class="catalog-preview" id="catalog-preview" aria-labelledby="preview-title">
      <h2 id="preview-title">海克斯详情速览</h2>
      <div aria-live="polite">${renderCatalogPreview(selected, list)}</div>
    </aside>
    </div>`;
  }

  return `<section class="page tactical-page" aria-labelledby="catalog-title">
    <header class="page-header">
      <div class="page-title-group">
        <h1 id="catalog-title">海克斯图鉴</h1>
        <p class="page-subtitle">全卡池数据统计与 7 大核心联动流派速查</p>
      </div>
      <div class="controls">
        ${viewSwitch}
        ${metaStrip([
          ['卡池版本', patchLabel(catalog.patch)],
          ['统计截至', time(current?.snapshot_at)],
        ])}
      </div>
    </header>
    ${status?.patch && status.patch !== catalog.patch ? `<p class="info">国服已更新至 ${patchLabel(status.patch)}，图鉴暂显示上一个已验证卡池版本。</p>` : ''}
    ${bodyHtml}
    ${state.catalogTab === 'list' ? pageEnd(tailTotal) : ''}
  </section>`;
}

// ==================== AUGMENT DETAIL (#augments/:id) ====================
function showAugment(id) {
  const row = catalogAugment(id);
  const back = '<div class="back-bar"><a class="back" href="#augments">← 返回海克斯图鉴</a></div>';
  if (!row) {
    return `${back}<div class="detail-heading"><div><h1>海克斯详情</h1><p class="detail-subtitle">当前版本未找到该海克斯。</p></div></div>`;
  }

  const related = relatedAugments(row.id, eligibleSynergyCard);
  const fitting = fittingHeroes(row);

  return `${back}
    <header class="detail-heading rarity-${rarityStyles[row.rarity] ?? 'unknown'}">
      <div class="detail-identity">
        ${picture(row.icon, 'detail-portrait', 'eager')}
        <div>
          <div class="detail-title-row">
            <h1>${esc(row.name)}</h1>
            ${rarityBadge(row.rarity)}
          </div>
          <p class="detail-subtitle">${row.source ? `资料来源：${esc(row.source)}` : '海克斯强化符文'}</p>
        </div>
      </div>
      <dl class="detail-metrics">
        <div><dt>全榜胜率</dt><dd class="${(row.stats?.win_rate ?? 0) >= 0.5 ? 'num-win' : ''}">${pct(row.stats?.win_rate)}</dd></div>
        <div><dt>全榜登场率</dt><dd>${pct(row.stats?.appearance)}</dd></div>
      </dl>
    </header>

    <section class="card">
      <h2>强化效果</h2>
      <p class="card-description">${esc(row.description || '当前版本暂无强化说明。')}</p>
      ${row.noteUrl ? `<a class="fine" href="${esc(row.noteUrl)}" target="_blank" rel="noreferrer">${esc(row.source)} ↗</a>` : ''}
    </section>

    <section class="detail-section">
      <h2>最适配英雄</h2>
      <p class="results-meta">按该英雄结算持有率排序（样本充足），附带对应组合胜率。</p>
      ${
        fitting.length
          ? `<ol class="fitting-list">${fitting
              .map(
                (h, idx) => `<li><a class="fitting-entry" href="#hero/${h.id}">
                  ${rankBadge(idx + 1)}
                  ${picture(h.icon, 'portrait')}
                  <strong>${esc(h.name)}</strong>
                  <span class="fitting-rate">
                    <span class="num-win" style="font-weight:750">胜 ${pct(h.win_rate)}</span>
                    <small>持有 ${pct(h.pick)} · ${count(h.games)} 场</small>
                  </span>
                </a></li>`,
              )
              .join('')}</ol>`
          : empty('该海克斯暂无样本充足的适配英雄。')
      }
    </section>

    <section class="detail-section">
      <h2>可联动的海克斯</h2>
      <p class="results-meta">依据同版本客户端强化机制整理的强联动组合。</p>
      ${
        related.length
          ? `<div class="grid">${related
              .map(
                ({ card, reason }) => `<article class="card augment-card rarity-${rarityStyles[card.rarity] ?? 'unknown'}">
                  <div class="card-head">
                    ${picture(card.icon, 'augment-icon')}
                    <div>
                      <h3><a href="#augments/${card.id}">${esc(card.name)}</a></h3>
                      ${rarityBadge(card.rarity)}
                    </div>
                  </div>
                  <p class="card-description">${esc(reason)}</p>
                </article>`,
              )
              .join('')}</div>`
          : empty('这个海克斯暂无已收录的联动组合，可到「流派联动图谱」查看更多流派。')
      }
    </section>`;
}

// ==================== FLOATING DRAFT DOCK ====================
function paintDraftDock() {
  const [section, sub] = state.route.split('/');
  const onDraftPage = section === 'helper' && (sub === 'draft' || state.helperTab === 'draft');
  const draftIds = getDraft();
  if (!draftIds.length || onDraftPage) {
    draftDock.hidden = true;
    return;
  }
  const heroMap = getHeroMap();
  const heroes = draftIds.map((id) => heroMap.get(id)).filter(Boolean);
  if (!heroes.length) {
    draftDock.hidden = true;
    return;
  }
  draftDock.hidden = false;
  draftDock.innerHTML = `
    <div class="draft-dock-avatars">
      ${heroes
        .map(
          (h) =>
            `<button type="button" class="draft-dock-chip" data-action="draft-remove" data-id="${h.id}" title="移出 ${esc(h.name)}">${picture(h.icon, '', 'eager')}</button>`,
        )
        .join('')}
    </div>
    <a class="btn btn-primary btn-sm" href="#helper/draft">立即对比 (${heroes.length}/5)</a>
    <button type="button" class="icon-btn" data-action="draft-clear" title="清空对比">×</button>
  `;
}

// ==================== GLOBAL COMMAND PALETTE ====================
function getCmdResults() {
  const q = state.cmdQuery.trim();
  const heroes = getAllRankedHeroes();
  const current = catalogStats();
  const allAugs = catalog
    ? Object.keys(catalog.augments)
        .map(catalogAugment)
        .filter(Boolean)
    : [];

  if (!q) {
    const recentIds = [...new Set([...getRecent(), ...getFavorites()])];
    const recentHeroes = recentIds
      .map((id) => heroes.find((h) => h.id === id))
      .filter(Boolean)
      .slice(0, 4);
    const topHeroes = heroes.slice(0, 4);
    return {
      shortcuts: [
        { label: '查看全服神级「英雄 × 海克斯」黑科技榜', sub: '3,585 万场国服样本筛选 70%+ 胜率质变组合', href: '#combos/gods' },
        { label: '查看本期版本红黑榜 & 陷阱海克斯避坑', sub: '一眼看清版本飙升/暴跌英雄与胜率垫底海克斯', href: '#combos/redblack' },
        { label: '浏览海克斯七大核心流派与适配英雄', sub: '暴击 / 急速 / 巨兽 / 盾奶 / 特效 / 大招 / 铁壁', href: '#combos/archetypes' },
      ],
      heroes: recentHeroes.length ? recentHeroes : topHeroes,
      heroHeading: recentHeroes.length ? '最近与收藏英雄' : '本期 S 级热门英雄',
      augments: current
        ? allAugs
            .filter((a) => a.stats)
            .sort((a, b) => (b.stats?.win_rate ?? 0) - (a.stats?.win_rate ?? 0))
            .slice(0, 4)
        : allAugs.slice(0, 4),
    };
  }

  const matchedHeroes = heroes
    .map((h) => ({ h, s: matchHero(q, h) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.h.winRank - b.h.winRank)
    .slice(0, 6)
    .map((x) => x.h);

  const matchedAugs = allAugs
    .map((a) => ({ a, s: matchAugment(q, a) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || (b.a.stats?.win_rate ?? 0) - (a.a.stats?.win_rate ?? 0))
    .slice(0, 6)
    .map((x) => x.a);

  return {
    shortcuts: [],
    heroes: matchedHeroes,
    heroHeading: '英雄',
    augments: matchedAugs,
  };
}

function paintCommandPalette() {
  if (!state.cmdOpen) {
    searchModal.hidden = true;
    return;
  }
  searchModal.hidden = false;
  const { shortcuts, heroes, heroHeading, augments } = getCmdResults();
  const flatLinks = [
    ...shortcuts.map((s) => s.href),
    ...heroes.map((h) => `#hero/${h.id}`),
    ...augments.map((a) => `#augments/${a.id}`),
  ];
  state.cmdIndex = Math.max(0, Math.min(state.cmdIndex, Math.max(0, flatLinks.length - 1)));

  let cursor = 0;
  const nextIdx = () => cursor++;

  const shortcutsHtml = shortcuts.length
    ? `<div><div class="cmd-group-title">快捷功能</div>${shortcuts
        .map((s) => {
          const i = nextIdx();
          return `<a class="cmd-item${i === state.cmdIndex ? ' is-selected' : ''}" href="${s.href}" data-cmd-link="${i}">
            <span class="cmd-item-main"><strong>${esc(s.label)}</strong><span class="cmd-item-sub">${esc(s.sub)}</span></span>
          </a>`;
        })
        .join('')}</div>`
    : '';

  const heroesHtml = heroes.length
    ? `<div><div class="cmd-group-title">${heroHeading}</div>${heroes
        .map((h) => {
          const i = nextIdx();
          return `<a class="cmd-item${i === state.cmdIndex ? ' is-selected' : ''}" href="#hero/${h.id}" data-cmd-link="${i}">
            ${picture(h.icon, '', 'eager')}
            <span class="cmd-item-main">
              <span class="cmd-item-title"><strong>${esc(h.name)}</strong>${tierBadge(h.tier, h.winRank)}</span>
              <span class="cmd-item-sub">${esc(h.title)} · 胜率 ${pct(h.win_rate)}</span>
            </span>
            <span class="cmd-item-actions">
              <button type="button" class="btn btn-cyan btn-sm" data-cmd-picker="${h.id}">三选一</button>
            </span>
          </a>`;
        })
        .join('')}</div>`
    : '';

  const augsHtml = augments.length
    ? `<div><div class="cmd-group-title">海克斯强化</div>${augments
        .map((a) => {
          const i = nextIdx();
          return `<a class="cmd-item${i === state.cmdIndex ? ' is-selected' : ''}" href="#augments/${a.id}" data-cmd-link="${i}">
            ${picture(a.icon, '', 'eager')}
            <span class="cmd-item-main">
              <span class="cmd-item-title"><strong>${esc(a.name)}</strong>${rarityBadge(a.rarity)}</span>
              <span class="cmd-item-sub">${esc((a.description || '').slice(0, 44))}</span>
            </span>
            <span class="dropdown-item-stat">${pct(a.stats?.win_rate)}</span>
          </a>`;
        })
        .join('')}</div>`
    : '';

  const emptyResult =
    !shortcuts.length && !heroes.length && !augments.length
      ? empty('没有找到匹配项，试试拼音首字母（如 js / vn / zg）或外号（如 瞎子 / 狗头）。')
      : '';

  const existingInput = searchModal.querySelector('#cmd-input');
  if (existingInput) {
    const resBox = searchModal.querySelector('#cmd-results');
    if (resBox) resBox.innerHTML = shortcutsHtml + heroesHtml + augsHtml + emptyResult;
    return;
  }

  searchModal.innerHTML = `<div class="cmd-dialog">
    <div class="cmd-input-row">
      <svg viewBox="0 0 20 20" width="18" height="18" fill="none" style="color:var(--cyan-bright);flex:none" aria-hidden="true">
        <circle cx="9" cy="9" r="6" stroke="currentColor" stroke-width="1.8" />
        <path d="M13.6 13.6L17.5 17.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
      </svg>
      <input id="cmd-input" type="search" placeholder="快搜英雄 / 拼音 / 外号（如 js、瞎子、vn）或海克斯（如 zg、珠光）…" value="${esc(state.cmdQuery)}" autocomplete="off" />
      <button type="button" class="btn btn-ghost btn-sm" id="close-search">ESC</button>
    </div>
    <div class="cmd-results" id="cmd-results">${shortcutsHtml + heroesHtml + augsHtml + emptyResult}</div>
    <div class="cmd-footer">
      <span>↑↓ 切换 · Enter 直达 · ESC 关闭</span>
      <span>支持全英雄拼音首字母 & 国服外号</span>
    </div>
  </div>`;

  const input = searchModal.querySelector('#cmd-input');
  input?.focus();
}

function openCommandPalette() {
  state.cmdOpen = true;
  state.cmdQuery = '';
  state.cmdIndex = 0;
  searchModal.innerHTML = '';
  paintCommandPalette();
}

function closeCommandPalette() {
  state.cmdOpen = false;
  searchModal.hidden = true;
  searchModal.innerHTML = '';
}

// ==================== ROUTING & RENDERING ====================
function setNavCurrent(section) {
  const activeKey =
    section === 'augments'
      ? 'augments'
      : section === 'combos' || section === 'helper'
        ? 'combos'
        : section === 'download'
          ? 'download'
          : 'heroes';
  for (const prefix of ['nav-', 'mnav-']) {
    for (const key of ['heroes', 'combos', 'augments', 'download']) {
      const el = document.querySelector(`#${prefix}${key}`);
      if (!el) continue;
      if (key === activeKey) el.setAttribute('aria-current', 'page');
      else el.removeAttribute('aria-current');
    }
  }
}

let lastPaintedRoute = '';

function paint() {
  pageObserver?.disconnect();
  pagedList = null;
  const [section, id] = state.route.split('/');
  setNavCurrent(section);

  const routeChanged = state.route !== lastPaintedRoute;
  lastPaintedRoute = state.route;

  if (section === 'augments') {
    main.innerHTML = id && id !== 'synergies' ? showAugment(id) : showCatalog();
  } else if (section === 'hero') {
    main.innerHTML = showHero(id);
  } else if (section === 'combos') {
    main.innerHTML = showCombos();
  } else if (section === 'helper') {
    main.innerHTML = state.helperTab === 'draft' ? showHelper() : showCombos();
  } else if (section === 'download') {
    main.innerHTML = showDownload();
  } else {
    main.innerHTML = showHeroes();
  }

  if (routeChanged) {
    main.classList.remove('page-enter');
    void main.offsetWidth;
    main.classList.add('page-enter');
  }

  const tail = main.querySelector('[data-page-end]');
  if (tail) pageObserver?.observe(tail);
  paintDraftDock();
}

function route() {
  const target = location.hash.slice(1) || 'heroes';
  const [section, sub, third] = target.split('/');
  const wasAugDetail = state.route.startsWith('augments/') && state.route !== 'augments/synergies';

  if (state.route === 'augments' && target.startsWith('augments/') && target !== 'augments/synergies') {
    const { query, sort, rarity, limit } = state;
    catalogListState = { query, sort, rarity, limit, scroll: window.scrollY };
  }

  const returning = target === 'augments' && wasAugDetail ? catalogListState : null;
  const { scroll = 0, ...savedFilters } = returning ?? {};

  Object.assign(state, {
    route: target,
    query: '',
    sort: 'win_rate',
    rarity: '',
    role: '',
    tab: 'augments',
    gearAugment: '',
    limit: pageSize,
    open: new Set(),
    pickerHeroQuery: '',
    pickerAugQuery: '',
    draftQuery: '',
    ...savedFilters,
  });

  if (section === 'augments') {
    state.catalogTab = sub === 'synergies' ? 'synergies' : 'list';
  }
  if (section === 'combos') {
    if (sub === 'redblack' || sub === 'archetypes' || sub === 'gods') {
      state.comboTab = sub;
    }
  }
  if (section === 'helper') {
    state.helperTab = sub === 'draft' ? 'draft' : 'pick';
    if (sub === 'pick' && third) {
      const picker = getPicker();
      if (picker.heroId !== third) {
        updatePicker({ heroId: third, owned: [], slots: ['', '', ''] });
        state.pickerActiveSlot = 0;
      }
      recordRecent(third);
    }
  }

  closeCommandPalette();
  paint();
  window.scrollTo(0, scroll);
}

// ==================== EVENT HANDLERS ====================
function handleControl(event) {
  const element = event.target.closest('[data-control]');
  if (
    !element ||
    event.isComposing ||
    (event.type !== 'change') !== (element.type === 'search')
  ) {
    return;
  }
  const { control: key } = element.dataset;
  state[key] = element.value;
  if (key === 'query' || key === 'sort') state.limit = pageSize;
  const cursor = element.type === 'search' ? element.selectionStart : null;
  paint();
  const replacement = main.querySelector(`[data-control="${key}"]`);
  replacement?.focus({ preventScroll: true });
  if (cursor !== null && replacement?.setSelectionRange) {
    replacement.setSelectionRange(cursor, cursor);
  }
}

main.addEventListener('change', handleControl);
main.addEventListener('input', handleControl);
main.addEventListener('compositionend', handleControl);

main.addEventListener('keydown', (event) => {
  // Pressing Enter in picker augment search picks the first dropdown match instantly!
  if (event.key === 'Enter' && event.target.matches('[data-control="pickerAugQuery"]')) {
    const first = main.querySelector('[data-action="picker-fill-slot"]');
    if (first) {
      event.preventDefault();
      first.click();
    }
  }
  if (event.key === 'Enter' && event.target.matches('[data-control="pickerHeroQuery"]')) {
    const first = main.querySelector('[data-action="picker-set-hero"]');
    if (first) {
      event.preventDefault();
      first.click();
    }
  }
  if (event.key === 'Enter' && event.target.matches('[data-control="draftQuery"]')) {
    const first = main.querySelector('[data-action="draft-add"]');
    if (first) {
      event.preventDefault();
      first.click();
    }
  }
});

function handleAction(action, id, extra = {}) {
  switch (action) {
    case 'filter-role':
      Object.assign(state, { role: id, limit: pageSize });
      paint();
      return;
    case 'filter-rarity':
      Object.assign(state, { rarity: id, limit: pageSize });
      paint();
      return;
    case 'hero-view':
      setHeroView(id);
      paint();
      return;
    case 'tab':
      Object.assign(state, {
        tab: id,
        query: '',
        sort: 'win_rate',
        rarity: '',
        limit: pageSize,
      });
      paint();
      return;
    case 'expand':
      state.open.has(id) ? state.open.delete(id) : state.open.add(id);
      paint();
      return;
    case 'toggle-fav':
      toggleFavorite(id);
      paint();
      return;
    case 'toggle-draft':
      toggleDraft(id);
      paint();
      return;
    case 'draft-add':
      addToDraft(id);
      state.draftQuery = '';
      paint();
      return;
    case 'draft-remove':
      removeFromDraft(id);
      paint();
      return;
    case 'draft-clear':
      clearDraft();
      paint();
      return;
    case 'combo-tab':
      state.comboTab = id;
      location.hash = `#combos/${id}`;
      return;
    case 'combo-sort':
      state.comboSort = id;
      paint();
      return;
    case 'combo-rarity':
      state.comboRarity = id;
      paint();
      return;
    case 'combo-role':
      state.comboRole = id;
      paint();
      return;
    case 'trap-rarity':
      state.trapRarity = id;
      paint();
      return;
    case 'helper-tab':
      state.helperTab = id;
      location.hash = id === 'draft' ? '#helper/draft' : '#helper/pick';
      return;
    case 'catalog-tab':
      state.catalogTab = id;
      location.hash = id === 'synergies' ? '#augments/synergies' : '#augments';
      return;
    case 'catalog-preview':
      state.catalogPreviewId = id;
      paint();
      main.querySelector(`[data-action="catalog-preview"][data-id="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
      if (window.matchMedia('(max-width: 820px)').matches) {
        main.querySelector('#catalog-preview')?.scrollIntoView({ block: 'nearest' });
      }
      return;
    case 'select-archetype':
      state.archetype = id;
      paint();
      return;
    case 'picker-set-hero': {
      const prev = getPicker();
      if (prev.heroId !== id) {
        updatePicker({ heroId: id, owned: [], slots: ['', '', ''] });
      }
      window.haidouDesktop?.setManualHero(id);
      recordRecent(id);
      state.pickerHeroQuery = '';
      state.pickerActiveSlot = 0;
      paint();
      return;
    }
    case 'picker-rarity':
      updatePicker({ rarity: id });
      paint();
      return;
    case 'picker-select-slot':
      state.pickerActiveSlot = Number(id) || 0;
      paint();
      main.querySelector('[data-control="pickerAugQuery"]')?.focus({ preventScroll: true });
      return;
    case 'picker-fill-slot': {
      const picker = getPicker();
      const slots = [...picker.slots];
      // Prevent duplicate augment in slots; if already present, ignore.
      if (!slots.includes(id)) {
        const targetIdx =
          state.pickerActiveSlot < slots.length ? state.pickerActiveSlot : 0;
        slots[targetIdx] = id;
        updatePicker({ slots });
        const nextEmpty = slots.findIndex((s) => !s);
        state.pickerActiveSlot = nextEmpty >= 0 ? nextEmpty : (targetIdx + 1) % slots.length;
      }
      state.pickerAugQuery = '';
      paint();
      main.querySelector('[data-control="pickerAugQuery"]')?.focus({ preventScroll: true });
      return;
    }
    case 'picker-clear-one': {
      const picker = getPicker();
      const slots = [...picker.slots];
      const idx = Number(id);
      if (idx >= 0 && idx < slots.length) slots[idx] = '';
      updatePicker({ slots });
      state.pickerActiveSlot = idx;
      paint();
      return;
    }
    case 'picker-clear-slots': {
      const picker = getPicker();
      updatePicker({ slots: picker.slots.map(() => '') });
      state.pickerActiveSlot = 0;
      paint();
      return;
    }
    case 'picker-toggle-fourth': {
      const picker = getPicker();
      const slots = picker.slots.length === 4 ? picker.slots.slice(0, 3) : [...picker.slots, ''];
      updatePicker({ slots });
      if (slots.length === 4) state.pickerActiveSlot = 3;
      else if (state.pickerActiveSlot >= 3) state.pickerActiveSlot = 0;
      paint();
      return;
    }
    case 'picker-lock': {
      const picker = getPicker();
      const owned = picker.owned.includes(id)
        ? picker.owned
        : [...picker.owned, id].slice(0, 4);
      updatePicker({ owned, slots: picker.slots.map(() => '') });
      window.haidouDesktop?.lockOwnedAugment(id);
      state.pickerActiveSlot = 0;
      paint();
      return;
    }
    case 'picker-remove-owned': {
      const picker = getPicker();
      updatePicker({ owned: picker.owned.filter((x) => x !== id) });
      window.haidouDesktop?.removeOwnedAugment(id);
      paint();
      return;
    }
    case 'picker-reset':
      resetPickerMatch(true);
      window.haidouDesktop?.resetOwnedAugments();
      state.pickerActiveSlot = 0;
      paint();
      return;
    case 'send-to-picker': {
      const heroId = extra.hero;
      const picker = getPicker();
      const slots = picker.heroId === heroId ? [...picker.slots] : ['', '', ''];
      const emptyIdx = slots.findIndex((s) => !s);
      if (!slots.includes(id)) slots[emptyIdx >= 0 ? emptyIdx : 0] = id;
      updatePicker({ heroId, owned: picker.heroId === heroId ? picker.owned : [], slots });
      state.pickerActiveSlot = Math.max(0, slots.findIndex((s) => !s));
      location.hash = `#helper/pick/${heroId}`;
      return;
    }
  }
}

main.addEventListener('click', (event) => {
  const btn = event.target.closest('[data-action]');
  if (!btn) return;
  handleAction(btn.dataset.action, btn.dataset.id ?? '', { hero: btn.dataset.hero });
});

draftDock.addEventListener('click', (event) => {
  const btn = event.target.closest('[data-action]');
  if (!btn) return;
  handleAction(btn.dataset.action, btn.dataset.id ?? '');
});

// Command palette triggers & events
document.querySelector('#open-search')?.addEventListener('click', openCommandPalette);

searchModal.addEventListener('click', (event) => {
  if (event.target === searchModal || event.target.closest('#close-search')) {
    closeCommandPalette();
    return;
  }
  const pickBtn = event.target.closest('[data-cmd-picker]');
  if (pickBtn) {
    event.preventDefault();
    event.stopPropagation();
    const heroId = pickBtn.dataset.cmdPicker;
    closeCommandPalette();
    location.hash = `#helper/pick/${heroId}`;
    return;
  }
  if (event.target.closest('[data-cmd-link]')) {
    closeCommandPalette();
  }
});

searchModal.addEventListener('input', (event) => {
  if (event.target.id !== 'cmd-input') return;
  state.cmdQuery = event.target.value;
  state.cmdIndex = 0;
  paintCommandPalette();
});

document.addEventListener('keydown', (event) => {
  const inEditable =
    document.activeElement &&
    ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName);

  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    state.cmdOpen ? closeCommandPalette() : openCommandPalette();
    return;
  }
  if (event.key === '/' && !inEditable && !state.cmdOpen) {
    event.preventDefault();
    openCommandPalette();
    return;
  }
  if (!state.cmdOpen) return;

  if (event.key === 'Escape') {
    event.preventDefault();
    closeCommandPalette();
    return;
  }
  const links = [...searchModal.querySelectorAll('[data-cmd-link]')];
  if (!links.length) return;
  if (event.key === 'ArrowDown') {
    event.preventDefault();
    state.cmdIndex = (state.cmdIndex + 1) % links.length;
    paintCommandPalette();
    searchModal.querySelector('.cmd-item.is-selected')?.scrollIntoView({ block: 'nearest' });
  } else if (event.key === 'ArrowUp') {
    event.preventDefault();
    state.cmdIndex = (state.cmdIndex - 1 + links.length) % links.length;
    paintCommandPalette();
    searchModal.querySelector('.cmd-item.is-selected')?.scrollIntoView({ block: 'nearest' });
  } else if (event.key === 'Enter') {
    event.preventDefault();
    const target = links[state.cmdIndex];
    if (target) {
      const href = target.getAttribute('href');
      closeCommandPalette();
      if (href) location.hash = href;
    }
  }
});

// ==================== DATA LOADING & LIVE REFRESH ====================
async function readJson(file) {
  const response = await fetch(`data/${file}.json`, { cache: 'no-cache' });
  if (!response.ok) return null;
  return response.json();
}

function paintStatus() {
  const patchEl = document.querySelector('#patch');
  if (patchEl) patchEl.textContent = `国服 ${patchLabel(status?.patch ?? catalog?.patch)}`;
  const notice = footer.querySelector('#sync-notice');
  if (notice) {
    notice.textContent = status?.catalog?.includes('失败')
      ? `${status.catalog} · ${time(status.checkedAt)}`
      : '';
    notice.hidden = !notice.textContent;
  }
}

async function refreshData() {
  if (document.hidden) return;
  try {
    const next = await readJson('status');
    if (!next || JSON.stringify(next) === JSON.stringify(status)) return;
    const sourcesChanged =
      next.build !== status?.build ||
      next.stats !== status?.stats ||
      next.patch !== status?.patch ||
      next.catalog === '已更新';
    if (sourcesChanged) {
      const [nextCatalog, nextStats] = await Promise.all([
        readJson('catalog'),
        readJson('stats'),
      ]);
      catalog = nextCatalog ?? catalog;
      stats = nextStats ?? stats;
    }
    status = next;
    paintStatus();
    if (!main.contains(document.activeElement) && !state.cmdOpen) paint();
  } catch {
    // Keep existing snapshot if temporarily offline.
  }
}

main.innerHTML = '<p class="load">正在加载海斗图谱数据…</p>';
const results = await Promise.allSettled(['catalog', 'stats', 'status'].map(readJson));
[catalog, stats, status] = results.map((r) => (r.status === 'fulfilled' ? r.value : null));

footer.innerHTML =
  '<p id="sync-notice" hidden></p><p><a href="https://communitydragon.org/" target="_blank" rel="noreferrer">CommunityDragon 客户端资料</a><a href="https://github.com/czgreat/aramhex-data" target="_blank" rel="noreferrer">AramHex 国服统计</a><a href="https://creativecommons.org/licenses/by-nc/4.0/" target="_blank" rel="noreferrer">CC BY-NC 4.0</a></p><p>海斗图谱为个人工具项目。Riot Games does not endorse or sponsor this project. League of Legends and Riot Games are trademarks or registered trademarks of Riot Games, Inc.</p>';

paintStatus();
main.setAttribute('aria-busy', 'false');
window.addEventListener('hashchange', route);
document.addEventListener('visibilitychange', refreshData);
setInterval(refreshData, 60_000);
route();

// Progressive enhancement when running inside Electron PC Client (zero cost on H5 web)
if (window.haidouDesktop) {
  import('./desktop-bridge.js?v=20261203v4')
    .then(({ initDesktopBridge }) =>
      initDesktopBridge({
        getHeroName: (hid) => activeStats()?.heroes?.[String(hid)]?.name || String(hid),
        onChampSelectBench: (pool) => {
          clearDraft();
          for (const hid of pool.slice(0, 5)) addToDraft(hid);
          location.hash = '#helper/draft';
          paint();
        },
        onLiveHero: (hid) => {
          const prev = getPicker();
          if (prev.heroId !== String(hid)) {
            updatePicker({ heroId: String(hid), owned: [], slots: ['', '', ''] });
            state.pickerActiveSlot = 0;
          }
          recordRecent(hid);
          location.hash = `#helper/pick/${hid}`;
          paint();
        },
        onAugmentsDetected: ({ heroId, slots, owned }) => {
          const patch = {};
          if (heroId) patch.heroId = String(heroId);
          if (Array.isArray(owned)) patch.owned = owned;
          if (Array.isArray(slots)) patch.slots = slots;
          updatePicker(patch);
          if (Array.isArray(slots) && slots.some(Boolean)) {
            location.hash = heroId ? `#helper/pick/${heroId}` : '#helper/pick';
          }
          paint();
        },
        onDataRefreshed: async () => {
          const fresh = await Promise.allSettled(['catalog', 'stats', 'status'].map(readJson));
          [catalog, stats, status] = fresh.map((r) => (r.status === 'fulfilled' ? r.value : null));
          paintStatus();
          paint();
        },
      }),
    )
    .catch((err) => console.warn('[desktop-bridge] init failed:', err));
}
