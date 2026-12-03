import {
  SYNERGY_ARCHETYPES,
  archetypePairs,
  relatedAugments,
} from './augment-synergies.js';
import { completeLoadout } from './loadouts.js';
import { matchAugment, matchHero } from './search.js';

const api = window.haidouDesktop;
if (api?.platform === 'win32') {
  document.body.classList.add('is-win32');
}

const ICONS = {
  scan: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2"/><circle cx="12" cy="12" r="3"/></svg>',
  overlay: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="14" rx="2.5"/><path d="M8 21h8M12 18v3M7 9h4M7 13h10"/></svg>',
  play: '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="M7 5.5v13l11-6.5-11-6.5z"/></svg>',
  game: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="6.5" width="19" height="11" rx="4"/><path d="M7.5 12h4M9.5 10v4M15.5 11h.01M17.5 13h.01"/></svg>',
  target: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/></svg>',
  chart: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19h16M7 16v-5M12 16V8M17 16v-8"/></svg>',
  eye: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.8-6.5 10-6.5S22 12 22 12s-3.8 6.5-10 6.5S2 12 2 12Z"/><circle cx="12" cy="12" r="2.8"/></svg>',
  bolt: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 2L4.5 13.5H11.5L10.5 22L19.5 10.5H12.5L13 2Z"/></svg>',
  check: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  download: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12m0 0l-4-4m4 4l4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg>',
  refresh: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36L21 8m0-5v5h-5"/></svg>',
};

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

let catalog = null;
let stats = null;
let status = null;
let config = null;
let gameState = null;
let dataInfo = null;
let displays = [];
let ocrHealth = { ready: true, label: '本地 OCR 就绪' };
let ownedAugments = [];
let recommendation = null;
let lastOcr = null;
let appVersion = '2.0.0';
let updateState = null;
let toastTimer = null;

const ui = {
  view: 'live', // 'live' | 'heroes' | 'augments' | 'settings'
  // Heroes split-pane
  heroQuery: '',
  heroRole: '',
  selectedHeroId: '',
  heroSubTab: 'augments', // 'augments' | 'gear'
  heroAugRarity: '',
  // Augments split-pane
  augMode: 'all', // 'all' | 'archetypes'
  augQuery: '',
  augRarity: '',
  selectedAugId: '',
  selectedArchetype: SYNERGY_ARCHETYPES[0].id,
  // Manual hero selection inside Live Assistant
  manualHeroId: '',
  // Quick 2-3 hero win-rate compare during Champ Select
  compareQuery: '',
  compareHeroIds: [],
};

const esc = (s = '') =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const pct = (v) => (Number.isFinite(v) ? `${(v * 100).toFixed(2)}%` : '—');
const patchLabel = (p) => (p ? `${10 + Number(p.split('.')[0])}.${p.split('.')[1]}` : '待更新');

function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.hidden = true;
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

function getRankedHeroes() {
  return cachedRankedHeroes;
}

function getHeroMap() {
  return cachedHeroMap;
}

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

function getAllAugments() {
  return cachedAllAugments;
}

function rarityTag(r) {
  if (!r) return '';
  return `<span class="rarity-pill rarity-${rarityCls[r] || 'silver'}">${esc(r)}</span>`;
}

function tierTag(tier) {
  return `<span class="tier tier-${tier.toLowerCase()}">${tier}</span>`;
}

