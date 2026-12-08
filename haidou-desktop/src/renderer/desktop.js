import {
  SYNERGY_ARCHETYPES,
  archetypePairs,
  relatedAugments,
} from './augment-synergies.js';
import { completeLoadout } from './loadouts.js';
import { matchAugment, matchHero } from './search.js';

const api = window.haidouDesktop;
const workspace = document.getElementById('workspace');
const sbLiveCard = document.getElementById('sb-live-card');
const sbPatch = document.getElementById('sb-patch');
const toastEl = document.getElementById('toast');

const heroRoles = {
  fighter: '战士',
  mage: '法师',
  marksman: '射手',
  tank: '坦克',
  assassin: '刺客',
  support: '辅助',
};
const rarityNames = { silver: '白银', gold: '黄金', prismatic: '棱彩' };
const rarityCls = { 白银: 'silver', 黄金: 'gold', 棱彩: 'prismatic' };
const TIER_ORDER = { S: 0, A: 1, B: 2, C: 3 };

// Crisp 1.5px linear SVG icons (zero system emoji noise)
const SVG_PATHS = {
  search: '<circle cx="9" cy="9" r="5.5" stroke="currentColor" stroke-width="1.6"/><path d="M13.2 13.2L17 17" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
  scan: '<path d="M3.5 7V4.8A1.3 1.3 0 014.8 3.5H7M13 3.5h2.2a1.3 1.3 0 011.3 1.3V7M16.5 13v2.2a1.3 1.3 0 01-1.3 1.3H13M7 16.5H4.8a1.3 1.3 0 01-1.3-1.3V13" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><circle cx="10" cy="10" r="2.1" stroke="currentColor" stroke-width="1.5"/>',
  overlay: '<rect x="3" y="4.2" width="14" height="11.6" rx="2" stroke="currentColor" stroke-width="1.5"/><path d="M6.5 8.5h7" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>',
  play: '<path d="M6.5 4.8l9 5.2-9 5.2V4.8z" fill="currentColor"/>',
  swap: '<path d="M4 7.2h12m0 0l-3-3m3 3l-3 3M16 12.8H4m0 0l3-3m-3 3l3 3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>',
  refresh: '<path d="M15.8 10a5.8 5.8 0 11-1.5-3.9M15.8 4v3h-3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>',
  user: '<circle cx="10" cy="6.8" r="3" stroke="currentColor" stroke-width="1.5"/><path d="M4.5 16.2a5.5 5.5 0 0111 0" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>',
  users: '<circle cx="7.5" cy="7" r="2.5" stroke="currentColor" stroke-width="1.45"/><path d="M3.2 15.5a4.4 4.4 0 018.6 0" stroke="currentColor" stroke-width="1.45" stroke-linecap="round"/><circle cx="13.8" cy="7.6" r="2" stroke="currentColor" stroke-width="1.4"/><path d="M12.5 15.5h4.3a3.3 3.3 0 00-2.6-3.2" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>',
  spark: '<path d="M10 3l1.9 4.7L16.6 9.6l-4.7 1.9L10 16.2l-1.9-4.7-4.7-1.9 4.7-1.9L10 3z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>',
  check: '<path d="M4.5 10.4l3.6 3.6 7.4-7.8" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
  sliders: '<path d="M4 6h12M4 10h12M4 14h12" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><circle cx="7.5" cy="6" r="1.5" fill="currentColor"/><circle cx="13" cy="10" r="1.5" fill="currentColor"/><circle cx="9" cy="14" r="1.5" fill="currentColor"/>',
  chart: '<path d="M3.5 16h13M5.5 13.5v-4m4.5 4V5.5m4.5 8v-6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>',
  alert: '<path d="M10 3.6L17 15.8H3L10 3.6z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M10 8.2v3.2m0 2.1v.2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
  plus: '<path d="M10 4.5v11M4.5 10h11" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
  download: '<path d="M10 3.5v8.5m0 0l-3.2-3.2M10 12l3.2-3.2M4 15.5h12" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>',
  chevronDown: '<path d="M5.5 7.8L10 12.2l4.5-4.4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>',
  chevronUp: '<path d="M5.5 12.2L10 7.8l4.5 4.4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>',
};

function ico(name, size = 14) {
  const path = SVG_PATHS[name] || '';
  return `<span class="ico" aria-hidden="true"><svg viewBox="0 0 20 20" width="${size}" height="${size}" fill="none">${path}</svg></span>`;
}

let appVersion = '2.3.1';
let updateState = null;
let catalog = null;
let stats = null;
let status = null;
let config = null;
let gameState = null;
let dataInfo = null;
let displays = [];
let ocrHealth = { ready: true, label: '本地 OCR 就绪' };
let ownedAugments = [];
let roundHistory = {};
let recommendation = null;
let dynamicLoadouts = null;
let lastOcr = null;
let toastTimer = null;
let lastRenderedViewKey = '';

const ui = {
  view: 'live', // 'live' | 'history' | 'heroes' | 'augments' | 'settings'
  champPreviewHeroId: '',
  champSubTab: 'gear', // 'gear' | 'augments'
  activePlanIdx: 0,
  editingOwnedId: '',
  showAddAug: false,
  addAugQuery: '',
  historyQuery: '',
  historyFilter: 'all', // 'all' | 'haidou'
  historyData: null,
  historyLoading: false,
  historyError: '',
  expandedGameId: '',
  premadesByGame: {},
  heroQuery: '',
  heroRole: '',
  selectedHeroId: '',
  heroSubTab: 'augments',
  heroAugRarity: '',
  augMode: 'all',
  augQuery: '',
  augRarity: '',
  selectedAugId: '',
  selectedArchetype: SYNERGY_ARCHETYPES[0].id,
  manualHeroId: '',
};

const esc = (s = '') =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const pct = (v) => (Number.isFinite(v) ? `${(v * 100).toFixed(2)}%` : '—');
const pctShort = (v) => (Number.isFinite(v) ? `${(v * 100).toFixed(1)}%` : '—');
const patchLabel = (p) => (p ? `${10 + Number(p.split('.')[0])}.${p.split('.')[1]}` : '待更新');

function formatDuration(sec = 0) {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}分${String(rem).padStart(2, '0')}秒`;
}

function formatTimeAgo(ts = 0) {
  if (!ts) return '';
  const diffMin = Math.max(1, Math.round((Date.now() - ts) / 60000));
  if (diffMin < 60) return `${diffMin} 分钟前`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr} 小时前`;
  const d = new Date(ts);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.classList.remove('is-visible');
  }, 2600);
}

function heroTier(rank, total) {
  if (rank <= Math.ceil(total * 0.1)) return 'S';
  if (rank <= Math.ceil(total * 0.3)) return 'A';
  if (rank <= Math.ceil(total * 0.65)) return 'B';
  return 'C';
}

let cachedRankedHeroes = [];
let cachedHeroMap = new Map();
let cachedAllAugments = [];

function rebuildMemoCaches() {
  if (stats?.heroes) {
    const deltas = stats.comparison?.deltas || {};
    cachedRankedHeroes = Object.entries(stats.heroes)
      .map(([id, row]) => ({
        id: String(id),
        ...row,
        deltaWin: deltas[id]?.win_rate ?? null,
      }))
      .sort((a, b) => (b.win_rate ?? 0) - (a.win_rate ?? 0))
      .map((row, i, all) => ({
        ...row,
        winRank: i + 1,
        tier: heroTier(i + 1, all.length),
      }));
    cachedHeroMap = new Map(cachedRankedHeroes.map((h) => [h.id, h]));
  } else {
    cachedRankedHeroes = [];
    cachedHeroMap = new Map();
  }
  if (catalog?.augments) {
    cachedAllAugments = Object.keys(catalog.augments)
      .map(catalogAugment)
      .filter(Boolean)
      .sort((a, b) => (b.stats?.win_rate ?? 0) - (a.stats?.win_rate ?? 0));
  } else {
    cachedAllAugments = [];
  }
}

function getRankedHeroes() { return cachedRankedHeroes; }
function getHeroMap() { return cachedHeroMap; }

function cardData(aid) {
  const rec = catalog?.augments?.[String(aid)];
  if (!rec) return null;
  const mode = rec.modes.KIWI ?? rec.modes.KIWI_JADE;
  return { id: String(aid), ...mode, variant: !rec.modes.KIWI };
}

function catalogAugment(aid) {
  const sid = String(aid);
  const card = cardData(sid);
  const ref = stats?.augments?.[sid];
  if (!card && !ref) return null;
  return {
    id: sid,
    ...card,
    name: card?.name ?? ref.name,
    rarity: card?.rarity ?? rarityNames[ref?.rarity] ?? '',
    icon: card?.icon ?? catalog?.extraIcons?.[sid] ?? '',
    stats: stats?.augment_totals?.[sid] ?? null,
  };
}

function getAllAugments() { return cachedAllAugments; }

function rarityTag(r) {
  if (!r) return '';
  return `<span class="rarity-pill rarity-${rarityCls[r] || 'silver'}">${esc(r)}</span>`;
}

function augIconCls(r) {
  const key = rarityCls[r];
  return key ? `aug-icon aug-rarity-${key}` : 'aug-icon';
}

function augImg(icon, rarity, attrs = '') {
  if (!icon) return '';
  return `<img class="${augIconCls(rarity)}" src="${esc(icon)}" alt="" ${attrs}>`;
}

function tierTag(tier) {
  return `<span class="tier tier-${tier.toLowerCase()}">${tier}</span>`;
}

function buildPreviewLoadoutsForHero(heroId) {
  if (!heroId || !stats?.heroes?.[heroId]) return null;
  const builds = [...(stats.core_builds?.[heroId] || [])]
    .filter((b) => b.games > 0)
    .map((b) => ({ ...b, wr: b.wins / b.games }))
    .sort((a, b) => b.wr - a.wr);
  const meta = stats.item_metadata || {};

  const plans = (builds.length ? builds : [null]).slice(0, 3).map((b, idx) => {
    const entries = completeLoadout(stats, heroId, b?.items);
    let nonBoot = 0;
    const items = entries.map((e, i) => {
      const isBoot = e.label === '鞋子';
      if (!isBoot) nonBoot += 1;
      return {
        id: e.id,
        name: meta[e.id]?.name || e.id,
        icon: meta[e.id]?.icon || '',
        label: e.label,
        slotOrder: i + 1,
        orderLabel: isBoot ? '鞋子' : `第${nonBoot}件`,
        synergyAugments: [],
        bought: false,
        isNext: i === 0,
      };
    });
    return {
      id: `preview-${idx}`,
      title: idx === 0 ? '国服最优出装顺序' : `备选顺序 ${idx}`,
      summary: '基于当前版本国服核心三件套胜率与出装顺序生成，进局选完海克斯后将自动动态调优',
      coreWinRate: b?.wr ?? null,
      matchedAugments: [],
      items,
    };
  });

  return { heroId, ownedAugments: [], plans, primaryPlan: plans[0] || null };
}

function formatOcrStatusText(st) {
  if (!st) return '静默监测就绪 · 弹出海克斯时自动浮出推荐，选完自动更新出装顺序';
  if (!st.ok) return `OCR 提示：${st.error}`;
  if (st.matchedCount > 0) {
    return `已识别 ${st.matchedCount}/${st.slotCount || 3} 张海克斯（${st.elapsedMs}ms）· 按 Alt+1~${st.slotCount || 3} 可秒锁`;
  }
  return st.manual
    ? `本次手动识别未检测到海克斯卡片（${st.elapsedMs}ms）`
    : '静默监测中 · 等待海克斯卡片弹出';
}

function cleanPlanTitle(title = '') {
  return String(title).replace(/^[★✦⚡\s]+/, '');
}