// ==================== SIDEBAR LIVE CARD ====================
function paintSidebar() {
  const verText = `国服 ${patchLabel(status?.patch || catalog?.patch)} · v${appVersion}`;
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
  let sub = '开游戏后自动识别英雄与海克斯，或点右侧体验演练';

  if (gameState?.source === 'simulator') {
    cls += ' is-sim';
    title = `模拟演练 · ${gameState.phase === 'ChampSelect' ? '选人中' : '对局中'}`;
    sub = activeHero ? `当前英雄：${activeHero.name}（${activeHero.tier}级）` : '正在演练完整对局流程';
  } else if (gameState?.phase === 'InProgress') {
    cls += ' is-live';
    title = activeHero ? `对局中 · ${activeHero.name}` : '对局中（已连接 2999）';
    sub = config?.autoScan ? '海克斯自动识别运行中 · F8 可立即重扫' : '手动模式 · 刷海克斯时按 F8 识别';
  } else if (gameState?.phase === 'ChampSelect') {
    cls += ' is-select';
    const cardCount = gameState.cardHeroIds?.length || 0;
    const benchCount = gameState.benchHeroIds?.length || 0;
    title = cardCount
      ? `选人阶段 · 卡牌 ${cardCount} 选 1`
      : `选人阶段 · 备选池 ${benchCount} 位`;
    sub = activeHero
      ? `当前选择：${activeHero.name}${benchCount ? ` · 备选 ${benchCount} 位` : ''}`
      : cardCount
        ? '已读取首次候选英雄卡牌胜率对比'
        : '已自动读取备选池强度对比';
  } else if (gameState?.connected) {
    title = `已连接 LOL (${gameState.phase})`;
    sub = '进入大乱斗选人或对局后将自动切换';
  } else if (activeHero) {
    cls += ' is-select';
    title = `手动锁定 · ${activeHero.name}`;
    sub = '已指定参考英雄，按 F8 可识别屏幕上任意海克斯';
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
        <div style="font-size:12.5px">
          <strong style="color:#e7c5ff">🧪 模拟演练模式</strong>
          <span class="muted" style="margin-left:8px">按顺序点击右侧按钮，30 秒完整体验局内全部自动功能</span>
        </div>
        <div class="cta-row">
          <button class="btn btn-sm ${gameState.phase === 'ChampSelect' ? 'btn-gold' : 'btn-ghost'}" data-sim="champ-select">① 选人备选池</button>
          <button class="btn btn-sm ${gameState.phase === 'InProgress' && !recommendation ? 'btn-gold' : 'btn-ghost'}" data-sim="in-game">② 进入对局</button>
          <button class="btn btn-sm btn-cyan" data-sim="augment-roll-1">③ 三选一海克斯</button>
          <button class="btn btn-sm btn-cyan" data-sim="augment-roll-4">④ 四选一城邦</button>
          <button class="btn btn-sm btn-gold" data-sim="augment-roll-2-synergy">⑤ 第 2 轮强联动</button>
          <button class="btn btn-sm btn-ghost" data-sim="reset">退出演练</button>
        </div>
      </div>`
    : '';

  // CASE A: Champion Select (Initial 2-3 Champion Cards + Shared Bench Pool)
  if (gameState?.phase === 'ChampSelect') {
    const renderDraftCard = (h, { isBest, badgeHtml }) => {
      const topAugs = Object.entries(stats?.hero_augments?.[h.id] || {})
        .filter(([, r]) => !r.low_sample && Number.isFinite(r.win_rate))
        .map(([aid, r]) => ({ aid, wr: r.win_rate, c: catalogAugment(aid) }))
        .filter((x) => x.c)
        .sort((a, b) => b.wr - a.wr)
        .slice(0, 3);
      return `<article class="offer-card${isBest ? ' is-best' : ''}">
        <div class="offer-card-top">
          ${badgeHtml}
          ${tierTag(h.tier)}
        </div>
        <div class="offer-head">
          <img src="${esc(h.icon)}" alt="">
          <div>
            <strong style="font-size:15.5px">${esc(h.name)}</strong>
            <div class="muted" style="font-size:11.5px;margin-top:2px">${esc(h.title)} · 全榜 #${h.winRank}</div>
          </div>
        </div>
        <div class="metrics-3" style="grid-template-columns:repeat(2,1fr)">
          <div><small>国服胜率</small><strong class="${(h.win_rate ?? 0) >= 0.5 ? 'num-win' : 'num-loss'}">${pct(h.win_rate)}</strong></div>
          <div><small>登场率</small><strong>${pct(h.appearance)}</strong></div>
        </div>
        <div style="display:flex;flex-direction:column;gap:5px">
          <small class="muted">最强海克斯预览</small>
          ${
            topAugs.length
              ? topAugs
                  .map(
                    ({ wr, c }) => `<div style="display:flex;align-items:center;justify-content:space-between;font-size:12px;padding:4px 7px;border-radius:6px;background:rgba(7,11,20,0.62)">
                      <span>${esc(c.name)}</span><strong class="num-win">${pct(wr)}</strong>
                    </div>`,
                  )
                  .join('')
              : '<span class="muted" style="font-size:11.5px">暂无海克斯样本</span>'
          }
        </div>
        <button class="btn btn-sm offer-lock-btn ${isBest ? 'btn-gold' : 'btn-ghost'}" data-act="inspect-hero" data-id="${h.id}">看完整出装与海克斯</button>
      </article>`;
    };

    const cardIdSet = new Set((gameState.cardHeroIds || []).map(String).filter(Boolean));
    const cardHeroes = [...cardIdSet]
      .map((id) => heroMap.get(id))
      .filter(Boolean)
      .sort((a, b) => b.win_rate - a.win_rate);
    const bestCardId = cardHeroes[0]?.id;

    const benchIds = [...new Set([gameState.heroId, ...(gameState.benchHeroIds || [])].map(String).filter((id) => id && !cardIdSet.has(id)))];
    const benchHeroes = benchIds
      .map((id) => heroMap.get(id))
      .filter(Boolean)
      .sort((a, b) => b.win_rate - a.win_rate);
    const bestBenchId = benchHeroes[0]?.id;

    // Quick manual compare (if user wants to instantly compare 2-3 heroes by name/pinyin)
    const compareHeroes = ui.compareHeroIds
      .map((id) => heroMap.get(id))
      .filter(Boolean)
      .sort((a, b) => b.win_rate - a.win_rate);
    const bestCompareId = compareHeroes[0]?.id;
    const compareSuggestions = ui.compareQuery.trim()
      ? getRankedHeroes()
          .filter((h) => !ui.compareHeroIds.includes(h.id) && matchHero(ui.compareQuery, h) > 0)
          .sort((a, b) => matchHero(ui.compareQuery, b) - matchHero(ui.compareQuery, a) || a.winRank - b.winRank)
          .slice(0, 6)
      : [];

    const cardsSectionHtml = cardHeroes.length
      ? `<div class="card card-gold">
          <div class="match-header">
            <div>
              <h1 class="onboarding-title">首次选人英雄卡牌（${cardHeroes.length} 选 1）· 胜率推荐</h1>
              <p class="onboarding-sub">已通过只读 LCU 接口捕获你本局发到的 ${cardHeroes.length} 张候选英雄卡牌，按国服胜率与梯队排序（屏幕顶部透明浮条已同步显示）</p>
            </div>
            <div class="cta-row">
              <button class="btn btn-cyan btn-sm" data-act="toggle-overlay">${ICONS.overlay}<span>显隐顶部浮条 (Alt+X)</span></button>
              ${isSim ? '<button class="btn btn-gold btn-sm" data-sim="in-game">下一步：模拟进入对局 →</button>' : ''}
            </div>
          </div>
          <div class="offers-grid" style="grid-template-columns:repeat(${Math.min(3, Math.max(2, cardHeroes.length))},minmax(0,1fr))">
            ${cardHeroes
              .map((h) => {
                const isBest = h.id === bestCardId;
                const badgeHtml = isBest
                  ? '<span class="verdict-tag verdict-best">★ 推荐首选</span>'
                  : h.id === gameState.heroId
                    ? '<span class="verdict-tag verdict-second">当前选中</span>'
                    : '<span class="verdict-tag verdict-normal">候选卡牌</span>';
                return renderDraftCard(h, { isBest, badgeHtml });
              })
              .join('')}
          </div>
        </div>`
      : '';

    const benchSectionHtml = benchHeroes.length
      ? `<div class="card${cardHeroes.length ? '' : ' card-gold'}">
          <div class="match-header">
            <div>
              <h2 style="font-size:${cardHeroes.length ? '16px' : '19px'};color:${cardHeroes.length ? 'var(--text)' : 'var(--gold-bright)'}">
                ${cardHeroes.length ? `当前英雄与公共备选池 (${benchHeroes.length} 位)` : `大乱斗选人备选池 · 自动推荐拿取 (${benchHeroes.length} 位)`}
              </h2>
              <p class="muted" style="font-size:12.5px;margin-top:3px">按国服胜率与梯队实时排序，点击即可查看完整出装与海克斯</p>
            </div>
            ${!cardHeroes.length && isSim ? '<button class="btn btn-gold btn-sm" data-sim="in-game">下一步：模拟进入对局 →</button>' : ''}
          </div>
          <div class="bench-grid">
            ${benchHeroes
              .map((h) => {
                const isBest = !cardHeroes.length && h.id === bestBenchId;
                const badgeHtml = isBest
                  ? '<span class="verdict-tag verdict-best">★ 推荐拿取</span>'
                  : h.id === gameState.heroId
                    ? '<span class="verdict-tag verdict-second">当前已选</span>'
                    : '<span class="verdict-tag verdict-normal">公共备选池</span>';
                return renderDraftCard(h, { isBest, badgeHtml });
              })
              .join('')}
          </div>
        </div>`
      : '';

    const quickCompareHtml = `<div class="card">
      <div class="match-header">
        <div>
          <h3 style="font-size:14.5px">快速手动对比 2~3 位英雄胜率</h3>
          <p class="muted" style="font-size:12px;margin-top:2px">若客户端卡牌尚未同步或想随时对比任意候选英雄，输入拼音首字母（如 ys / vn / js）点击即可并排对比</p>
        </div>
        ${compareHeroes.length ? '<button class="btn btn-ghost btn-sm" data-act="clear-compare">清空对比</button>' : ''}
      </div>
      <input class="input" type="search" data-input="compareQuery" value="${esc(ui.compareQuery)}" placeholder="输入英雄名或拼音首字母（如：亚索 / ys / 杰斯 / js）添加对比…">
      ${
        compareSuggestions.length
          ? `<div class="pill-row">
              ${compareSuggestions
                .map(
                  (h) => `<button class="pill" data-act="add-compare" data-id="${h.id}">+ ${esc(h.name)} (${pct(h.win_rate)} · ${h.tier})</button>`,
                )
                .join('')}
            </div>`
          : ''
      }
      ${
        compareHeroes.length
          ? `<div class="offers-grid" style="grid-template-columns:repeat(${Math.min(3, Math.max(2, compareHeroes.length))},minmax(0,1fr))">
              ${compareHeroes
                .map((h) => {
                  const isBest = h.id === bestCompareId;
                  const badgeHtml = isBest
                    ? '<span class="verdict-tag verdict-best">★ 对比胜率最高</span>'
                    : `<span class="verdict-tag verdict-normal">对比英雄</span>`;
                  return renderDraftCard(h, { isBest, badgeHtml });
                })
                .join('')}
            </div>`
          : ''
      }
    </div>`;

    return `<div class="scroll-view">
      ${tourBar}
      ${cardsSectionHtml}
      ${benchSectionHtml}
      ${!cardHeroes.length && !benchHeroes.length ? '<div class="card card-gold"><h2 style="font-size:18px;color:var(--gold-bright)">正在读取选人英雄卡牌…</h2><p class="onboarding-sub">已进入英雄选择阶段，正在等待 LCU 返回你的候选卡牌或备选池；你也可以直接在下方输入 2~3 位英雄拼音首字母秒查胜率。</p></div>' : ''}
      ${quickCompareHtml}
    </div>`;
  }

  // CASE B: In-Game or Manually Locked Hero Workbench
  if (gameState?.phase === 'InProgress' || activeHero || recommendation) {
    const ownedCards = ownedAugments.map(catalogAugment).filter(Boolean);
    const hasOffers = Boolean(recommendation?.offers?.some((o) => !o.empty));
    let build = recommendation?.recommendedBuild || [];
    if (!build.length && activeHero && stats) {
      const heroCoreBuilds = [...(stats.core_builds?.[activeHero.id] || [])]
        .map((b) => ({ ...b, wr: b.wins / b.games }))
        .sort((a, b) => b.wr - a.wr);
      build = completeLoadout(stats, activeHero.id, heroCoreBuilds[0]?.items).map(({ id: iid, label }) => {
        const meta = stats.item_metadata?.[iid];
        return { id: iid, name: meta?.name || iid, icon: meta?.icon || '', label };
      });
    }

    const isFourOffers =
      (recommendation?.slotCount || 0) >= 4 ||
      (recommendation?.offers?.filter((o) => !o.empty).length || 0) >= 4;
    const offersHtml = hasOffers
      ? `<div class="offers-grid${isFourOffers ? ' has-four' : ''}">
          ${recommendation.offers
            .map((o, idx) => {
              if (o.empty) return '';
              const isBest = o.verdict === 'best';
              const deltaStr = Number.isFinite(o.delta)
                ? `${o.delta > 0 ? '+' : ''}${o.delta.toFixed(2)}%`
                : '—';
              return `<article class="offer-card${isBest ? ' is-best' : ''}">
                <div class="offer-card-top">
                  ${
                    isBest
                      ? '<span class="verdict-tag verdict-best">★ 推荐首选</span>'
                      : o.verdict === 'second'
                        ? '<span class="verdict-tag verdict-second">备选次优</span>'
                        : `<span class="verdict-tag verdict-normal">卡位 ${idx + 1}</span>`
                  }
                  ${rarityTag(o.rarity)}
                </div>
                <div class="offer-head">
                  ${o.icon ? `<img src="${esc(o.icon)}" alt="">` : ''}
                  <div>
                    <strong style="font-size:15.5px">${esc(o.name)}</strong>
                    <div class="muted" style="font-size:11.5px;margin-top:2px">识别置信度 ${Math.round((o.confidence ?? 1) * 100)}%</div>
                  </div>
                </div>
                <div class="metrics-3">
                  <div><small>${o.hasHeroWin ? '组合胜率' : '全英雄胜率'}</small><strong class="${(o.effectiveWin ?? 0) >= 0.5 ? 'num-win' : ''}">${pct(o.effectiveWin)}</strong></div>
                  <div><small>相对胜差</small><strong class="${o.delta > 0 ? 'num-win' : o.delta < 0 ? 'num-loss' : ''}">${deltaStr}</strong></div>
                  <div><small>持有率</small><strong>${pct(o.pick)}</strong></div>
                </div>
                ${
                  o.synergies?.length
                    ? `<div class="synergy-box"><strong>强联动：${esc(o.synergies.map((s) => s.name).join(' + '))}</strong><br>${esc(o.synergies[0].reason)}</div>`
                    : ''
                }
                <p class="offer-reason">${esc(o.reason)}</p>
                <button class="btn btn-sm offer-lock-btn ${isBest ? 'btn-gold' : 'btn-cyan'}" data-act="lock-owned" data-id="${o.id}">${ICONS.check}<span>锁定为本局已选</span></button>
              </article>`;
            })
            .join('')}
        </div>`
      : `<div style="padding:28px 18px;text-align:center;border-radius:12px;border:1px dashed var(--line-strong);background:rgba(7,11,20,0.45)">
          <strong style="font-size:15.5px;color:var(--gold-bright)">等待海克斯三选一 / 四选一刷新…</strong>
          <p class="muted" style="margin:8px auto 16px;max-width:540px;font-size:12.5px;line-height:1.6">
            游戏内弹出 3 张或城邦 4 张海克斯时会自动识别并弹出透明悬浮窗；点了重随也可随时按 <kbd>F8</kbd> 立即重扫。<br>
            现在想立刻测识别效果？点下方「打开仿真测试页」或「模拟弹出海克斯」。
          </p>
          <div class="cta-row" style="justify-content:center">
            <button class="btn btn-gold" data-act="open-demo">${ICONS.game}<span>打开三选一测试页实测 OCR</span></button>
            <button class="btn btn-cyan" data-sim="augment-roll-1">${ICONS.bolt}<span>模拟弹出第 1 轮海克斯</span></button>
            <button class="btn btn-ghost" data-act="scan-now">${ICONS.scan}<span>立即识别当前屏幕 (F8)</span></button>
          </div>
        </div>`;

    const quickHeroDock = !activeHero
      ? `<section class="card">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
            <div>
              <h3 style="font-size:14.5px">指定本局英雄 · 解锁精准组合胜率与六格出装</h3>
              <p class="muted" style="font-size:12px;margin-top:3px">当前为全英雄通用胜率参考；选择当前英雄后，将立即按国服该英雄专属胜差与联动重排</p>
            </div>
            <button class="btn btn-ghost btn-sm" data-act="go-heroes">全部 ${getRankedHeroes().length || 173} 位英雄 →</button>
          </div>
          <div class="quick-hero-grid">
            ${getRankedHeroes()
              .slice(0, 8)
              .map(
                (h) => `<button class="master-item" style="border:1px solid var(--line);background:rgba(7,11,20,0.62);padding:8px 9px" data-act="set-live-hero" data-id="${h.id}">
                  <img src="${esc(h.icon)}" alt="">
                  <span class="master-item-info">
                    <strong>${esc(h.name)}</strong>
                    <small class="num-win" style="font-weight:700">${pct(h.win_rate)}</small>
                  </span>
                </button>`,
              )
              .join('')}
          </div>
        </section>`
      : '';

    return `<div class="scroll-view">
      ${tourBar}
      <div class="card card-gold">
        <div class="match-header">
          <div class="match-hero-id">
            ${activeHero ? `<img src="${esc(activeHero.icon)}" alt="">` : ''}
            <div>
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                <h2 style="font-size:19px">${activeHero ? esc(activeHero.name) : '全英雄通用识别模式'}</h2>
                ${activeHero ? tierTag(activeHero.tier) : ''}
                ${activeHero ? `<span class="num-win" style="font-weight:700">胜率 ${pct(activeHero.win_rate)}</span>` : ''}
              </div>
              <div class="ocr-meta-bar">
                ${
                  lastOcr
                    ? lastOcr.ok
                      ? `<span class="ocr-badge">本地 OCR 命中 ${lastOcr.matchedCount}/${lastOcr.slotCount || 3} · ${lastOcr.elapsedMs}ms</span>`
                      : `<span class="muted">OCR 提示：${esc(lastOcr.error)}</span>`
                    : '<span class="muted">已就绪 · 自动兼容 3 卡 / 4 卡海克斯，识别后同步弹出透明悬浮推荐</span>'
                }
              </div>
            </div>
          </div>
          <div class="cta-row">
            <button class="btn btn-gold btn-sm" data-act="scan-now">${ICONS.scan}<span>立即识别 (F8)</span></button>
            <button class="btn btn-cyan btn-sm" data-act="toggle-overlay">${ICONS.overlay}<span>显隐悬浮窗 (Alt+X)</span></button>
            <button class="btn btn-ghost btn-sm" data-act="clear-live-hero">返回引导首页</button>
          </div>
        </div>

        <div class="owned-strip">
          <span style="font-size:12px;font-weight:700;color:var(--cyan-bright)">◆ 本局已选海克斯 (${ownedCards.length}/4)</span>
          ${
            ownedCards.length
              ? ownedCards
                  .map(
                    (c) => `<span class="owned-chip">
                      ${c.icon ? `<img src="${esc(c.icon)}" alt="">` : ''}
                      <span>${esc(c.name)}</span>
                      <button data-act="remove-owned" data-id="${c.id}" title="移除">×</button>
                    </span>`,
                  )
                  .join('')
              : '<span class="muted" style="font-size:12px">锁定每轮选择的海克斯后，下一轮识别会自动高亮强联动组合</span>'
          }
          ${ownedCards.length ? '<button class="btn btn-ghost btn-sm" style="margin-left:auto" data-act="reset-owned">新一局重置</button>' : ''}
        </div>

        ${offersHtml}

        ${
          build.length
            ? `<div>
                <div style="font-size:12.5px;font-weight:700;color:var(--gold-bright);margin-bottom:8px">★ 首选海克斯联动六格出装参考</div>
                <div class="build-row">
                  ${build
                    .map(
                      (it) => `<div class="build-slot">
                        ${it.icon ? `<img src="${esc(it.icon)}" alt="">` : ''}
                        <strong>${esc(it.name)}</strong>
                        <small>${esc(it.label)}</small>
                      </div>`,
                    )
                    .join('')}
                </div>
              </div>`
            : ''
        }

        <div class="shortcut-hints">
          <div class="shortcut-hints-group">
            <span class="shortcut-hint-item"><kbd>F8</kbd> 重随立即重扫</span>
            <span class="shortcut-hint-item"><kbd>Alt+X</kbd> 显隐游戏悬浮窗</span>
            <span class="shortcut-hint-item"><kbd>Alt+1~4</kbd> 快速锁定对应卡位</span>
          </div>
          <span>${api?.platform === 'win32' ? 'WinRT 本地 OCR · 自动兼容 3/4 卡' : '本地 OCR · 自动兼容 3/4 卡'}</span>
        </div>
      </div>

      ${quickHeroDock}
    </div>`;
  }

  // CASE C: Default First-Time Desktop Onboarding & Status Dashboard
  const topHeroes = getRankedHeroes().slice(0, 8);
  const patchText = patchLabel(status?.patch || catalog?.patch);
  const matchesText = stats?.matches ? `${Math.round(stats.matches / 10000)} 万场` : '已就绪';

  return `<div class="scroll-view">
    <div class="dash-hero">
      <section class="card card-gold">
        <div>
          <h1 class="onboarding-title">打开游戏就能用 · 3 步自动推荐海克斯</h1>
          <p class="onboarding-sub" style="margin-top:6px">
            完全外置只读（不改客户端文件、不读游戏内存）。挂在后台即可自动联动，无需像网页一样切屏手动查表。
          </p>
        </div>

        <div class="steps-grid">
          <div class="step-box">
            <span class="step-num">1</span>
            <strong>游戏开「无边框」</strong>
            <p>启动英雄联盟（视频模式选无边框），本客户端会自动检测到你进入选人或对局。</p>
          </div>
          <div class="step-box">
            <span class="step-num">2</span>
            <strong>选人自动看备选池</strong>
            <p>大乱斗摇完骰子时，客户端自动读取备选池全部英雄，直接告诉你拿谁胜率最高。</p>
          </div>
          <div class="step-box">
            <span class="step-num">3</span>
            <strong>海克斯刷新秒出浮层</strong>
            <p>局内刷出三选一时自动（或按 <kbd>F8</kbd>）本地 OCR 识别，游戏画面上方直接浮出首选与强联动。</p>
          </div>
        </div>

        <div class="cta-row">
          <button class="btn btn-gold btn-lg" data-sim="champ-select">${ICONS.play}<span>一键演练完整一局（30秒看懂效果）</span></button>
          <button class="btn btn-cyan btn-lg" data-act="open-demo">${ICONS.game}<span>打开三选一测试页，按 F8 实测 OCR</span></button>
          <button class="btn btn-ghost" data-act="open-calibrator">${ICONS.target}<span>框选校准</span></button>
        </div>
      </section>

      <aside class="card">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <h3>运行环境自检</h3>
          <button class="btn btn-ghost btn-sm" data-act="go-settings">去设置</button>
        </div>
        <div class="checklist">
          <div class="check-row">
            <span class="check-left">${ICONS.chart}<span>国服数据（${esc(patchText)}）</span></span>
            <span class="check-badge ok">${esc(matchesText)}</span>
          </div>
          <div class="check-row">
            <span class="check-left">${ICONS.eye}<span>本地 OCR 引擎</span></span>
            <span class="check-badge ${ocrHealth.ready ? 'ok' : 'warn'}">${esc(ocrHealth.label)}</span>
          </div>
          <div class="check-row">
            <span class="check-left">${ICONS.overlay}<span>游戏内透明悬浮窗</span></span>
            <span class="check-badge ${config?.overlayEnabled ? 'ok' : 'wait'}">${config?.overlayEnabled ? '已启用' : '已关闭'}</span>
          </div>
          <div class="check-row">
            <span class="check-left">${ICONS.game}<span>英雄联盟客户端</span></span>
            <span class="check-badge ${gameState?.connected ? 'ok' : 'wait'}">${gameState?.connected ? '已连接' : '等待启动'}</span>
          </div>
        </div>
        <p class="muted" style="font-size:11.5px;line-height:1.55">
          提示：当前未启动游戏时，点击左侧<strong>「一键演练」</strong>或<strong>「打开三选一测试页」</strong>即可零门槛实机验收透明悬浮窗与本地 ${api?.platform === 'win32' ? 'WinRT' : 'Apple Vision'} OCR。
        </p>
      </aside>
    </div>

    <section class="card">
      <div style="display:flex;justify-content:space-between;align-items:center">
        <div>
          <h3>快速手动锁定英雄（直接进入三选一工作台）</h3>
          <p class="muted" style="font-size:12px;margin-top:2px">点击任意本期 S 级强势英雄即可立即开始查海克斯或配合 F8 测试 OCR</p>
        </div>
        <button class="btn btn-ghost btn-sm" data-act="go-heroes">浏览全部 173 位英雄 →</button>
      </div>
      <div class="quick-hero-grid">
        ${topHeroes
          .map(
            (h) => `<button class="master-item" style="border:1px solid var(--line);background:rgba(7,11,20,0.58);padding:9px" data-act="set-live-hero" data-id="${h.id}">
              <img src="${esc(h.icon)}" alt="">
              <span class="master-item-info">
                <strong>${esc(h.name)}</strong>
                <small class="num-win" style="font-weight:700">${pct(h.win_rate)}</small>
              </span>
            </button>`,
          )
          .join('')}
      </div>
    </section>
  </div>`;
}

// ==================== VIEW 2: DESKTOP SPLIT-PANE HEROES ====================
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
                <h2 style="font-size:20px">${esc(selected.name)}</h2>
                ${tierTag(selected.tier)}
                <span class="muted" style="font-size:12px">全榜第 ${selected.winRank} 名</span>
              </div>
              <p class="muted" style="font-size:12.5px;margin-top:3px">${esc(selected.title)} · 胜率 <strong class="num-win">${pct(selected.win_rate)}</strong> · 登场率 <strong>${pct(selected.appearance)}</strong></p>
            </div>
          </div>
          <div class="cta-row">
            <button class="btn btn-gold" data-act="set-live-hero" data-id="${selected.id}">⚡ 设为本局英雄（去三选一）</button>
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
                            ${r.icon ? `<img src="${esc(r.icon)}" width="26" height="26" style="border-radius:6px" loading="lazy">` : ''}
                            <strong>${esc(r.name)}</strong>
                            ${rarityTag(r.rarity)}
                          </div>
                        </td>
                        <td class="${(r.win_rate ?? 0) >= 0.5 ? 'num-win' : ''}" style="font-weight:750">${r.low_sample ? '<span class="muted">样本不足</span>' : pct(r.win_rate)}</td>
                        <td class="${d > 0 ? 'num-win' : d < 0 ? 'num-loss' : 'muted'}" style="font-weight:700">${Number.isFinite(d) ? `${d > 0 ? '+' : ''}${d.toFixed(2)}` : '—'}</td>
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
                      <h3>${idx === 0 ? '★ 首推六格方案' : `备选方案 ${idx}`}</h3>
                      ${build ? `<span class="num-win" style="font-weight:800">核心三件胜率 ${pct(build.wr)}</span>` : ''}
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

// ==================== VIEW 3: DESKTOP SPLIT-PANE AUGMENTS & ARCHETYPES ====================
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
        <span class="sb-ico">✦</span>
        <span class="master-item-info">
          <strong>${esc(a.name)}</strong>
          <small>${esc(a.tagline)}</small>
        </span>
      </button>`,
    ).join('');

    detailHtml = `<div class="card card-gold">
        <h2 style="color:var(--gold-bright)">${esc(arch.name)}</h2>
        <p class="onboarding-sub">${esc(arch.tagline)} · 当前版本收录 ${pairs.length} 组已验证强联动</p>
      </div>
      <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px">
        ${pairs
          .map(
            ({ a, b, reason }) => `<div class="card" style="padding:14px;gap:10px">
              <div style="display:flex;align-items:center;gap:8px">
                <button class="master-item" style="padding:6px;border:1px solid var(--line)" data-act="jump-aug" data-id="${a.id}">
                  <img src="${esc(a.icon)}" alt="" style="width:28px;height:28px">
                  <span class="master-item-info"><strong>${esc(a.name)}</strong>${rarityTag(a.rarity)}</span>
                </button>
                <span style="color:var(--gold-bright);font-weight:800">+</span>
                <button class="master-item" style="padding:6px;border:1px solid var(--line)" data-act="jump-aug" data-id="${b.id}">
                  <img src="${esc(b.icon)}" alt="" style="width:28px;height:28px">
                  <span class="master-item-info"><strong>${esc(b.name)}</strong>${rarityTag(b.rarity)}</span>
                </button>
              </div>
              <p style="font-size:12.5px;color:var(--text-soft);line-height:1.5">${esc(reason)}</p>
            </div>`,
          )
          .join('')}
      </div>`;
  } else {
    masterListHtml = filtered
      .slice(0, 120)
      .map(
        (a) => `<button type="button" class="master-item${selected?.id === a.id ? ' is-selected' : ''}" data-act="select-aug" data-id="${a.id}">
          ${a.icon ? `<img src="${esc(a.icon)}" alt="" loading="lazy">` : ''}
          <span class="master-item-info">
            <strong>${esc(a.name)}</strong>
            <small>${esc(a.rarity)}</small>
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

      detailHtml = `<div class="card card-gold">
          <div class="match-header">
            <div class="match-hero-id">
              ${selected.icon ? `<img src="${esc(selected.icon)}" alt="">` : ''}
              <div>
                <div style="display:flex;align-items:center;gap:8px">
                  <h2 style="font-size:20px">${esc(selected.name)}</h2>
                  ${rarityTag(selected.rarity)}
                </div>
                <p class="muted" style="font-size:12.5px;margin-top:4px">全榜胜率 <strong class="num-win">${pct(selected.stats?.win_rate)}</strong> · 登场率 <strong>${pct(selected.stats?.appearance)}</strong></p>
              </div>
            </div>
          </div>
          <p style="font-size:13.5px;color:var(--text-soft);line-height:1.6;white-space:pre-line">${esc(selected.description || '暂无说明')}</p>
        </div>

        <div class="card">
          <h3>最适配英雄（点击直达出装）</h3>
          <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:8px">
            ${fitting
              .map(
                (h) => `<button class="master-item" style="border:1px solid var(--line);background:rgba(7,11,20,0.58)" data-act="inspect-hero" data-id="${h.id}">
                  <img src="${esc(h.icon)}" alt="">
                  <span class="master-item-info"><strong>${esc(h.name)}</strong><small>持有 ${pct(h.pick)}</small></span>
                  <span class="master-item-stat num-win">${pct(h.wr)}</span>
                </button>`,
              )
              .join('') || '<span class="muted">暂无足够样本</span>'}
          </div>
        </div>

        <div class="card">
          <h3>强联动海克斯组合 (${related.length})</h3>
          <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px">
            ${related
              .map(
                ({ card, reason }) => `<button class="master-item" style="border:1px solid var(--line);background:rgba(7,11,20,0.58);align-items:flex-start;padding:10px" data-act="select-aug" data-id="${card.id}">
                  <img src="${esc(card.icon)}" alt="">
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
          <button class="pill" data-act="aug-mode" data-id="archetypes" aria-pressed="${ui.augMode === 'archetypes'}">✦ 7 大流派图谱</button>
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

// ==================== VIEW 4: SETTINGS & CALIBRATION ====================
function renderSettingsView() {
  return `<div class="scroll-view">
    <div>
      <h1 style="font-size:20px;color:var(--gold-bright)">设置、屏幕校准与数据同步</h1>
      <p class="muted" style="margin-top:4px">配置游戏内透明悬浮窗、OCR 识别区域与国服线上数据源</p>
    </div>

    <div class="settings-grid">
      <section class="card">
        <h3>局内识别与悬浮窗</h3>
        <div class="setting-row">
          <div>
            <strong>对局中自动检测海克斯刷新</strong>
            <div class="muted" style="font-size:12px">仅在进游戏后启用低频识别，出现三选一自动浮出推荐</div>
          </div>
          <input type="checkbox" class="toggle" data-cfg="autoScan" ${config?.autoScan ? 'checked' : ''}>
        </div>
        <div class="setting-row">
          <div>
            <strong>启用游戏内透明置顶悬浮窗</strong>
            <div class="muted" style="font-size:12px">鼠标穿透不挡操作（需将 LOL 视频模式设为无边框）</div>
          </div>
          <input type="checkbox" class="toggle" data-cfg="overlayEnabled" ${config?.overlayEnabled ? 'checked' : ''}>
        </div>
        <div class="setting-row">
          <div>
            <strong>识别目标显示器</strong>
            <div class="muted" style="font-size:12px">多屏用户请选择运行英雄联盟的那块屏幕</div>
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
          <button class="btn btn-gold" data-act="open-calibrator">${ICONS.target}<span>打开可视化识别框校准器</span></button>
          <button class="btn btn-cyan" data-act="open-demo">${ICONS.game}<span>打开三选一测试页</span></button>
        </div>
      </section>

      <section class="card">
        <h3>全局快捷键与数据同步</h3>
        <div class="setting-row">
          <span>立即识别当前屏幕海克斯（重随后推荐）</span>
          <kbd>${esc(config?.hotkeys?.scan || 'F8')}</kbd>
        </div>
        <div class="setting-row">
          <span>显示 / 隐藏游戏内透明悬浮窗</span>
          <kbd>${esc(config?.hotkeys?.toggleOverlay || 'Alt+X')}</kbd>
        </div>
        <div class="setting-row">
          <span>显示 / 最小化本桌面主窗口</span>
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
      const badgeText =
        isChecking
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
            <h3>客户端版本与在线更新</h3>
            <p class="muted" style="font-size:12px;margin-top:3px">当前客户端版本：<strong>v${esc(appVersion)}</strong>${up.latestVersion ? ` · 线上最新：v${esc(up.latestVersion)}${sizeText}` : ''}</p>
          </div>
          <span class="check-badge ${badgeCls}">${esc(badgeText)}</span>
        </div>

        <div class="setting-row">
          <div>
            <strong>启动时自动检测客户端新版本</strong>
            <div class="muted" style="font-size:12px">从 GitHub Releases 自动查询新版本并提示一键升级</div>
          </div>
          <input type="checkbox" class="toggle" data-cfg="autoCheckUpdate" ${config?.autoCheckUpdate !== false ? 'checked' : ''}>
        </div>

        ${
          isDownloading
            ? `<div class="update-progress-wrap">
                <div class="update-progress-head">
                  <span>正在下载安装包 ${esc(up.fileName || '')}…</span>
                  <span>${esc(dlText)} · ${up.percent || 0}%</span>
                </div>
                <div class="update-progress-track"><div class="update-progress-bar" style="width:${Math.max(2, up.percent || 0)}%"></div></div>
              </div>`
            : ''
        }

        ${up.error ? `<p style="font-size:12px;color:var(--loss)">${esc(up.error)}</p>` : ''}
        ${
          hasUpdate && up.releaseNotes
            ? `<div class="update-notes">${esc(up.releaseNotes.slice(0, 600))}</div>`
            : ''
        }

        <div class="cta-row">
          <button class="btn btn-cyan" data-act="check-update" ${isChecking || isDownloading ? 'disabled' : ''}>${ICONS.refresh}<span>${isChecking ? '正在检查更新…' : '立即检查更新'}</span></button>
          ${
            hasUpdate && up.downloadUrl
              ? `<button class="btn btn-gold" data-act="download-update" ${isDownloading ? 'disabled' : ''}>${ICONS.download}<span>${isDownloading ? '正在下载安装包…' : `下载并安装 v${esc(up.latestVersion)}`}</span></button>`
              : ''
          }
          <button class="btn btn-ghost" data-act="open-releases">前往 GitHub Releases</button>
        </div>
      </section>`;
    })()}

    <section class="card">
      <h3>安全与合规说明</h3>
      <p class="muted" style="font-size:12.5px;line-height:1.65">
        本客户端采用 <strong>100% 零内存注入架构</strong>：仅通过本地只读 LCU / Live Client Data（127.0.0.1:2999）读取英雄信息，并通过系统原生本地 OCR（Windows WinRT OCR / macOS Apple Vision）识别屏幕文字，不修改任何游戏客户端文件，不模拟鼠标键盘操作。仅限个人学习与自用。
      </p>
    </section>
  </div>`;
}

// ==================== MASTER PAINT & EVENTS ====================
function paint() {
  paintSidebar();
  if (ui.view === 'heroes') workspace.innerHTML = renderHeroesSplitView();
  else if (ui.view === 'augments') workspace.innerHTML = renderAugmentsSplitView();
  else if (ui.view === 'settings') workspace.innerHTML = renderSettingsView();
  else workspace.innerHTML = renderLiveView();
}

document.querySelector('.sb-nav').addEventListener('click', (e) => {
  const btn = e.target.closest('.sb-nav-item');
  if (!btn) return;
  ui.view = btn.dataset.view;
  paint();
});

document.getElementById('sb-scan-btn').addEventListener('click', async () => {
  showToast('正在调用本地 OCR 识别当前屏幕…');
  const res = await api.scanNow();
  if (res?.error) showToast(`识别提示：${res.error}`);
  else if (res?.matchedCount) showToast(`识别成功：命中 ${res.matchedCount}/${res.slotCount || 3} 项（${res.elapsedMs}ms）`);
  else showToast('当前屏幕未检测到海克斯卡片（支持 3 卡/4 卡，可打开校准器测试）');
});

document.getElementById('sb-overlay-btn').addEventListener('click', async () => {
  const res = await api.toggleOverlay();
  showToast(res?.visible ? '已显示游戏内透明悬浮窗' : '已隐藏游戏内悬浮窗');
});

workspace.addEventListener('input', (e) => {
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

workspace.addEventListener('change', async (e) => {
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
    if (step === 'champ-select') showToast('模拟选人：已自动带入 4 位大乱斗备选池英雄');
    if (step === 'in-game') showToast('模拟进入对局：已自动锁定【无极剑圣】');
    if (step === 'augment-roll-1') showToast('模拟三选一海克斯：透明悬浮窗已在桌面弹出！');
    if (step === 'augment-roll-4') showToast('模拟城邦四海克斯：4 卡透明悬浮窗已在桌面弹出！');
    if (step === 'augment-roll-2-synergy') showToast('模拟第 2 轮：已触发【关键暴击 + 珠光护手】强联动！');
    if (step === 'reset') {
      ui.manualHeroId = '';
      showToast('已结束模拟演练');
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
  if (act === 'go-settings') { ui.view = 'settings'; return paint(); }
  if (act === 'go-heroes') { ui.view = 'heroes'; return paint(); }

  if (act === 'set-live-hero') {
    ui.manualHeroId = id;
    await api.setManualHero(id);
    ui.view = 'live';
    showToast('已设为当前对局参考英雄');
    return paint();
  }
  if (act === 'clear-live-hero') {
    ui.manualHeroId = '';
    await api.simulate('reset');
    return paint();
  }
  if (act === 'inspect-hero') {
    ui.selectedHeroId = id;
    ui.view = 'heroes';
    return paint();
  }
  if (act === 'add-compare') {
    if (id && !ui.compareHeroIds.includes(id) && ui.compareHeroIds.length < 4) {
      ui.compareHeroIds.push(id);
    }
    ui.compareQuery = '';
    return paint();
  }
  if (act === 'clear-compare') {
    ui.compareHeroIds = [];
    ui.compareQuery = '';
    return paint();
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

  if (act === 'lock-owned') {
    await api.lockOwnedAugment(id);
    showToast('已锁定到本局已选海克斯，下一轮将自动计算联动！');
    return;
  }
  if (act === 'remove-owned') {
    await api.removeOwnedAugment(id);
    return;
  }
  if (act === 'reset-owned') {
    await api.resetOwnedAugments();
    showToast('已清空本局已选海克斯');
    return;
  }
  if (act === 'save-sync') {
    const val = document.getElementById('cfg-server-url')?.value?.trim() || '';
    config = await api.updateConfig({ serverUrl: val });
    showToast('正在同步最新国服数据…');
    const res = await api.syncDataNow();
    dataInfo = { ...dataInfo, source: res.source || dataInfo.source };
    if (res.error) showToast(`同步失败（已使用本地数据）：${res.error}`);
    else showToast(res.updated ? '✓ 已更新至最新国服快照' : '✓ 当前已是最新国服数据');
    await loadData();
    paint();
    return;
  }
  if (act === 'check-update') {
    showToast('正在检测客户端新版本…');
    updateState = await api.checkForUpdates();
    if (updateState?.hasUpdate) showToast(`发现新版本 v${updateState.latestVersion}，可一键下载更新！`);
    else if (updateState?.status === 'error') showToast(`检测失败：${updateState.error}`);
    else showToast(`当前已是最新版本 v${appVersion}`);
    paint();
    return;
  }
  if (act === 'download-update') {
    showToast('开始下载新版安装包，下载完成后将自动启动安装程序…');
    const res = await api.downloadAndInstallUpdate();
    if (res?.error) showToast(`下载失败：${res.error}`);
    paint();
    return;
  }
  if (act === 'open-releases') {
    const repo = config?.updateRepo || 'chengfeixue/haidou-aram';
    await api.openExternal(updateState?.releaseUrl || `https://github.com/${repo}/releases`);
    return;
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
  const [boot] = await Promise.all([api.getBootstrap(), loadData()]);
  appVersion = boot.appVersion || appVersion;
  config = boot.config;
  gameState = boot.gameState;
  dataInfo = boot.dataInfo;
  displays = boot.displays || [];
  ocrHealth = boot.ocrHealth || ocrHealth;
  ownedAugments = boot.ownedAugments || [];
  recommendation = boot.recommendation || null;
  updateState = boot.updateState || null;

  api.onGameState((gs) => {
    const prevPhase = gameState?.phase;
    gameState = gs;
    if (gs.phase === 'ChampSelect' || (prevPhase === 'InProgress' && gs.phase !== 'InProgress')) {
      lastOcr = null;
      ui.manualHeroId = '';
      if (gs.phase === 'ChampSelect') {
        recommendation = null;
        ownedAugments = [];
      }
    }
    if (gs.phase === 'ChampSelect' || gs.phase === 'InProgress') ui.view = 'live';
    paint();
  });

  api.onRecommendation((payload) => {
    recommendation = payload?.recommendation || null;
    ownedAugments = payload?.ownedAugments || ownedAugments;
    if (gameState?.phase !== 'ChampSelect' && recommendation?.offers?.some((o) => !o.empty)) {
      ui.view = 'live';
    }
    paint();
  });

  api.onOcrStatus((st) => {
    lastOcr = st || null;
    paint();
  });

  api.onConfigUpdated((cfg) => {
    config = cfg;
    paint();
  });

  api.onDataUpdated(async (info) => {
    dataInfo = { ...dataInfo, ...info };
    await loadData();
    paint();
  });

  api.onUpdateStatus?.((st) => {
    const newlyAvailable = st?.hasUpdate && !updateState?.hasUpdate;
    updateState = st;
    if (newlyAvailable) {
      showToast(`发现客户端新版本 v${st.latestVersion}，可在「设置与校准」中一键更新`);
    }
    paint();
  });

  paint();
})();