function renderDynamicLoadoutSection(loadoutData, { showBoughtStatus = false } = {}) {
  const plans = loadoutData?.plans || [];
  if (!plans.length) return '';
  const safeIdx = Math.min(ui.activePlanIdx, plans.length - 1);
  const plan = plans[safeIdx] || plans[0];

  return `<div class="card" style="padding:16px 18px;gap:12px">
    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap">
      <div>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          <h3 style="font-size:14.5px;font-weight:650">${esc(cleanPlanTitle(plan.title))}</h3>
          ${plan.coreWinRate ? `<span class="num-win" style="font-size:12px;font-weight:700">核心胜率 ${pct(plan.coreWinRate)}</span>` : ''}
        </div>
        <p class="muted" style="font-size:12px;margin-top:3px">${esc(plan.summary)}</p>
      </div>
      ${
        plans.length > 1
          ? `<div class="pill-row">
              ${plans
                .map(
                  (_p, i) =>
                    `<button type="button" class="pill" data-act="select-plan" data-id="${i}" aria-pressed="${safeIdx === i}">${i === 0 ? '首推顺序' : `备选 ${i}`}</button>`,
                )
                .join('')}
            </div>`
          : ''
      }
    </div>

    <div class="build-order-flow">
      ${plan.items
        .map((it) => {
          const isBought = showBoughtStatus && it.bought;
          const isNext = showBoughtStatus && it.isNext;
          const hasSyn = it.synergyAugments && it.synergyAugments.length > 0;
          const cls = [
            'order-slot',
            isBought ? 'is-bought' : '',
            isNext ? 'is-next' : '',
            !isBought && !isNext && hasSyn ? 'is-synergy' : '',
          ]
            .filter(Boolean)
            .join(' ');
          const stepText = isBought ? '已购' : isNext ? '下一件' : it.orderLabel;
          return `<div class="${cls}">
            <div class="order-step-row">
              <span class="order-step-badge">${esc(stepText)}</span>
              <span class="muted">${esc(it.label)}</span>
            </div>
            ${it.icon ? `<img src="${esc(it.icon)}" alt="">` : ''}
            <strong>${esc(it.name)}</strong>
            ${
              hasSyn
                ? `<span class="order-aug-tag" title="适配海克斯：${esc(it.synergyAugments.map((a) => a.name).join(' + '))}">${esc(it.synergyAugments[0].name)}</span>`
                : `<small class="muted" style="font-size:10px">${isBought ? '装备栏已有' : `顺位 #${it.slotOrder}`}</small>`
            }
          </div>`;
        })
        .join('')}
    </div>
  </div>`;
}

// ==================== SIDEBAR LIVE CARD ====================
function paintSidebar() {
  const verText = `国服 ${patchLabel(status?.patch || catalog?.patch)}`;
  sbPatch.textContent = updateState?.hasUpdate ? `有新版 v${updateState.latestVersion}` : verText;
  sbPatch.style.color = updateState?.hasUpdate ? 'var(--gold-bright)' : '';

  for (const btn of document.querySelectorAll('.sb-nav-item')) {
    if (btn.dataset.view === ui.view) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  }

  const heroMap = getHeroMap();
  const activeHero = heroMap.get(gameState?.heroId || ui.manualHeroId);
  let cls = 'sb-live-card';
  let title = '等待英雄联盟启动';
  let sub = '开游戏后自动识别英雄与海克斯';

  if (gameState?.source === 'simulator') {
    cls += ' is-sim';
    title = `演练模式 · ${gameState.phase === 'ChampSelect' ? '选人阶段' : '对局中'}`;
    sub = activeHero ? `当前英雄：${activeHero.name}（${activeHero.tier}级）` : '正在演练完整对局流程';
  } else if (gameState?.phase === 'InProgress') {
    cls += ' is-live';
    title = activeHero ? `对局中 · ${activeHero.name}` : '对局中（2999 已连接）';
    sub = config?.autoScan ? '海克斯自动识别与追踪运行中' : '手动模式 · 按 F8 识别屏幕';
  } else if (gameState?.phase === 'ChampSelect') {
    cls += ' is-select';
    title = activeHero ? `选人阶段 · ${activeHero.name}` : `选人阶段 · 备选池 ${gameState.benchHeroIds?.length || 0} 位`;
    sub = '已置顶当前选中英雄并同步推荐出装';
  } else if (gameState?.connected) {
    title = `已连接客户端 (${gameState.phase})`;
    sub = '进入大乱斗选人或对局后自动切换';
  } else if (activeHero) {
    cls += ' is-select';
    title = `手动锁定 · ${activeHero.name}`;
    sub = '按 F8 可识别屏幕上任意海克斯';
  }

  sbLiveCard.className = cls;
  sbLiveCard.innerHTML = `
    <div class="sb-live-row"><span class="pulse-dot"></span><span>${esc(title)}</span></div>
    <div class="sb-live-sub">${esc(sub)}</div>
  `;
}

// ==================== VIEW 1: LIVE ASSISTANT ====================
function renderLiveView() {
  const heroMap = getHeroMap();
  const effectiveHeroId = gameState?.heroId || ui.manualHeroId || '';
  const activeHero = effectiveHeroId ? heroMap.get(effectiveHeroId) : null;
  const isSim = gameState?.source === 'simulator';

  const tourBar = isSim
    ? `<div class="tour-strip">
        <div style="font-size:12px">
          <strong style="color:#d8b4fe">演练模式</strong>
          <span class="muted" style="margin-left:8px">按步骤切换，零游戏验证选人出装、自动锁海克斯与重随提示</span>
        </div>
        <div class="cta-row">
          <button class="btn btn-sm ${gameState.phase === 'ChampSelect' ? 'btn-gold' : 'btn-ghost'}" data-sim="champ-select">1. 选人池</button>
          <button class="btn btn-sm btn-ghost" data-sim="champ-select-swap">${ico('swap', 12)} 切英雄</button>
          <button class="btn btn-sm ${gameState.phase === 'InProgress' && !recommendation && !ownedAugments.length ? 'btn-gold' : 'btn-ghost'}" data-sim="in-game">2. 进对局</button>
          <button class="btn btn-sm btn-cyan" data-sim="augment-roll-1">3. 刷第1轮</button>
          <button class="btn btn-sm btn-cyan" data-sim="auto-pick-1">自动选定①</button>
          <button class="btn btn-sm btn-gold" data-sim="augment-roll-2-synergy">4. 第2轮联动</button>
          <button class="btn btn-sm btn-gold" data-sim="auto-pick-2">自动选定②</button>
          <button class="btn btn-sm btn-ghost" data-sim="augment-roll-4">4卡传送门</button>
          <button class="btn btn-sm btn-ghost" data-sim="augment-roll-weak">测重随</button>
          <button class="btn btn-sm btn-ghost" data-sim="reset">退出</button>
        </div>
      </div>`
    : '';

  // CASE A: Champion Select — Current Selected First + Tier Sorted + Integrated Build
  if (gameState?.phase === 'ChampSelect') {
    const curHeroId = String(gameState.heroId || '');
    const poolIds = [
      ...new Set([curHeroId, ...(gameState.cardHeroIds || []), ...(gameState.benchHeroIds || [])].filter(Boolean)),
    ];
    const poolHeroes = poolIds
      .map((id) => heroMap.get(id))
      .filter(Boolean)
      .sort((a, b) => {
        const aCur = a.id === curHeroId ? 0 : 1;
        const bCur = b.id === curHeroId ? 0 : 1;
        if (aCur !== bCur) return aCur - bCur;
        const ta = TIER_ORDER[a.tier] ?? 9;
        const tb = TIER_ORDER[b.tier] ?? 9;
        if (ta !== tb) return ta - tb;
        return (b.win_rate ?? 0) - (a.win_rate ?? 0);
      });

    const curHeroObj = heroMap.get(curHeroId) || poolHeroes[0] || null;
    const highestWinHero = [...poolHeroes].sort((a, b) => (b.win_rate ?? 0) - (a.win_rate ?? 0))[0] || null;
    const bestSwapId =
      highestWinHero &&
      highestWinHero.id !== curHeroId &&
      (!curHeroObj || highestWinHero.win_rate > curHeroObj.win_rate + 0.005)
        ? highestWinHero.id
        : '';

    const viewingId =
      ui.champPreviewHeroId && poolIds.includes(ui.champPreviewHeroId)
        ? ui.champPreviewHeroId
        : curHeroId || poolHeroes[0]?.id || '';
    const viewingHero = heroMap.get(viewingId) || null;
    const isPreviewingOther = Boolean(viewingId && curHeroId && viewingId !== curHeroId);

    const loadoutData =
      viewingId === curHeroId && dynamicLoadouts?.heroId === curHeroId
        ? dynamicLoadouts
        : buildPreviewLoadoutsForHero(viewingId);

    const topAugRows = viewingHero
      ? Object.entries(stats?.hero_augments?.[viewingHero.id] || {})
          .map(([aid, row]) => {
            const card = catalogAugment(aid);
            return {
              id: aid,
              name: card?.name || aid,
              rarity: card?.rarity || '',
              icon: card?.icon || '',
              win_rate: row.low_sample ? null : row.win_rate,
              pick: row.pick,
              low_sample: row.low_sample,
            };
          })
          .filter((r) => !r.low_sample && Number.isFinite(r.win_rate))
          .sort((a, b) => b.win_rate - a.win_rate)
      : [];

    return `<div class="scroll-view">
      ${tourBar}
      <div class="card card-gold">
        <div class="match-header">
          <div>
            <h1 class="onboarding-title">选人备选池与实时出装</h1>
            <p class="onboarding-sub">当前选中英雄固定排第 1 位，其余备选池按 S→C 等级与胜率排序；游戏内切换英雄将自动刷新下方出装</p>
          </div>
          <div class="cta-row">
            ${isPreviewingOther ? '<button class="btn btn-cyan btn-sm" data-act="champ-reset-preview">返回当前选中</button>' : ''}
            ${isSim ? `<button class="btn btn-gold btn-sm" data-sim="champ-select-swap">${ico('swap', 13)} 模拟切换英雄</button>` : ''}
            ${isSim ? '<button class="btn btn-ghost btn-sm" data-sim="in-game">模拟进对局 →</button>' : ''}
          </div>
        </div>

        <div class="champ-pool-strip">
          ${poolHeroes
            .map((h) => {
              const isCurrent = h.id === curHeroId;
              const isViewing = h.id === viewingId;
              const isBestSwap = h.id === bestSwapId;
              const top1 = Object.entries(stats?.hero_augments?.[h.id] || {})
                .filter(([, r]) => !r.low_sample && Number.isFinite(r.win_rate))
                .map(([aid, r]) => ({ wr: r.win_rate, c: catalogAugment(aid) }))
                .filter((x) => x.c)
                .sort((a, b) => b.wr - a.wr)[0];
              return `<button type="button" class="pool-chip${isCurrent ? ' is-current' : ''}${isViewing ? ' is-viewing' : ''}" data-act="champ-preview" data-id="${h.id}">
                <div class="pool-chip-top">
                  ${
                    isCurrent
                      ? '<span class="pool-tag-current">当前选中</span>'
                      : isBestSwap
                        ? '<span class="pool-tag-swap">推荐换拿</span>'
                        : `<span class="muted" style="font-size:11px">排名 #${h.winRank}</span>`
                  }
                  ${tierTag(h.tier)}
                </div>
                <div class="pool-chip-hero">
                  <img src="${esc(h.icon)}" alt="">
                  <div style="min-width:0">
                    <strong style="font-size:13.5px;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(h.name)}</strong>
                    <span class="num-win" style="font-size:11.5px;font-weight:650">胜率 ${pct(h.win_rate)}</span>
                  </div>
                </div>
                ${
                  top1
                    ? `<div style="display:flex;justify-content:space-between;font-size:11px;color:var(--text-soft);padding:3px 6px;border-radius:5px;background:rgba(0,0,0,0.24)">
                        <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(top1.c.name)}</span>
                        <strong class="num-win" style="margin-left:6px">${pctShort(top1.wr)}</strong>
                      </div>`
                    : ''
                }
              </button>`;
            })
            .join('')}
        </div>
      </div>

      ${
        viewingHero
          ? `<div class="card">
              <div class="match-header">
                <div class="match-hero-id">
                  <img src="${esc(viewingHero.icon)}" alt="">
                  <div>
                    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                      <h2 style="font-size:18px;font-weight:700">${esc(viewingHero.name)}</h2>
                      ${tierTag(viewingHero.tier)}
                      ${isPreviewingOther ? '<span class="rarity-pill rarity-gold">备选预览</span>' : '<span class="pool-tag-current">当前已选</span>'}
                      <span class="num-win" style="font-weight:650">胜率 ${pct(viewingHero.win_rate)}</span>
                      <span class="muted" style="font-size:12px">全榜第 ${viewingHero.winRank} 名</span>
                    </div>
                    <p class="muted" style="font-size:12px;margin-top:3px">${esc(viewingHero.title)} · 登场率 ${pct(viewingHero.appearance)}</p>
                  </div>
                </div>
                <div class="pill-row">
                  <button class="pill" data-act="champ-subtab" data-id="gear" aria-pressed="${ui.champSubTab === 'gear'}">推荐出装与核心海克斯</button>
                  <button class="pill" data-act="champ-subtab" data-id="augments" aria-pressed="${ui.champSubTab === 'augments'}">完整海克斯排行 (${topAugRows.length})</button>
                </div>
              </div>

              ${
                ui.champSubTab === 'gear'
                  ? `${renderDynamicLoadoutSection(loadoutData, { showBoughtStatus: false })}
                     <div style="display:flex;flex-direction:column;gap:8px">
                       <div style="display:flex;justify-content:space-between;align-items:center">
                         <strong style="font-size:13px;color:var(--text-soft)">${esc(viewingHero.name)} 核心海克斯 Top 8</strong>
                         <button class="btn btn-ghost btn-sm" data-act="champ-subtab" data-id="augments">查看全部 ${topAugRows.length} 项 →</button>
                       </div>
                       <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(205px,1fr));gap:8px">
                         ${topAugRows
                           .slice(0, 8)
                           .map((r) => {
                             const d = (r.win_rate - viewingHero.win_rate) * 100;
                             return `<div style="display:flex;align-items:center;gap:8px;padding:7px 9px;border-radius:8px;background:var(--surface-inset);border:1px solid var(--line)">
                               ${augImg(r.icon, r.rarity, 'width="28" height="28" style="border-radius:6px;border:1px solid var(--line)"')}
                               <div style="min-width:0;flex:1">
                                 <div style="font-size:12px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(r.name)}</div>
                                 <div style="display:flex;align-items:center;gap:5px;margin-top:2px">${rarityTag(r.rarity)}<span class="num-win" style="font-size:11px;font-weight:650">${pctShort(r.win_rate)}</span><span class="${d >= 0 ? 'num-win' : 'num-loss'}" style="font-size:10.5px">(${d >= 0 ? '+' : ''}${d.toFixed(1)}%)</span></div>
                               </div>
                             </div>`;
                           })
                           .join('')}
                       </div>
                     </div>`
                  : `<table class="aug-table">
                      <thead>
                        <tr><th>海克斯</th><th>组合胜率</th><th>相对胜差</th><th>持有率</th></tr>
                      </thead>
                      <tbody>
                        ${topAugRows
                          .slice(0, 40)
                          .map((r) => {
                            const d = (r.win_rate - viewingHero.win_rate) * 100;
                            return `<tr>
                              <td>
                                <div style="display:flex;align-items:center;gap:8px">
                                  ${augImg(r.icon, r.rarity, 'width="26" height="26" style="border-radius:6px;border:1px solid var(--line)" loading="lazy"')}
                                  <strong>${esc(r.name)}</strong>
                                  ${rarityTag(r.rarity)}
                                </div>
                              </td>
                              <td class="${r.win_rate >= 0.5 ? 'num-win' : ''}" style="font-weight:650">${pct(r.win_rate)}</td>
                              <td class="${d > 0 ? 'num-win' : d < 0 ? 'num-loss' : 'muted'}" style="font-weight:600">${d > 0 ? '+' : ''}${d.toFixed(2)}%</td>
                              <td>${pct(r.pick)}</td>
                            </tr>`;
                          })
                          .join('')}
                      </tbody>
                    </table>`
              }
            </div>`
          : ''
      }
    </div>`;
  }

  // CASE B: In-Game or Manually Locked Hero Workbench
  if (gameState?.phase === 'InProgress' || activeHero || recommendation) {
    const ownedCards = ownedAugments.map(catalogAugment).filter(Boolean);
    const hasOffers = Boolean(recommendation?.offers?.some((o) => !o.empty));
    const activeLoadout =
      dynamicLoadouts?.heroId === effectiveHeroId
        ? dynamicLoadouts
        : recommendation?.dynamicLoadouts || buildPreviewLoadoutsForHero(effectiveHeroId);

    const editingHistory = ui.editingOwnedId ? roundHistory[ui.editingOwnedId] : null;
    const fixCandidates = editingHistory?.offerIds
      ? editingHistory.offerIds.map(catalogAugment).filter(Boolean)
      : [];

    const addSearchList = ui.showAddAug
      ? getAllAugments()
          .filter((a) => !ownedAugments.includes(a.id) && (!ui.addAugQuery.trim() || matchAugment(ui.addAugQuery, a) > 0))
          .slice(0, 8)
      : [];

    const rerollHtml =
      hasOffers && recommendation?.rerollAdvice?.shouldReroll
        ? `<div class="reroll-banner">
            <span style="display:inline-flex;align-items:center;gap:7px">${ico('alert', 15)} 建议重随：${esc(recommendation.rerollAdvice.reason)}</span>
            <span class="muted" style="font-size:11.5px">重随后自动或按 F8 重新评估</span>
          </div>`
        : '';

    const isFourOffers =
      (recommendation?.slotCount || 0) >= 4 ||
      (recommendation?.offers?.filter((o) => o && !o.empty).length || 0) >= 4;

    const offersHtml = hasOffers
      ? `${rerollHtml}
        <div class="offers-grid${isFourOffers ? ' has-four' : ''}">
          ${recommendation.offers
            .map((o, idx) => {
              if (o.empty) return '';
              const isBest = o.verdict === 'best';
              const deltaStr = Number.isFinite(o.delta)
                ? `${o.delta > 0 ? '+' : ''}${o.delta.toFixed(2)}%`
                : '—';
              return `<article class="offer-card${isBest ? ' is-best' : ''}">
                <div style="display:flex;justify-content:space-between;align-items:center">
                  ${
                    isBest
                      ? '<span class="verdict-tag verdict-best">推荐首选</span>'
                      : o.verdict === 'second'
                        ? '<span class="verdict-tag verdict-second">备选次优</span>'
                        : `<span class="muted" style="font-size:11px">卡位 ${idx + 1}</span>`
                  }
                  ${rarityTag(o.rarity)}
                </div>
                <div class="offer-head">
                  ${augImg(o.icon, o.rarity)}
                  <div>
                    <strong style="font-size:14.5px">${esc(o.name)}</strong>
                    <div class="muted" style="font-size:11px">选完自动锁定 · 或按 Alt+${idx + 1}</div>
                  </div>
                </div>
                <div class="metrics-3">
                  <div><small>${o.hasHeroWin ? '组合胜率' : '全英雄胜'}</small><strong class="${(o.effectiveWin ?? 0) >= 0.5 ? 'num-win' : ''}">${pct(o.effectiveWin)}</strong></div>
                  <div><small>相对胜差</small><strong class="${o.delta > 0 ? 'num-win' : o.delta < 0 ? 'num-loss' : ''}">${deltaStr}</strong></div>
                  <div><small>持有率</small><strong>${pct(o.pick)}</strong></div>
                </div>
                ${
                  o.synergies?.length
                    ? `<div class="synergy-box"><strong>强联动 · ${esc(o.synergies.map((s) => s.name).join(' + '))}</strong><br>${esc(o.synergies[0].reason)}</div>`
                    : ''
                }
                <p style="font-size:12px;color:var(--text-soft);line-height:1.48">${esc(o.reason)}</p>
                <button class="btn btn-sm ${isBest ? 'btn-gold' : 'btn-cyan'}" style="margin-top:auto" data-act="lock-owned" data-id="${o.id}">${ico('check', 13)} 锁定为已选</button>
              </article>`;
            })
            .join('')}
        </div>`
      : `<div style="padding:20px 16px;text-align:center;border-radius:10px;border:1px dashed var(--line-strong);background:var(--surface-inset)">
          <strong style="font-size:14px;color:var(--text)">等待海克斯三选一刷新</strong>
          <p class="muted" style="margin:6px auto 13px;max-width:520px;font-size:12px;line-height:1.55">
            游戏内弹出三选一/四选一时会自动浮出高清胜率悬浮卡；选定关闭界面后自动同步至已选（或按 Alt+1~4 秒锁）并实时按流派重排出装顺序。
          </p>
          <div class="cta-row" style="justify-content:center">
            <button class="btn btn-gold btn-sm" data-act="open-demo">${ico('play', 12)} 打开三选一测试页</button>
            <button class="btn btn-cyan btn-sm" data-sim="augment-roll-1">${ico('spark', 13)} 模拟第 1 轮</button>
            <button class="btn btn-ghost btn-sm" data-act="scan-now">${ico('scan', 13)} 识别屏幕 (F8)</button>
          </div>
        </div>`;

    return `<div class="scroll-view">
      ${tourBar}
      <div class="card card-gold">
        <div class="match-header">
          <div class="match-hero-id">
            ${activeHero ? `<img src="${esc(activeHero.icon)}" alt="">` : ''}
            <div>
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                <h2 style="font-size:18px;font-weight:700">${activeHero ? esc(activeHero.name) : '全英雄通用识别模式'}</h2>
                ${activeHero ? tierTag(activeHero.tier) : ''}
                ${activeHero ? `<span class="num-win" style="font-weight:650">胜率 ${pct(activeHero.win_rate)}</span>` : ''}
                ${gameState?.items?.length ? `<span class="rarity-pill rarity-silver">已购 ${gameState.items.length} 件</span>` : ''}
              </div>
              <p id="ocr-status-line" class="muted" style="font-size:12px;margin-top:3px">
                ${esc(formatOcrStatusText(lastOcr))}
              </p>
            </div>
          </div>
          <div class="cta-row">
            <button class="btn btn-gold btn-sm" data-act="scan-now">${ico('scan', 13)} 识别 (F8)</button>
            <button class="btn btn-ghost btn-sm" data-act="toggle-overlay">${ico('overlay', 13)} 悬浮窗 (Alt+X)</button>
            <button class="btn btn-ghost btn-sm" data-act="clear-live-hero">返回首页</button>
          </div>
        </div>

        <div class="owned-strip">
          <span style="font-size:12px;font-weight:600;color:var(--text-soft)">本局已选海克斯 (${ownedCards.length}/4)</span>
          ${
            ownedCards.length
              ? ownedCards
                  .map((c) => {
                    const rh = roundHistory[c.id];
                    const canFix = Boolean(rh?.offerIds?.length > 1);
                    return `<span class="owned-chip${canFix ? ' is-clickable' : ''}" ${canFix ? `data-act="toggle-fix-owned" data-id="${c.id}" title="点击可一键纠偏切换同轮海克斯"` : ''}>
                      ${augImg(c.icon, c.rarity, 'style="border:1px solid var(--line)"')}
                      <span>${esc(c.name)}</span>
                      ${rh?.autoLocked ? '<span class="owned-auto-tag">自动</span>' : ''}
                      <button type="button" data-act="remove-owned" data-id="${c.id}" title="移除">×</button>
                    </span>`;
                  })
                  .join('')
              : '<span class="muted" style="font-size:12px">选好海克斯后自动同步至此，并实时重排下方最优出装</span>'
          }
          <div style="margin-left:auto;display:flex;gap:6px">
            ${ownedCards.length < 4 ? `<button class="btn btn-ghost btn-sm" data-act="toggle-add-aug">${ui.showAddAug ? '收起' : `${ico('plus', 12)} 手动添加`}</button>` : ''}
            ${ownedCards.length ? '<button class="btn btn-ghost btn-sm" data-act="reset-owned">重置</button>' : ''}
          </div>
        </div>

        ${
          ui.editingOwnedId && fixCandidates.length > 1
            ? `<div class="owned-fix-bar">
                <strong style="color:var(--gold-bright)">快速纠偏（如与实际选择不同，点此 1 秒切换）：</strong>
                ${fixCandidates
                  .map(
                    (c) =>
                      `<button type="button" class="btn btn-sm ${c.id === ui.editingOwnedId ? 'btn-gold' : 'btn-ghost'}" data-act="replace-owned" data-old="${esc(ui.editingOwnedId)}" data-id="${c.id}">${esc(c.name)}</button>`,
                  )
                  .join('')}
                <button type="button" class="btn btn-ghost btn-sm" style="margin-left:auto" data-act="close-fix-owned">确认无误</button>
              </div>`
            : ''
        }

        ${
          ui.showAddAug
            ? `<div class="owned-fix-bar" style="flex-direction:column;align-items:stretch">
                <input class="input" data-input="addAugQuery" value="${esc(ui.addAugQuery)}" placeholder="输入海克斯名称或拼音首字母（如 zg、珠光、关键暴击）…">
                <div class="pill-row">
                  ${addSearchList
                    .map(
                      (a) =>
                        `<button type="button" class="pill" data-act="add-owned-manual" data-id="${a.id}">+ ${esc(a.name)} (${esc(a.rarity)})</button>`,
                    )
                    .join('') || '<span class="muted">无匹配项</span>'}
                </div>
              </div>`
            : ''
        }

        ${offersHtml}
      </div>

      ${renderDynamicLoadoutSection(activeLoadout, {
        showBoughtStatus: gameState?.phase === 'InProgress',
      })}
    </div>`;
  }

  // CASE C: Default Clean Onboarding Dashboard
  const topHeroes = getRankedHeroes().slice(0, 8);
  const patchText = patchLabel(status?.patch || catalog?.patch);
  const matchesText = stats?.matches ? `${Math.round(stats.matches / 10000)} 万场` : '已就绪';

  return `<div class="scroll-view">
    <div class="dash-hero">
      <section class="card card-gold">
        <div>
          <h1 class="onboarding-title">海斗实时决策助手</h1>
          <p class="onboarding-sub" style="margin-top:6px">
            纯外置只读架构（零内存注入）。选人即看推荐出装，局内自动追踪已选海克斯并实时重排出装顺序，内置战绩复盘与开黑识别。
          </p>
        </div>

        <div class="steps-grid">
          <div class="step-box">
            <span class="step-num">01</span>
            <strong>选人即看推荐出装</strong>
            <p>当前选中英雄置顶第 1 位，其余备选按 S→C 等级排序，换英雄时出装实时刷新。</p>
          </div>
          <div class="step-box">
            <span class="step-num">02</span>
            <strong>极简浮窗与动态出装</strong>
            <p>三选一仅在卡顶浮出 1~2 行紧凑胜率；选完自动锁定并按适配海克斯重排出装顺序。</p>
          </div>
          <div class="step-box">
            <span class="step-num">03</span>
            <strong>战绩复盘与开黑识别</strong>
            <p>查询自己或任意玩家过往战绩、海克斯选取、搭子红黑榜与双方 10 人开黑车队。</p>
          </div>
        </div>

        <div class="cta-row">
          <button class="btn btn-gold btn-lg" data-sim="champ-select">${ico('play', 13)} 一键演练完整一局</button>
          <button class="btn btn-ghost btn-lg" data-act="go-history-demo">${ico('chart', 14)} 预览战绩与开黑识别</button>
          <button class="btn btn-ghost" data-act="open-demo">${ico('scan', 14)} 实测本地 OCR</button>
        </div>
      </section>

      <aside class="card">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <h3 style="font-size:14px;font-weight:650">运行环境</h3>
          <button class="btn btn-ghost btn-sm" data-act="go-settings">设置</button>
        </div>
        <div class="checklist">
          <div class="check-row">
            <span class="check-left">国服数据（${esc(patchText)}）</span>
            <span class="check-badge ok">${esc(matchesText)}</span>
          </div>
          <div class="check-row">
            <span class="check-left">本地 OCR 引擎</span>
            <span class="check-badge ${ocrHealth.ready ? 'ok' : 'warn'}">${esc(ocrHealth.label)}</span>
          </div>
          <div class="check-row">
            <span class="check-left">极简游戏悬浮窗</span>
            <span class="check-badge ${config?.overlayEnabled ? 'ok' : 'wait'}">${config?.overlayEnabled ? '已启用' : '已关闭'}</span>
          </div>
          <div class="check-row">
            <span class="check-left">英雄联盟客户端</span>
            <span class="check-badge ${gameState?.connected ? 'ok' : 'wait'}">${gameState?.connected ? '已连接' : '等待启动'}</span>
          </div>
        </div>
        <p class="muted" style="font-size:11.5px;line-height:1.5">
          未启动游戏时，可通过「一键演练」或「预览战绩」直接验证所有选人、出装与悬浮窗交互。
        </p>
      </aside>
    </div>

    <section class="card">
      <div style="display:flex;justify-content:space-between;align-items:center">
        <div>
          <h3 style="font-size:14.5px;font-weight:650">快速进入英雄出装工作台</h3>
          <p class="muted" style="font-size:12px;margin-top:2px">任选本期 S 级英雄，自由组合海克斯查看动态最优出装顺序</p>
        </div>
        <button class="btn btn-ghost btn-sm" data-act="go-heroes">全部 ${getRankedHeroes().length} 位英雄 →</button>
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(136px,1fr));gap:8px">
        ${topHeroes
          .map(
            (h) => `<button class="master-item" style="border:1px solid var(--line);background:var(--surface-inset);padding:8px 9px" data-act="set-live-hero" data-id="${h.id}">
              <img src="${esc(h.icon)}" alt="">
              <span class="master-item-info">
                <strong>${esc(h.name)}</strong>
                <small class="num-win" style="font-weight:650">${pct(h.win_rate)}</small>
              </span>
            </button>`,
          )
          .join('')}
      </div>
    </section>
  </div>`;
}

// ==================== VIEW 2: MATCH HISTORY & PREMADE ANALYSIS ====================
async function loadCurrentHistory() {
  ui.historyLoading = true;
  ui.historyError = '';
  paint();
  const res = await api.getCurrentMatchHistory();
  ui.historyLoading = false;
  if (res?.error) {
    ui.historyError = res.error;
  } else {
    ui.historyData = res;
    ui.expandedGameId = res?.matches?.[0]?.gameId || '';
    ui.premadesByGame = {};
    if (ui.expandedGameId && res?.matches?.[0]) triggerPremadeAnalysis(res.matches[0]);
  }
  paint();
}

async function searchSummonerHistory(query) {
  const q = String(query || '').trim();
  if (!q) return showToast('请输入召唤师名或 游戏名#编号');
  ui.historyLoading = true;
  ui.historyError = '';
  paint();
  const res = await api.searchMatchHistory(q);
  ui.historyLoading = false;
  if (res?.error) {
    ui.historyError = res.error;
    showToast(res.error);
  } else {
    ui.historyData = res;
    ui.expandedGameId = res?.matches?.[0]?.gameId || '';
    ui.premadesByGame = {};
    if (ui.expandedGameId && res?.matches?.[0]) triggerPremadeAnalysis(res.matches[0]);
  }
  paint();
}

async function loadHistoryByPuuid(puuid, fallbackName = '') {
  if (!puuid || String(puuid).startsWith('demo-')) {
    showToast('当前为演示数据，启动 LOL 后点击任意真实玩家即可跳转查询');
    return;
  }
  ui.historyLoading = true;
  ui.historyError = '';
  paint();
  const res = await api.getMatchHistoryByPuuid(puuid);
  ui.historyLoading = false;
  if (res?.error) {
    ui.historyError = res.error;
    showToast(`查询 ${fallbackName || '该玩家'} 失败：${res.error}`);
  } else {
    ui.historyData = res;
    ui.expandedGameId = res?.matches?.[0]?.gameId || '';
    ui.premadesByGame = {};
    if (ui.expandedGameId && res?.matches?.[0]) triggerPremadeAnalysis(res.matches[0]);
  }
  paint();
}

async function loadDemoHistory() {
  ui.historyLoading = false;
  ui.historyError = '';
  const demo = await api.getDemoMatchHistory();
  ui.historyData = demo;
  ui.expandedGameId = demo?.matches?.[0]?.gameId || '';
  ui.premadesByGame = {};
  if (demo?.demoPremades) {
    for (const [gid, data] of Object.entries(demo.demoPremades)) {
      ui.premadesByGame[gid] = { loading: false, data, error: '' };
    }
  }
  paint({ animate: true });
}

async function triggerPremadeAnalysis(match) {
  if (!match?.gameId) return;
  const gid = match.gameId;
  if (ui.premadesByGame[gid]?.data || ui.premadesByGame[gid]?.loading) return;
  if (match.premades) {
    ui.premadesByGame[gid] = { loading: false, data: match.premades, error: '' };
    return;
  }
  if (ui.historyData?.isDemo) {
    const demoPre = ui.historyData.demoPremades?.[gid] || { groups: [], memberToGroup: {}, hiddenCount: 0 };
    ui.premadesByGame[gid] = { loading: false, data: demoPre, error: '' };
    return;
  }

  ui.premadesByGame[gid] = { loading: true, data: null, error: '' };
  paint();
  const res = await api.analyzeMatchPremades(gid, match.participants);
  ui.premadesByGame[gid] = res?.error
    ? { loading: false, data: null, error: res.error }
    : { loading: false, data: res, error: '' };
  paint();
}

function renderMatchHistoryView() {
  const data = ui.historyData;
  const allMatches = data?.matches || [];
  const filteredMatches =
    ui.historyFilter === 'haidou'
      ? allMatches.filter((m) => m.isHaidou || m.isAram)
      : allMatches;

  const summary = data?.summary;
  const buddySet = new Map((summary?.buddies || []).map((b) => [b.puuid, b]));

  const renderTeamBlock = (title, isBlue, players, premadeInfo) => `
    <div class="mh-team-block">
      <div class="mh-team-head ${isBlue ? 'is-blue' : 'is-red'}">
        <span>${title}（${players[0]?.win ? '胜利' : '失败'}）</span>
        <span>KDA / 伤害 · 海克斯选取 · 出装</span>
      </div>
      ${players
        .map((p) => {
          const grp = premadeInfo?.memberToGroup?.[p.puuid];
          return `<div class="mh-player-row${p.isTarget ? ' is-target' : ''}">
            <div style="display:flex;align-items:center;gap:8px;min-width:0">
              ${p.heroIcon ? `<img src="${esc(p.heroIcon)}" width="30" height="30" style="border-radius:7px;border:1px solid var(--line);flex:none">` : ''}
              <div style="min-width:0;display:flex;flex-direction:column;gap:2px">
                <button type="button" class="mh-player-link" data-act="mh-inspect-player" data-id="${esc(p.puuid)}" data-name="${esc(p.displayName)}" title="点击查询 ${esc(p.displayName)} 战绩">${esc(p.displayName)}</button>
                <div style="display:flex;align-items:center;gap:5px">
                  <span class="muted" style="font-size:11px">${esc(p.heroName)}</span>
                  ${grp ? `<span class="premade-pill pm-${grp.colorIndex}" title="近期共同同队 ${grp.coGames} 场：${esc(grp.memberNames.join('、'))}">${esc(grp.label)}</span>` : ''}
                </div>
              </div>
            </div>
            <div style="font-variant-numeric:tabular-nums">
              <strong>${p.kills} / <span class="num-loss">${p.deaths}</span> / ${p.assists}</strong>
              <div class="muted" style="font-size:10.5px">KDA ${p.kda}</div>
            </div>
            <div style="font-variant-numeric:tabular-nums">
              <span>${(p.damage / 1000).toFixed(1)}k</span>
              <div class="muted" style="font-size:10.5px">伤害</div>
            </div>
            <div class="mh-aug-strip">
              ${
                p.augments?.length
                  ? p.augments
                      .map(
                        (a) => `<span class="mh-aug-chip" title="${esc(a.name)} (${esc(a.rarity)})">
                          ${augImg(a.icon, a.rarity, 'style="border:1px solid var(--line)"')}
                          <span>${esc(a.name)}</span>
                        </span>`,
                      )
                      .join('')
                  : '<span class="muted" style="font-size:11px">无海克斯记录</span>'
              }
            </div>
            <div class="mh-items-mini">
              ${(p.items || [])
                .slice(0, 6)
                .map((it) => (it.icon ? `<img src="${esc(it.icon)}" title="${esc(it.name)}" alt="">` : ''))
                .join('')}
            </div>
          </div>`;
        })
        .join('')}
    </div>`;

  let bodyHtml = '';
  if (ui.historyLoading) {
    bodyHtml = `<div class="card" style="padding:44px;text-align:center">
      <strong style="color:var(--text);font-size:14.5px">正在读取本地战绩与海克斯详情…</strong>
      <p class="muted" style="margin-top:6px;font-size:12px">通过只读 LCU 接口拉取近 20 场完整对局与搭子统计</p>
    </div>`;
  } else if (!data) {
    bodyHtml = `<div class="card card-gold" style="padding:36px 24px;text-align:center;align-items:center">
      <h2 style="font-size:17px;font-weight:700">${ui.historyError ? '未检测到英雄联盟客户端' : '过往战绩与开黑车队查询'}</h2>
      <p class="muted" style="max-width:500px;line-height:1.6">
        ${ui.historyError ? esc(ui.historyError) : '启动英雄联盟后将自动通过本地只读接口拉取近 20 场战绩，无需配置 Key。'}<br>
        当前未开游戏时，可直接预览示例战绩体验复盘看板与 10 人开黑车队识别。
      </p>
      <div class="cta-row" style="justify-content:center;margin-top:6px">
        <button class="btn btn-gold" data-act="mh-load-mine">${ico('refresh', 13)} 重新读取当前账号</button>
        <button class="btn btn-ghost" data-act="mh-load-demo">${ico('chart', 13)} 预览示例战绩</button>
      </div>
    </div>`;
  } else {
    bodyHtml = `
      ${
        data.isDemo
          ? `<div class="tour-strip">
              <div style="font-size:12px"><strong style="color:#d8b4fe">战绩演示数据</strong><span class="muted" style="margin-left:8px">启动 LOL 后点「我的战绩」即可切换读取真实对局</span></div>
              <button class="btn btn-gold btn-sm" data-act="mh-load-mine">${ico('refresh', 12)} 读取真实战绩</button>
            </div>`
          : ''
      }

      <div class="review-grid">
        <div class="review-box" style="border-color:var(--line-gold)">
          <h4><span>战绩总览</span><span class="muted">近 ${summary.totalGames} 场</span></h4>
          <div>
            <strong style="font-size:15.5px;color:var(--text)">${esc(data.summoner.displayName)}</strong>
            ${data.summoner.summonerLevel ? `<div class="muted" style="font-size:11.5px;margin-top:2px">Lv.${data.summoner.summonerLevel}</div>` : ''}
          </div>
          <div class="metrics-3" style="grid-template-columns:repeat(2,1fr)">
            <div><small>近期胜率</small><strong class="${summary.winRate >= 0.5 ? 'num-win' : 'num-loss'}">${pctShort(summary.winRate)}</strong></div>
            <div><small>战绩</small><strong>${summary.wins}胜 ${summary.losses}负</strong></div>
          </div>
          <div class="muted" style="font-size:11.5px">场均 ${summary.avgKills} / ${summary.avgDeaths} / ${summary.avgAssists} · KDA <strong style="color:var(--text)">${summary.avgKda}</strong></div>
        </div>

        <div class="review-box">
          <h4><span>本命英雄</span><span class="muted">近期常用</span></h4>
          ${
            summary.topHeroes.length
              ? summary.topHeroes
                  .slice(0, 3)
                  .map(
                    (h) => `<div class="buddy-row">
                      <div style="display:flex;align-items:center;gap:7px">
                        ${h.icon ? `<img src="${esc(h.icon)}" width="24" height="24" style="border-radius:6px">` : ''}
                        <div><strong>${esc(h.name)}</strong><div class="muted" style="font-size:10.5px">${h.games}场 · KDA ${h.kda}</div></div>
                      </div>
                      <strong class="${h.winRate >= 0.5 ? 'num-win' : 'num-loss'}">${pctShort(h.winRate)}</strong>
                    </div>`,
                  )
                  .join('')
              : '<span class="muted" style="font-size:12px">暂无足够对局</span>'
          }
        </div>

        <div class="review-box">
          <h4><span>本命海克斯</span><span class="muted">高频选取</span></h4>
          ${
            summary.topAugments.length
              ? summary.topAugments
                  .slice(0, 3)
                  .map(
                    (a) => `<div class="buddy-row">
                      <div style="display:flex;align-items:center;gap:7px;min-width:0">
                        ${augImg(a.icon, a.rarity, 'width="24" height="24" style="border-radius:50%;border:1px solid var(--line)"')}
                        <div style="min-width:0">
                          <strong style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(a.name)}</strong>
                          <div class="muted" style="font-size:10.5px">选过 ${a.games} 次</div>
                        </div>
                      </div>
                      <strong class="${a.winRate >= 0.5 ? 'num-win' : 'num-loss'}">${pctShort(a.winRate)}</strong>
                    </div>`,
                  )
                  .join('')
              : '<span class="muted" style="font-size:12px">近期暂无海克斯对局</span>'
          }
        </div>

        <div class="review-box">
          <h4><span>搭子红黑榜</span><span class="muted">同队 ≥2 场</span></h4>
          ${
            summary.buddies.length
              ? summary.buddies
                  .slice(0, 3)
                  .map(
                    (b) => `<div class="buddy-row">
                      <div style="min-width:0">
                        <button type="button" class="mh-player-link" style="font-size:12px;max-width:128px" data-act="mh-inspect-player" data-id="${esc(b.puuid)}" data-name="${esc(b.displayName)}">${esc(b.displayName)}</button>
                        <div class="muted" style="font-size:10.5px">同队 ${b.games} 场 · 胜率 <strong class="${b.winRate >= 0.5 ? 'num-win' : 'num-loss'}">${pctShort(b.winRate)}</strong></div>
                      </div>
                      <span class="buddy-tag is-${b.badgeType}">${esc(b.tag)}</span>
                    </div>`,
                  )
                  .join('')
              : '<span class="muted" style="font-size:12px">近 20 场多为单排</span>'
          }
        </div>
      </div>

      <div class="mh-list">
        ${
          filteredMatches.length
            ? filteredMatches
                .map((m) => {
                  const me = m.me;
                  if (!me) return '';
                  const expanded = ui.expandedGameId === m.gameId;
                  const pmState = ui.premadesByGame[m.gameId];
                  const pmData = pmState?.data;
                  const knownBuddiesInMatch = (m.participants || []).filter(
                    (p) => p.teamId === me.teamId && p.puuid !== me.puuid && buddySet.has(p.puuid),
                  );
                  const blueTeam = (m.participants || []).filter((p) => p.teamId === 100);
                  const redTeam = (m.participants || []).filter((p) => p.teamId === 200);

                  return `<article class="mh-card ${me.win ? 'is-win' : 'is-loss'}">
                    <div class="mh-card-head" data-act="mh-toggle-game" data-id="${esc(m.gameId)}">
                      <div>
                        <strong class="${me.win ? 'num-win' : 'num-loss'}" style="font-size:13.5px">${me.win ? '胜利' : '失败'}</strong>
                        <div style="font-size:11.5px;color:var(--text-soft);margin-top:2px">${esc(m.modeLabel)}</div>
                        <div class="muted" style="font-size:10.5px;margin-top:2px">${formatDuration(m.gameDuration)} · ${formatTimeAgo(m.gameCreation)}</div>
                      </div>

                      <div style="display:flex;align-items:center;gap:9px">
                        ${me.heroIcon ? `<img src="${esc(me.heroIcon)}" width="38" height="38" style="border-radius:8px;border:1px solid var(--line-strong)">` : ''}
                        <div>
                          <strong style="font-size:13.5px">${esc(me.heroName)}</strong>
                          <div style="font-size:12px;font-variant-numeric:tabular-nums"><strong>${me.kills} / <span class="num-loss">${me.deaths}</span> / ${me.assists}</strong></div>
                          <div class="muted" style="font-size:10.5px">KDA ${me.kda} · ${(me.damage / 1000).toFixed(1)}k 伤</div>
                        </div>
                      </div>

                      <div class="mh-items-mini" style="flex-wrap:wrap;max-width:108px">
                        ${(me.items || [])
                          .slice(0, 6)
                          .map((it) => (it.icon ? `<img src="${esc(it.icon)}" title="${esc(it.name)}" alt="">` : ''))
                          .join('')}
                      </div>

                      <div style="display:flex;flex-direction:column;gap:5px">
                        <div class="mh-aug-strip">
                          ${
                            me.augments?.length
                              ? me.augments
                                  .map(
                                    (a) => `<span class="mh-aug-chip">
                                      ${augImg(a.icon, a.rarity, 'style="border:1px solid var(--line)"')}
                                      <span>${esc(a.name)}</span>
                                    </span>`,
                                  )
                                  .join('')
                              : '<span class="muted" style="font-size:11.5px">本局无海克斯强化</span>'
                          }
                        </div>
                        ${
                          knownBuddiesInMatch.length
                            ? `<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                                <span class="premade-pill pm-0">${ico('users', 11)} 与 ${knownBuddiesInMatch.map((b) => esc(b.displayName.split('#')[0])).join('、')} 开黑 (${knownBuddiesInMatch.length + 1}排)</span>
                              </div>`
                            : ''
                        }
                      </div>

                      <span class="btn btn-ghost btn-sm">${expanded ? `收起 ${ico('chevronUp', 12)}` : `详情与开黑 ${ico('chevronDown', 12)}`}</span>
                    </div>

                    ${
                      expanded
                        ? `<div class="mh-detail">
                            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">
                              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                                <strong style="font-size:12px;color:var(--text-soft)">本局开黑车队识别：</strong>
                                ${
                                  pmState?.loading
                                    ? '<span class="muted" style="font-size:12px">正在并发比对 10 名玩家近 15 场同队记录…</span>'
                                    : pmData?.groups?.length
                                      ? pmData.groups
                                          .map(
                                            (g) =>
                                              `<span class="premade-pill pm-${g.colorIndex}">${ico('users', 11)} ${esc(g.label)}：${esc(g.memberNames.map((n) => n.split('#')[0]).join(' + '))}</span>`,
                                          )
                                          .join('')
                                      : '<span class="muted" style="font-size:12px">未检测到明显多排车队（均为单排或隐藏战绩）</span>'
                                }
                              </div>
                              ${
                                pmData?.hiddenCount > 0
                                  ? `<span class="muted" style="font-size:11px">注：${pmData.hiddenCount} 位玩家隐藏了战绩，已基于公开记录分析</span>`
                                  : ''
                              }
                            </div>

                            ${blueTeam.length ? renderTeamBlock('蓝色方', true, blueTeam, pmData) : ''}
                            ${redTeam.length ? renderTeamBlock('红色方', false, redTeam, pmData) : ''}
                          </div>`
                        : ''
                    }
                  </article>`;
                })
                .join('')
            : '<div class="card" style="text-align:center;padding:28px"><span class="muted">当前筛选模式下暂无对局记录</span></div>'
        }
      </div>`;
  }

  return `<div class="scroll-view">
    <div class="card" style="padding:12px 15px;gap:10px">
      <div class="mh-toolbar">
        <input class="input" style="max-width:290px" data-input="historyQuery" value="${esc(ui.historyQuery)}" placeholder="搜召唤师名或 Riot ID（如 名字#编号）…">
        <button class="btn btn-gold" data-act="mh-search">${ico('search', 13)} 查询</button>
        <button class="btn btn-ghost" data-act="mh-load-mine">${ico('user', 13)} 我的战绩</button>
        <div class="pill-row" style="margin-left:auto">
          <button class="pill" data-act="mh-filter" data-id="all" aria-pressed="${ui.historyFilter === 'all'}">全部 (${allMatches.length})</button>
          <button class="pill" data-act="mh-filter" data-id="haidou" aria-pressed="${ui.historyFilter === 'haidou'}">仅海克斯/大乱斗</button>
          <button class="btn btn-ghost btn-sm" data-act="mh-load-demo">示例数据</button>
        </div>
      </div>
    </div>
    ${bodyHtml}
  </div>`;
}

// ==================== VIEW 3: DESKTOP SPLIT-PANE HEROES ====================
function renderHeroesSplitView() {
  const all = getRankedHeroes();
  const filtered = all.filter(
    (h) => (!ui.heroRole || h.roles?.includes(ui.heroRole)) && matchHero(ui.heroQuery, h) > 0,
  );
  if (ui.heroQuery.trim()) {
    filtered.sort((a, b) => matchHero(ui.heroQuery, b) - matchHero(ui.heroQuery, a) || a.winRank - b.winRank);
  }

  const selected =
    filtered.find((h) => h.id === ui.selectedHeroId) ||
    all.find((h) => h.id === ui.selectedHeroId) ||
    filtered[0] ||
    all[0];
  if (selected) ui.selectedHeroId = selected.id;

  const listHtml = filtered.length
    ? filtered
        .map(
          (h) => `<button type="button" class="master-item${selected?.id === h.id ? ' is-selected' : ''}" data-act="select-hero" data-id="${h.id}">
            <img src="${esc(h.icon)}" alt="" loading="lazy">
            <span class="master-item-info">
              <strong>${esc(h.name)}</strong>
              <small>${(h.roles || []).map((r) => heroRoles[r]).filter(Boolean).join(' · ')}</small>
            </span>
            ${tierTag(h.tier)}
            <span class="master-item-stat ${h.win_rate >= 0.5 ? 'num-win' : ''}">${pct(h.win_rate)}</span>
          </button>`,
        )
        .join('')
    : '<p class="muted" style="padding:16px;text-align:center">没有匹配的英雄</p>';

  let detailHtml = '<div class="boot-load">请选择左侧英雄</div>';
  if (selected) {
    const augRows = Object.entries(stats?.hero_augments?.[selected.id] || {})
      .map(([aid, row]) => {
        const card = catalogAugment(aid);
        return {
          id: aid,
          name: card?.name || aid,
          rarity: card?.rarity || '',
          icon: card?.icon || '',
          win_rate: row.low_sample ? null : row.win_rate,
          pick: row.pick,
          low_sample: row.low_sample,
        };
      })
      .filter((r) => !ui.heroAugRarity || r.rarity === ui.heroAugRarity)
      .sort((a, b) => (b.win_rate ?? -1) - (a.win_rate ?? -1));

    const builds = [...(stats?.core_builds?.[selected.id] || [])]
      .map((b) => ({ ...b, wr: b.wins / b.games }))
      .sort((a, b) => b.wr - a.wr);
    const plans = (builds.length ? builds : [null]).slice(0, 3).map((b) => ({
      build: b,
      entries: completeLoadout(stats, selected.id, b?.items),
    }));

    detailHtml = `
      <div class="card card-gold">
        <div class="match-header">
          <div class="match-hero-id">
            <img src="${esc(selected.icon)}" alt="">
            <div>
              <div style="display:flex;align-items:center;gap:8px">
                <h2 style="font-size:19px;font-weight:700">${esc(selected.name)}</h2>
                ${tierTag(selected.tier)}
                <span class="muted" style="font-size:12px">全榜第 ${selected.winRank} 名</span>
              </div>
              <p class="muted" style="font-size:12px;margin-top:3px">${esc(selected.title)} · 胜率 <strong class="num-win">${pct(selected.win_rate)}</strong> · 登场率 <strong>${pct(selected.appearance)}</strong></p>
            </div>
          </div>
          <div class="cta-row">
            <button class="btn btn-gold" data-act="set-live-hero" data-id="${selected.id}">设为本局英雄</button>
          </div>
        </div>
        <div class="pill-row">
          <button class="pill" data-act="hero-subtab" data-id="augments" aria-pressed="${ui.heroSubTab === 'augments'}">海克斯胜率排行 (${augRows.length})</button>
          <button class="pill" data-act="hero-subtab" data-id="gear" aria-pressed="${ui.heroSubTab === 'gear'}">六格出装推荐</button>
        </div>
      </div>

      ${
        ui.heroSubTab === 'augments'
          ? `<div class="card" style="padding:14px">
              <div class="pill-row">
                ${['', '棱彩', '黄金', '白银']
                  .map(
                    (r) =>
                      `<button class="pill" data-act="hero-aug-rarity" data-id="${r}" aria-pressed="${ui.heroAugRarity === r}">${r || '全部稀有度'}</button>`,
                  )
                  .join('')}
              </div>
              <table class="aug-table">
                <thead>
                  <tr><th>海克斯</th><th>组合胜率</th><th>相对胜差</th><th>持有率</th></tr>
                </thead>
                <tbody>
                  ${augRows
                    .slice(0, 50)
                    .map((r) => {
                      const d = Number.isFinite(r.win_rate) ? (r.win_rate - selected.win_rate) * 100 : null;
                      return `<tr>
                        <td>
                          <div style="display:flex;align-items:center;gap:8px">
                            ${augImg(r.icon, r.rarity, 'width="26" height="26" style="border-radius:6px;border:1px solid var(--line)" loading="lazy"')}
                            <strong>${esc(r.name)}</strong>
                            ${rarityTag(r.rarity)}
                          </div>
                        </td>
                        <td class="${(r.win_rate ?? 0) >= 0.5 ? 'num-win' : ''}" style="font-weight:650">${r.low_sample ? '<span class="muted">样本不足</span>' : pct(r.win_rate)}</td>
                        <td class="${d > 0 ? 'num-win' : d < 0 ? 'num-loss' : 'muted'}" style="font-weight:600">${Number.isFinite(d) ? `${d > 0 ? '+' : ''}${d.toFixed(2)}` : '—'}</td>
                        <td>${pct(r.pick)}</td>
                      </tr>`;
                    })
                    .join('')}
                </tbody>
              </table>
            </div>`
          : `<div style="display:flex;flex-direction:column;gap:12px">
              ${plans
                .map(
                  ({ build, entries }, idx) => `<div class="card">
                    <div style="display:flex;justify-content:space-between;align-items:center">
                      <h3 style="font-size:14px;font-weight:650">${idx === 0 ? '首推六格方案' : `备选方案 ${idx}`}</h3>
                      ${build ? `<span class="num-win" style="font-weight:700;font-size:12.5px">核心三件胜率 ${pct(build.wr)}</span>` : ''}
                    </div>
                    <div class="build-row">
                      ${entries
                        .map(({ id: iid, label }) => {
                          const meta = stats?.item_metadata?.[iid];
                          return `<div class="build-slot">
                            ${meta?.icon ? `<img src="${esc(meta.icon)}" alt="">` : ''}
                            <strong>${esc(meta?.name || iid)}</strong>
                            <small>${esc(label)}</small>
                          </div>`;
                        })
                        .join('')}
                    </div>
                  </div>`,
                )
                .join('')}
            </div>`
      }`;
  }

  return `<div class="split-pane">
    <div class="master-col">
      <div class="master-head">
        <input class="input" type="search" data-input="heroQuery" value="${esc(ui.heroQuery)}" placeholder="搜英雄 / 拼音 / 外号（如 js、瞎子、vn）…">
        <div class="pill-row">
          ${[['', '全'], ...Object.entries(heroRoles)]
            .map(
              ([id, label]) =>
                `<button class="pill" data-act="hero-role" data-id="${id}" aria-pressed="${ui.heroRole === id}">${label}</button>`,
            )
            .join('')}
        </div>
      </div>
      <div class="master-list">${listHtml}</div>
    </div>
    <div class="detail-col">${detailHtml}</div>
  </div>`;
}

// ==================== VIEW 4: DESKTOP SPLIT-PANE AUGMENTS & ARCHETYPES ====================
function renderAugmentsSplitView() {
  const all = getAllAugments();
  const filtered = all.filter(
    (a) => (!ui.augRarity || a.rarity === ui.augRarity) && matchAugment(ui.augQuery, a) > 0,
  );
  if (ui.augQuery.trim()) {
    filtered.sort((a, b) => matchAugment(ui.augQuery, b) - matchAugment(ui.augQuery, a));
  }

  const selected =
    filtered.find((a) => a.id === ui.selectedAugId) ||
    all.find((a) => a.id === ui.selectedAugId) ||
    filtered[0] ||
    all[0];
  if (selected) ui.selectedAugId = selected.id;

  const eligible = (id) => {
    const c = cardData(id);
    return stats?.augment_totals && !stats.augment_totals[String(id)] ? null : c;
  };

  let masterListHtml = '';
  let detailHtml = '';

  if (ui.augMode === 'archetypes') {
    const arch =
      SYNERGY_ARCHETYPES.find((a) => a.id === ui.selectedArchetype) || SYNERGY_ARCHETYPES[0];
    const pairs = archetypePairs(arch, eligible);

    masterListHtml = SYNERGY_ARCHETYPES.map(
      (a) => `<button type="button" class="master-item${arch.id === a.id ? ' is-selected' : ''}" data-act="select-arch" data-id="${a.id}">
        <span class="sb-ico">${ico('spark', 14)}</span>
        <span class="master-item-info">
          <strong>${esc(a.name)}</strong>
          <small>${esc(a.tagline)}</small>
        </span>
      </button>`,
    ).join('');

    detailHtml = `<div class="card card-gold">
        <h2 style="font-size:18px;font-weight:700">${esc(arch.name)}</h2>
        <p class="onboarding-sub">${esc(arch.tagline)} · 当前版本收录 ${pairs.length} 组强联动</p>
      </div>
      <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px">
        ${pairs
          .map(
            ({ a, b, reason }) => `<div class="card" style="padding:14px;gap:10px">
              <div style="display:flex;align-items:center;gap:8px">
                <button class="master-item" style="padding:6px;border:1px solid var(--line)" data-act="jump-aug" data-id="${a.id}">
                  ${augImg(a.icon, a.rarity, 'style="width:30px;height:30px"')}
                  <span class="master-item-info"><strong>${esc(a.name)}</strong>${rarityTag(a.rarity)}</span>
                </button>
                <span style="color:var(--gold-bright);font-weight:700">+</span>
                <button class="master-item" style="padding:6px;border:1px solid var(--line)" data-act="jump-aug" data-id="${b.id}">
                  ${augImg(b.icon, b.rarity, 'style="width:30px;height:30px"')}
                  <span class="master-item-info"><strong>${esc(b.name)}</strong>${rarityTag(b.rarity)}</span>
                </button>
              </div>
              <p style="font-size:12px;color:var(--text-soft);line-height:1.5">${esc(reason)}</p>
            </div>`,
          )
          .join('')}
      </div>`;
  } else {
    masterListHtml = filtered
      .slice(0, 120)
      .map(
        (a) => `<button type="button" class="master-item${selected?.id === a.id ? ' is-selected' : ''}" data-act="select-aug" data-id="${a.id}">
          ${augImg(a.icon, a.rarity, 'loading="lazy"')}
          <span class="master-item-info">
            <strong>${esc(a.name)}</strong>
            <small class="rarity-text-${rarityCls[a.rarity] || 'silver'}">${esc(a.rarity)}</small>
          </span>
          <span class="master-item-stat ${(a.stats?.win_rate ?? 0) >= 0.5 ? 'num-win' : ''}">${pct(a.stats?.win_rate)}</span>
        </button>`,
      )
      .join('');

    if (selected) {
      const related = relatedAugments(selected.id, eligible);
      const fitting = Object.entries(stats?.hero_augments || {})
        .flatMap(([hid, map]) => {
          const h = stats.heroes?.[hid];
          const s = map[selected.id];
          return h && s && !s.low_sample && s.pick > 0
            ? [{ id: hid, name: h.name, icon: h.icon, wr: s.win_rate, pick: s.pick }]
            : [];
        })
        .sort((a, b) => b.pick - a.pick)
        .slice(0, 8);

      const detailCardCls = `card card-rarity-${rarityCls[selected.rarity] || 'silver'}`;
      detailHtml = `<div class="${detailCardCls}">
          <div class="match-header">
            <div class="match-hero-id">
              ${augImg(selected.icon, selected.rarity)}
              <div>
                <div style="display:flex;align-items:center;gap:8px">
                  <h2 style="font-size:19px;font-weight:700">${esc(selected.name)}</h2>
                  ${rarityTag(selected.rarity)}
                </div>
                <p class="muted" style="font-size:12px;margin-top:4px">全榜胜率 <strong class="num-win">${pct(selected.stats?.win_rate)}</strong> · 登场率 <strong>${pct(selected.stats?.appearance)}</strong></p>
              </div>
            </div>
          </div>
          <p style="font-size:13px;color:var(--text-soft);line-height:1.62;white-space:pre-line">${esc(selected.description || '暂无说明')}</p>
        </div>

        <div class="card">
          <h3 style="font-size:14px;font-weight:650">最适配英雄</h3>
          <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:8px">
            ${fitting
              .map(
                (h) => `<button class="master-item" style="border:1px solid var(--line);background:var(--surface-inset)" data-act="inspect-hero" data-id="${h.id}">
                  <img src="${esc(h.icon)}" alt="">
                  <span class="master-item-info"><strong>${esc(h.name)}</strong><small>持有 ${pct(h.pick)}</small></span>
                  <span class="master-item-stat num-win">${pct(h.wr)}</span>
                </button>`,
              )
              .join('') || '<span class="muted">暂无足够样本</span>'}
          </div>
        </div>

        <div class="card">
          <h3 style="font-size:14px;font-weight:650">强联动海克斯组合 (${related.length})</h3>
          <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px">
            ${related
              .map(
                ({ card, reason }) => `<button class="master-item" style="border:1px solid var(--line);background:var(--surface-inset);align-items:flex-start;padding:10px" data-act="select-aug" data-id="${card.id}">
                  ${augImg(card.icon, card.rarity)}
                  <span class="master-item-info">
                    <strong>${esc(card.name)} ${rarityTag(card.rarity)}</strong>
                    <small style="white-space:normal;line-height:1.45;margin-top:3px">${esc(reason)}</small>
                  </span>
                </button>`,
              )
              .join('') || '<span class="muted">暂无已收录双海克斯联动</span>'}
          </div>
        </div>`;
    }
  }

  return `<div class="split-pane">
    <div class="master-col">
      <div class="master-head">
        <div class="pill-row">
          <button class="pill" data-act="aug-mode" data-id="all" aria-pressed="${ui.augMode === 'all'}">全部海克斯 (${all.length})</button>
          <button class="pill" data-act="aug-mode" data-id="archetypes" aria-pressed="${ui.augMode === 'archetypes'}">七大流派图谱</button>
        </div>
        ${
          ui.augMode === 'all'
            ? `<input class="input" type="search" data-input="augQuery" value="${esc(ui.augQuery)}" placeholder="搜海克斯 / 拼音首字母（如 zg、珠光）…">
               <div class="pill-row">
                 ${['', '棱彩', '黄金', '白银']
                   .map(
                     (r) =>
                       `<button class="pill" data-act="aug-rarity" data-id="${r}" aria-pressed="${ui.augRarity === r}">${r || '全部'}</button>`,
                   )
                   .join('')}
               </div>`
            : ''
        }
      </div>
      <div class="master-list">${masterListHtml}</div>
    </div>
    <div class="detail-col">${detailHtml}</div>
  </div>`;
}

// ==================== VIEW 5: SETTINGS & CALIBRATION ====================
function renderSettingsView() {
  return `<div class="scroll-view">
    <div>
      <h1 style="font-size:19px;font-weight:700">设置、屏幕校准与数据同步</h1>
      <p class="muted" style="margin-top:4px">配置游戏内极简悬浮窗、OCR 识别区域与线上数据源</p>
    </div>

    <div class="settings-grid">
      <section class="card">
        <h3 style="font-size:14px;font-weight:650">局内识别与悬浮窗</h3>
        <div class="setting-row">
          <div>
            <strong>对局中自动检测海克斯刷新</strong>
            <div class="muted" style="font-size:12px">静默监测屏幕海克斯三选一/四选一，无闪烁自动弹出悬浮推荐</div>
          </div>
          <input type="checkbox" class="toggle" data-cfg="autoScan" ${config?.autoScan ? 'checked' : ''}>
        </div>
        <div class="setting-row">
          <div>
            <strong>自动追踪记录已选海克斯</strong>
            <div class="muted" style="font-size:12px">鼠标在目标卡悬停 ≥0.32 秒并选完关闭后自动同步并动态重排出装（亦可随时按 Alt+1~4 手动秒锁）</div>
          </div>
          <input type="checkbox" class="toggle" data-cfg="autoTrackAugment" ${config?.autoTrackAugment !== false ? 'checked' : ''}>
        </div>
        <div class="setting-row">
          <div>
            <strong>启用游戏内高清悬浮窗</strong>
            <div class="muted" style="font-size:12px">选人与局内均以高对比悬浮卡呈现，纯鼠标穿透（需 LOL 无边框模式）</div>
          </div>
          <input type="checkbox" class="toggle" data-cfg="overlayEnabled" ${config?.overlayEnabled ? 'checked' : ''}>
        </div>
        <div class="setting-row">
          <div>
            <strong>选人悬浮窗纵向位置</strong>
            <div class="muted" style="font-size:12px">数值越大越贴近屏幕中部的英雄联盟选人窗口（默认 11vh）</div>
          </div>
          <div class="range-ctl">
            <input type="range" class="cfg-range" min="2" max="28" step="1" data-cfg-range="overlayChampSelectTopPct" data-unit="vh" value="${Number(config?.overlayChampSelectTopPct ?? 11)}">
            <span class="range-val" data-range-val="overlayChampSelectTopPct">${Number(config?.overlayChampSelectTopPct ?? 11)}vh</span>
          </div>
        </div>
        <div class="setting-row">
          <div>
            <strong>局内海克斯悬浮窗纵向微调</strong>
            <div class="muted" style="font-size:12px">正值向下更贴近游戏卡片顶部，负值向上抬高（默认 +38px）</div>
          </div>
          <div class="range-ctl">
            <input type="range" class="cfg-range" min="-100" max="160" step="4" data-cfg-range="overlayOfferOffsetY" data-unit="px" value="${Number(config?.overlayOfferOffsetY ?? 38)}">
            <span class="range-val" data-range-val="overlayOfferOffsetY">${Number(config?.overlayOfferOffsetY ?? 38) >= 0 ? '+' : ''}${Number(config?.overlayOfferOffsetY ?? 38)}px</span>
          </div>
        </div>
        <div class="setting-row">
          <div>
            <strong>识别目标显示器</strong>
            <div class="muted" style="font-size:12px">多屏用户请选择运行英雄联盟的屏幕</div>
          </div>
          <select class="input" style="width:190px" data-cfg-select="displayId">
            ${displays
              .map(
                (d) =>
                  `<option value="${esc(d.id)}" ${String(config?.displayId || '') === String(d.id) || (!config?.displayId && d.primary) ? 'selected' : ''}>${esc(d.label)}</option>`,
              )
              .join('')}
          </select>
        </div>
        <div class="cta-row">
          <button class="btn btn-gold" data-act="open-calibrator">${ico('sliders', 13)} 打开识别框校准器</button>
          <button class="btn btn-ghost" data-act="open-demo">${ico('play', 12)} 打开三选一测试页</button>
        </div>
      </section>

      <section class="card">
        <h3 style="font-size:14px;font-weight:650">全局快捷键与数据同步</h3>
        <div class="setting-row">
          <span>立即识别当前屏幕海克斯</span>
          <kbd>${esc(config?.hotkeys?.scan || 'F8')}</kbd>
        </div>
        <div class="setting-row">
          <span>显隐游戏内悬浮窗（平时呼出动态出装条）</span>
          <kbd>${esc(config?.hotkeys?.toggleOverlay || 'Alt+X')}</kbd>
        </div>
        <div class="setting-row">
          <span>显示 / 最小化桌面主窗口</span>
          <kbd>${esc(config?.hotkeys?.toggleMain || 'Alt+H')}</kbd>
        </div>
        <div style="display:flex;gap:8px;margin-top:4px">
          <input class="input" id="cfg-server-url" value="${esc(config?.serverUrl || '')}" placeholder="留空默认从开源镜像同步（可填自建 H5 地址）">
          <button class="btn btn-cyan" data-act="save-sync" style="white-space:nowrap">保存并同步</button>
        </div>
        <p class="muted" style="font-size:12px">
          当前数据来源：${dataInfo?.source === 'remote' ? '线上最新同步' : dataInfo?.source === 'cache' ? '本地缓存' : '内置离线快照'} · 国服版本 ${patchLabel(status?.patch || catalog?.patch)} · 样本 ${stats?.matches ? `${Math.round(stats.matches / 10000)} 万场` : '已就绪'}
        </p>
      </section>
    </div>

    ${(() => {
      const up = updateState || { status: 'idle', currentVersion: appVersion };
      const isChecking = up.status === 'checking';
      const isDownloading = up.status === 'downloading';
      const hasUpdate = Boolean(up.hasUpdate);
      const badgeCls = hasUpdate ? 'warn' : up.status === 'error' ? 'warn' : up.status === 'up-to-date' ? 'ok' : 'wait';
      const badgeText = isChecking
        ? '正在检测…'
        : isDownloading
          ? `下载中 ${up.percent || 0}%`
          : up.status === 'ready'
            ? '已下载，准备安装'
            : hasUpdate
              ? `发现新版本 v${up.latestVersion}`
              : up.status === 'up-to-date'
                ? '已是最新版本'
                : up.status === 'error'
                  ? '检测失败'
                  : '未检测';
      const sizeText = up.size ? `（${(up.size / 1024 / 1024).toFixed(1)} MB）` : '';
      const dlText =
        up.totalBytes > 0
          ? `${(up.receivedBytes / 1024 / 1024).toFixed(1)} / ${(up.totalBytes / 1024 / 1024).toFixed(1)} MB`
          : `${(up.receivedBytes / 1024 / 1024).toFixed(1)} MB`;
      return `<section class="card${hasUpdate ? ' card-gold' : ''}">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
          <div>
            <h3 style="font-size:14px;font-weight:650">客户端版本与在线更新</h3>
            <p class="muted" style="font-size:12px;margin-top:3px">当前版本：<strong>v${esc(appVersion)}</strong>${up.latestVersion ? ` · 线上最新：v${esc(up.latestVersion)}${sizeText}` : ''}${up.sourceLabel ? ` · 线路：${esc(up.sourceLabel)}` : ''}</p>
          </div>
          <span class="check-badge ${badgeCls}">${esc(badgeText)}</span>
        </div>

        <div class="setting-row">
          <div>
            <strong>启动时自动检测客户端新版本</strong>
            <div class="muted" style="font-size:12px">优先通过国内高速服务器直连检测与下载（无需科学上网），不可用时自动切换 GitHub 备用线路</div>
          </div>
          <input type="checkbox" class="toggle" data-cfg="autoCheckUpdate" ${config?.autoCheckUpdate !== false ? 'checked' : ''}>
        </div>

        ${
          isDownloading
            ? `<div class="update-progress-wrap">
                <div class="update-progress-head">
                  <span>正在下载安装包 ${esc(up.fileName || '')}${up.sourceLabel ? `（${esc(up.sourceLabel)}）` : ''}…</span>
                  <span>${esc(dlText)} · ${up.percent || 0}%</span>
                </div>
                <div class="update-progress-track"><div class="update-progress-bar" style="width:${Math.max(2, up.percent || 0)}%"></div></div>
              </div>`
            : ''
        }

        ${up.error ? `<p style="font-size:12px;color:var(--loss)">${esc(up.error)}</p>` : ''}
        ${hasUpdate && up.releaseNotes ? `<div class="update-notes">${esc(up.releaseNotes.slice(0, 600))}</div>` : ''}

        <div class="cta-row">
          <button class="btn btn-cyan" data-act="check-update" ${isChecking || isDownloading ? 'disabled' : ''}>${ico('refresh', 13)} ${isChecking ? '正在检查更新…' : '立即检查更新'}</button>
          ${
            hasUpdate && up.downloadUrl
              ? `<button class="btn btn-gold" data-act="download-update" ${isDownloading ? 'disabled' : ''}>${ico('download', 13)} ${isDownloading ? '正在下载安装包…' : `国内直连下载并安装 v${esc(up.latestVersion)}`}</button>`
              : ''
          }
          <button class="btn btn-ghost" data-act="open-releases">官网高速下载页</button>
        </div>
      </section>`;
    })()}

    <section class="card">
      <h3 style="font-size:14px;font-weight:650">安全与合规说明</h3>
      <p class="muted" style="font-size:12.5px;line-height:1.65">
        本客户端采用 <strong>100% 零内存注入架构</strong>：仅通过本地只读 LCU / Live Client Data（127.0.0.1:2999）读取英雄、战绩与装备信息，并通过系统原生本地 OCR（Windows WinRT OCR / macOS Apple Vision）与系统原生光标坐标追踪实现海克斯推荐与自动记录，不修改任何游戏客户端文件，不安装全局鼠标钩子。
      </p>
    </section>
  </div>`;
}

// ==================== MASTER PAINT WITH SCROLL PRESERVATION & SMOOTH TRANSITIONS ====================
function getCurrentViewKey() {
  if (ui.view !== 'live') return ui.view;
  if (gameState?.phase === 'ChampSelect') return 'live:champ';
  if (gameState?.phase === 'InProgress' || ui.manualHeroId || recommendation) return 'live:game';
  return 'live:home';
}

function paint({ animate = false } = {}) {
  paintSidebar();

  const nextViewKey = getCurrentViewKey();
  const viewChanged = nextViewKey !== lastRenderedViewKey;

  // Preserve scroll positions for in-place updates so clicking never jerks the viewport
  const scrollState = viewChanged
    ? null
    : {
        scrollView: workspace.querySelector('.scroll-view')?.scrollTop ?? 0,
        masterList: workspace.querySelector('.master-list')?.scrollTop ?? 0,
        detailCol: workspace.querySelector('.detail-col')?.scrollTop ?? 0,
      };

  if (ui.view === 'history') workspace.innerHTML = renderMatchHistoryView();
  else if (ui.view === 'heroes') workspace.innerHTML = renderHeroesSplitView();
  else if (ui.view === 'augments') workspace.innerHTML = renderAugmentsSplitView();
  else if (ui.view === 'settings') workspace.innerHTML = renderSettingsView();
  else workspace.innerHTML = renderLiveView();

  if (viewChanged || animate) {
    const rootEl = workspace.firstElementChild;
    if (rootEl) rootEl.classList.add('is-entering');
  } else if (scrollState) {
    const sv = workspace.querySelector('.scroll-view');
    const ml = workspace.querySelector('.master-list');
    const dc = workspace.querySelector('.detail-col');
    if (sv) sv.scrollTop = scrollState.scrollView;
    if (ml) ml.scrollTop = scrollState.masterList;
    if (dc) dc.scrollTop = scrollState.detailCol;
  }

  lastRenderedViewKey = nextViewKey;
}

document.querySelector('.sb-nav').addEventListener('click', (e) => {
  const btn = e.target.closest('.sb-nav-item');
  if (!btn) return;
  ui.view = btn.dataset.view;
  if (ui.view === 'history' && !ui.historyData && !ui.historyLoading) {
    loadCurrentHistory();
    return;
  }
  paint({ animate: true });
});

document.getElementById('sb-scan-btn').addEventListener('click', async () => {
  showToast('正在调用本地 OCR 识别当前屏幕…');
  const res = await api.scanNow();
  if (res?.error) showToast(`识别提示：${res.error}`);
  else if (res?.matchedCount) showToast(`识别成功：命中 ${res.matchedCount}/${res.slotCount || 3} 项（${res.elapsedMs}ms）`);
  else showToast('当前屏幕未检测到海克斯三选一卡片');
});

document.getElementById('sb-overlay-btn').addEventListener('click', async () => {
  const res = await api.toggleOverlay();
  showToast(res?.visible ? '已显示极简游戏悬浮窗' : '已隐藏游戏悬浮窗');
});

workspace.addEventListener('input', (e) => {
  const rng = e.target.closest('[data-cfg-range]');
  if (rng) {
    const key = rng.dataset.cfgRange;
    const unit = rng.dataset.unit || '';
    const val = Number(rng.value);
    const labelEl = workspace.querySelector(`[data-range-val="${key}"]`);
    if (labelEl) {
      const sign = key === 'overlayOfferOffsetY' && val >= 0 ? '+' : '';
      labelEl.textContent = `${sign}${val}${unit}`;
    }
    api.updateConfig({ [key]: val }).then((updated) => {
      config = updated;
    });
    return;
  }
  const inp = e.target.closest('[data-input]');
  if (!inp) return;
  const key = inp.dataset.input;
  const pos = inp.selectionStart;
  ui[key] = inp.value;
  paint();
  const next = workspace.querySelector(`[data-input="${key}"]`);
  next?.focus();
  if (pos !== null && next?.setSelectionRange) next.setSelectionRange(pos, pos);
});

workspace.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.closest('[data-input="historyQuery"]')) {
    searchSummonerHistory(ui.historyQuery);
  }
});

workspace.addEventListener('change', async (e) => {
  const rng = e.target.closest('[data-cfg-range]');
  if (rng) {
    config = await api.updateConfig({ [rng.dataset.cfgRange]: Number(rng.value) });
    showToast('悬浮窗位置已保存并实时生效');
    return;
  }
  const chk = e.target.closest('[data-cfg]');
  if (chk) {
    config = await api.updateConfig({ [chk.dataset.cfg]: chk.checked });
    showToast('设置已保存');
    paint();
    return;
  }
  const sel = e.target.closest('[data-cfg-select]');
  if (sel) {
    config = await api.updateConfig({ [sel.dataset.cfgSelect]: sel.value });
    showToast('目标显示器已更新');
    paint();
  }
});

workspace.addEventListener('click', async (e) => {
  const sim = e.target.closest('[data-sim]');
  if (sim) {
    const step = sim.dataset.sim;
    await api.simulate(step);
    ui.view = 'live';
    ui.activePlanIdx = 0;
    if (step === 'champ-select') {
      ui.champPreviewHeroId = '';
      showToast('演练选人：当前选中英雄置顶，下方已同步推荐出装');
    }
    if (step === 'champ-select-swap') {
      ui.champPreviewHeroId = '';
      showToast('已切换选中英雄：自动置顶并实时刷新推荐出装');
    }
    if (step === 'in-game') showToast('演练进入对局：已锁定【无极剑圣】');
    if (step === 'augment-roll-1') showToast('演练第 1 轮：极简卡顶悬浮窗已弹出');
    if (step === 'auto-pick-1') showToast('已自动更新海克斯【关键暴击】，出装顺序与下一件推荐已刷新');
    if (step === 'augment-roll-2-synergy') showToast('演练第 2 轮：触发【关键暴击 + 珠光护手】强联动');
    if (step === 'auto-pick-2') showToast('已自动更新【珠光护手】，动态出装顺序已同步适配');
    if (step === 'augment-roll-4') showToast('演练 4 卡传送门：极简 4 卡顶悬浮窗已弹出');
    if (step === 'augment-roll-weak') showToast('演练偏弱三选一：已触发建议重随提醒');
    if (step === 'reset') {
      ui.manualHeroId = '';
      ui.champPreviewHeroId = '';
      showToast('已退出演练模式');
    }
    paint();
    return;
  }

  const btn = e.target.closest('[data-act]');
  if (!btn) return;
  const { act, id } = btn.dataset;

  if (act === 'open-demo') return api.openDemoGame();
  if (act === 'open-calibrator') return api.openCalibrator();
  if (act === 'scan-now') return document.getElementById('sb-scan-btn').click();
  if (act === 'toggle-overlay') return document.getElementById('sb-overlay-btn').click();
  if (act === 'go-settings') { ui.view = 'settings'; return paint({ animate: true }); }
  if (act === 'go-heroes') { ui.view = 'heroes'; return paint({ animate: true }); }
  if (act === 'go-history-demo') {
    ui.view = 'history';
    return loadDemoHistory();
  }

  if (act === 'champ-preview') {
    ui.champPreviewHeroId = id;
    ui.activePlanIdx = 0;
    return paint();
  }
  if (act === 'champ-reset-preview') {
    ui.champPreviewHeroId = '';
    ui.activePlanIdx = 0;
    return paint();
  }
  if (act === 'champ-subtab') {
    ui.champSubTab = id;
    return paint();
  }
  if (act === 'select-plan') {
    ui.activePlanIdx = Number(id || 0);
    return paint();
  }

  if (act === 'set-live-hero') {
    ui.manualHeroId = id;
    ui.activePlanIdx = 0;
    await api.setManualHero(id);
    ui.view = 'live';
    showToast('已设为当前对局参考英雄');
    return paint({ animate: true });
  }
  if (act === 'clear-live-hero') {
    ui.manualHeroId = '';
    ui.champPreviewHeroId = '';
    await api.simulate('reset');
    return paint({ animate: true });
  }
  if (act === 'lock-owned') {
    await api.lockOwnedAugment(id);
    showToast('已锁定为本局已选，最优出装顺序已更新');
    return;
  }
  if (act === 'toggle-fix-owned') {
    if (e.target.closest('[data-act="remove-owned"]')) return;
    ui.editingOwnedId = ui.editingOwnedId === id ? '' : id;
    return paint();
  }
  if (act === 'close-fix-owned') {
    ui.editingOwnedId = '';
    return paint();
  }
  if (act === 'replace-owned') {
    const oldId = btn.dataset.old;
    ui.editingOwnedId = '';
    await api.replaceOwnedAugment(oldId, id);
    showToast('已纠偏切换，出装顺序已重新计算');
    return;
  }
  if (act === 'toggle-add-aug') {
    ui.showAddAug = !ui.showAddAug;
    ui.addAugQuery = '';
    return paint();
  }
  if (act === 'add-owned-manual') {
    await api.addOwnedAugment(id);
    ui.showAddAug = false;
    ui.addAugQuery = '';
    showToast('已手动补录海克斯，出装顺序已更新');
    return;
  }
  if (act === 'remove-owned') {
    e.stopPropagation();
    if (ui.editingOwnedId === id) ui.editingOwnedId = '';
    await api.removeOwnedAugment(id);
    return;
  }
  if (act === 'reset-owned') {
    ui.editingOwnedId = '';
    await api.resetOwnedAugments();
    showToast('已清空本局已选海克斯');
    return;
  }

  if (act === 'mh-load-mine') return loadCurrentHistory();
  if (act === 'mh-search') return searchSummonerHistory(ui.historyQuery);
  if (act === 'mh-load-demo') return loadDemoHistory();
  if (act === 'mh-filter') { ui.historyFilter = id; return paint(); }
  if (act === 'mh-toggle-game') {
    if (ui.expandedGameId === id) {
      ui.expandedGameId = '';
      return paint();
    }
    ui.expandedGameId = id;
    const targetMatch = (ui.historyData?.matches || []).find((m) => m.gameId === id);
    paint();
    if (targetMatch) triggerPremadeAnalysis(targetMatch);
    return;
  }
  if (act === 'mh-inspect-player') {
    return loadHistoryByPuuid(id, btn.dataset.name);
  }

  if (act === 'inspect-hero') {
    ui.selectedHeroId = id;
    ui.view = 'heroes';
    return paint({ animate: true });
  }
  if (act === 'select-hero') { ui.selectedHeroId = id; return paint(); }
  if (act === 'hero-role') { ui.heroRole = id; return paint(); }
  if (act === 'hero-subtab') { ui.heroSubTab = id; return paint(); }
  if (act === 'hero-aug-rarity') { ui.heroAugRarity = id; return paint(); }

  if (act === 'aug-mode') { ui.augMode = id; return paint(); }
  if (act === 'aug-rarity') { ui.augRarity = id; return paint(); }
  if (act === 'select-aug') { ui.selectedAugId = id; return paint(); }
  if (act === 'select-arch') { ui.selectedArchetype = id; return paint(); }
  if (act === 'jump-aug') {
    ui.augMode = 'all';
    ui.selectedAugId = id;
    return paint();
  }

  if (act === 'check-update') {
    showToast('正在通过国内高速镜像检测最新版本…');
    updateState = await api.checkForUpdates();
    if (updateState?.hasUpdate) showToast(`发现新版本 v${updateState.latestVersion}（${updateState.sourceLabel || '高速线路'}），可一键下载更新`);
    else if (updateState?.status === 'error') showToast(`检测失败：${updateState.error}`);
    else showToast(`当前 v${appVersion} 已是最新版本`);
    return paint();
  }
  if (act === 'download-update') {
    showToast('开始高速下载最新安装包，完成后将自动拉起安装…');
    const res = await api.downloadAndInstallUpdate();
    if (res && !res.ok && res.error) showToast(`更新失败：${res.error}`);
    return paint();
  }
  if (act === 'open-releases') {
    const mirror = (config?.updateMirrorUrl || config?.serverUrl || 'http://47.101.35.248').replace(/\/+$/, '');
    await api.openExternal(updateState?.releaseUrl || `${mirror}/#download`);
    return;
  }

  if (act === 'save-sync') {
    const val = document.getElementById('cfg-server-url')?.value?.trim();
    if (val) config = await api.updateConfig({ serverUrl: val });
    showToast('正在从线上服务器同步最新国服数据…');
    const res = await api.syncDataNow();
    dataInfo = { ...dataInfo, source: res.source || dataInfo.source };
    if (res.error) showToast(`同步失败（已使用本地数据）：${res.error}`);
    else showToast(res.updated ? '已更新至最新国服快照' : '当前已是最新国服数据');
    await loadData();
    paint();
  }
});

async function loadData() {
  const [c, s, st] = await Promise.all([
    fetch('/data/catalog.json', { cache: 'no-cache' }).then((r) => r.json()),
    fetch('/data/stats.json', { cache: 'no-cache' }).then((r) => r.json()),
    fetch('/data/status.json', { cache: 'no-cache' }).then((r) => r.json()),
  ]);
  catalog = c;
  stats = s;
  status = st;
  rebuildMemoCaches();
}

// ==================== BOOTSTRAP ====================
(async () => {
  if (api?.platform === 'win32') document.body.classList.add('platform-win');
  const [boot] = await Promise.all([api.getBootstrap(), loadData()]);
  appVersion = boot.appVersion || appVersion;
  updateState = boot.updateState || null;
  config = boot.config;
  gameState = boot.gameState;
  dataInfo = boot.dataInfo;
  displays = boot.displays || [];
  ocrHealth = boot.ocrHealth || ocrHealth;
  ownedAugments = boot.ownedAugments || [];
  roundHistory = boot.roundHistory || {};
  recommendation = boot.recommendation || null;
  dynamicLoadouts = boot.dynamicLoadouts || null;

  api.onGameState((gs) => {
    const prevHero = gameState?.heroId;
    gameState = gs;
    if (gs.phase === 'ChampSelect' && gs.heroId && gs.heroId !== prevHero) {
      ui.champPreviewHeroId = '';
      ui.activePlanIdx = 0;
    }
    if (gs.phase === 'ChampSelect' || gs.phase === 'InProgress') {
      ui.view = 'live';
    }
    paint();
  });

  api.onRecommendation((payload) => {
    recommendation = payload?.recommendation || null;
    dynamicLoadouts = payload?.dynamicLoadouts || dynamicLoadouts;
    ownedAugments = payload?.ownedAugments || ownedAugments;
    roundHistory = payload?.roundHistory || roundHistory;
    if (recommendation?.offers?.some((o) => !o.empty)) ui.view = 'live';
    paint();
  });

  api.onAutoLocked((payload) => {
    if (payload?.augment?.id && payload?.offerIds?.length > 1) {
      ui.editingOwnedId = payload.augment.id;
      paint();
    }
    if (payload?.augment?.name) {
      showToast(`已自动记录【${payload.augment.name}】，出装已按流派重排（若选错可点纠偏条秒切）`);
    }
  });

  api.onOcrStatus((st) => {
    lastOcr = st;
    // Update status text in-place only — NEVER call full paint() on OCR ticks (eliminates UI flicker!)
    const el = document.getElementById('ocr-status-line');
    if (el) el.textContent = formatOcrStatusText(st);
  });

  api.onConfigUpdated((cfg) => {
    config = cfg;
    if (!document.activeElement?.matches?.('[data-cfg-range]')) {
      paint();
    }
  });

  api.onUpdateStatus?.((st) => {
    const newlyAvailable = st?.hasUpdate && !updateState?.hasUpdate;
    updateState = st;
    if (newlyAvailable) showToast(`发现新版本 v${st.latestVersion}，前往「设置与校准」可一键升级`);
    paint();
  });

  api.onDataUpdated(async (info) => {
    dataInfo = { ...dataInfo, ...info };
    await loadData();
    paint();
  });

  paint({ animate: true });
})();
