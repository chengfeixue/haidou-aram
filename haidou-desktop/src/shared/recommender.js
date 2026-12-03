'use strict';

// Shared synergy & recommendation engine (mirrors web v2.0 scoring logic for Electron main/overlay).

const SYNERGY_PAIRS = [
  ['1047', '1048', '关键暴击提供 50% 暴击几率，珠光护手技能暴击瞬间质变'],
  ['1047', '1092', '高暴击几率让易损触发的装备与持续伤害频繁暴击'],
  ['1047', '1077', '关键暴击叠加灵魂虹吸，暴击吸血续航拉满'],
  ['1047', '1328', '高暴击快速叠满暴击律动 10 层攻速'],
  ['1047', '1118', '关键暴击大幅提高会心治疗暴击率'],
  ['1047', '1080', '关键暴击直接拉满会心防御 50% 减伤触发率'],
  ['1047', '2010', '高暴击让双发快射高频触发额外攻击特效'],
  ['1047', '1336', '高暴击放大升级：无尽之刃额外暴伤上限'],
  ['1047', '3018', '关键暴击配大腕巨额暴伤，成型爆炸输出'],
  ['1022', '3018', '灵巧 60% 攻速直接被大腕转化为暴击伤害'],
  ['1048', '2009', '狂热者法强转暴击，珠光护手让法师技能暴击'],
  ['1048', '3123', '珠光护手 + 珠光手镯双重暴击加成'],
  ['1048', '1092', '技能与装备/持续伤害全部可暴击'],
  ['1030', '1098', '尤里卡 AP 转急速，急急小子急速再转移速'],
  ['1030', '1390', '超凡邪恶叠 AP 持续抬高尤里卡技能急速'],
  ['1030', '3059', '装备蓝量转 AP 并 +15% 法强，与尤里卡双向放大'],
  ['1030', '1129', '高 AP 撑起急速循环 + 神射法师普攻附伤'],
  ['1180', '1390', '超凡邪恶叠 AP 持续增厚超强大脑护盾'],
  ['1390', '1129', '超凡邪恶法强直接放大神射法师普攻附伤'],
  ['1098', '1388', '无限循环往复叠急速，急急小子移速滚雪球'],
  ['1098', '1068', '循环往复稳定 60 急速立刻吃满急急小子移速'],
  ['1098', '1026', '急急小子拉高移速，唯快不破按移速差增伤'],
  ['1045', '1092', '炼狱导管灼烧减 CD，易损让灼烧可暴击'],
  ['1045', '1036', '火上浇油无限灼烧反复触发炼狱导管减 CD'],
  ['1041', '1181', '歌利亚 +35% 生命大幅拉高重量级打击手普攻附伤'],
  ['1041', '2102', '歌利亚高血量同步暴涨高压锅范围灼烧'],
  ['1041', '1353', '歌利亚与坦克引擎双重百分比生命叠乘'],
  ['1041', '1013', '星界躯体 1500 血再吃歌利亚 35% 放大'],
  ['1041', '1152', '三倍心之钢层数配歌利亚血量天花板'],
  ['1181', '1353', '坦克引擎叠血量直接放大重量级打击手附伤'],
  ['1353', '2102', '坦克引擎叠血量体型，高压锅灼烧更恐怖'],
  ['1152', '1181', '三倍心之钢血量让重量级打击手刀刀重锤'],
  ['1152', '2102', '三倍心之钢血量配高压锅站撸融化前排'],
  ['1013', '1181', '星界躯体前期 1500 血立刻拉高普攻附伤'],
  ['1013', '2102', '星界躯体高血量加速高压锅灼烧伤害'],
  ['1056', '1041', '由心及物蓝量转血再吃歌利亚 35% 放大'],
  ['1095', '1141', '全心为你强化盾奶 + 风语者附加高额双抗'],
  ['1118', '1141', '全心为你配会心治疗暴击 40% 奶量爆炸'],
  ['1037', '1141', '急救用具与全心为你双重叠乘治疗护盾'],
  ['1015', '1141', '全心为你抬高奶量，死亡之环转化高额魔法炮击'],
  ['1015', '1037', '急救用具 20% 治疗增幅同步拔高死亡之环伤害'],
  ['1015', '1118', '会心治疗暴击通过死亡之环轰出巨额伤害'],
  ['3149', '1095', '一起抱抱群奶群盾，全队享风语者双抗'],
  ['3149', '1076', '一起抱抱触发多人天音爆范围伤害减速'],
  ['3149', '2104', '一起抱抱极速攒满灵魄炸弹循环群疗'],
  ['3149', '3163', '一起抱抱快速叠满迷人蝴蝶补足伤害'],
  ['1141', '1005', '全心为你叠加喂呜喂呜极限抬血'],
  ['1324', '3263', '超坚定风采高双抗转蛋白粉奶昔超高盾奶'],
  ['1225', '1058', '双刀流额外弩箭触发秘术冲拳双倍减 CD'],
  ['1225', '2010', '双刀流 + 双发快射特效触发频率爆炸'],
  ['1225', '1036', '双刀流额外弩箭极速叠加火上浇油灼烧'],
  ['1225', '1087', '双刀流 + 台风全屏分裂箭附特效清场'],
  ['1029', '1058', '虚幻武器让技能触发秘术冲拳减全技能 CD'],
  ['1029', '1036', '虚幻武器让远程技能也能挂火上浇油灼烧'],
  ['1087', '1058', '台风分裂箭命中同步触发秘术冲拳减 CD'],
  ['1081', '1026', '踢踏舞高移速稳定吃满唯快不破增伤'],
  ['1081', '1079', '战争交响乐配踢踏舞拉扯与攻速拉满'],
  ['1079', '1225', '双刀流极速叠满致命节奏与征服者'],
  ['1115', '1071', '大小瞄准镜叠加 +400 攻击距离安全白嫖'],
  ['1225', '1181', '双刀流高频普攻反复触发重量级打击手'],
  ['1088', '1344', '终极刷新连放双大 + 最终形态护盾吸血'],
  ['1088', '1349', '终极刷新接终极唤醒，双大+刷新基础技能'],
  ['1088', '1011', '终极刷新配你摸不到，连开双大自带无敌'],
  ['1088', '1211', '开大存伤接刷新二段大招打满引爆'],
  ['1088', '1194', '终极刷新 + 精怪魔法群体变羊控场'],
  ['1349', '1344', '开大瞬间同时拿技能刷新、300 急速与巨盾'],
  ['1349', '3118', '终极唤醒收割 + 奥术公理返还大招 CD'],
  ['1344', '1413', '开大同时获巨盾、减伤与群体 2 秒嘲讽'],
  ['3055', '1349', '终极循环往复高频触发终极唤醒 300 急速'],
  ['3055', '1211', '高大招急速让杀戮时间到了覆盖每波团'],
  ['3263', '3264', '超坚定风采魔抗再被秘术卫士放大 25%'],
  ['3263', '3265', '超坚定风采护甲再被坚不可破放大 25%'],
  ['1018', '1149', '定身同时触发巨像护盾 + 余震 + 冰川增幅'],
  ['1018', '1323', '巨像护盾保进场 + 残忍彗星补爆发'],
  ['1018', '1375', '每次定身既拿护盾又永久叠 30 生命值'],
  ['1323', '1149', '冰川减速留人确保残忍彗星必中'],
  ['1323', '1136', '控制链同时叠扇巴掌适应之力 + 残忍彗星'],
  ['1375', '1136', '定身同时叠生命值与适应之力滚雪球'],
  ['1019', '1027', '全凭身法位移 175 急速高频炸大地苏醒'],
  ['1019', '1063', '高频位移瞬间叠满狂徒豪气 5 层双抗'],
  ['1019', '1315', '全凭身法缩短位移 CD 不断触发快中求稳护盾'],
];

const RARITY_MAP = { silver: '白银', gold: '黄金', prismatic: '棱彩' };

function pct(val) {
  return Number.isFinite(val) ? `${(val * 100).toFixed(2)}%` : '—';
}

function heroTier(rank, total) {
  if (rank <= Math.ceil(total * 0.1)) return 'S';
  if (rank <= Math.ceil(total * 0.3)) return 'A';
  if (rank <= Math.ceil(total * 0.65)) return 'B';
  return 'C';
}

function getHeroSummary(heroId, stats) {
  if (!heroId || !stats?.heroes?.[heroId]) return null;
  const sorted = Object.entries(stats.heroes)
    .map(([id, row]) => ({ id: String(id), ...row }))
    .sort((a, b) => (b.win_rate ?? 0) - (a.win_rate ?? 0));
  const idx = sorted.findIndex((h) => h.id === String(heroId));
  if (idx < 0) return null;
  const row = sorted[idx];
  return {
    ...row,
    winRank: idx + 1,
    tier: heroTier(idx + 1, sorted.length),
  };
}

function getAugmentCard(aid, catalog, stats) {
  const sid = String(aid);
  const rec = catalog?.augments?.[sid];
  const mode = rec?.modes?.KIWI ?? rec?.modes?.KIWI_JADE;
  const ref = stats?.augments?.[sid];
  if (!mode && !ref) return null;
  return {
    id: sid,
    name: mode?.name ?? ref?.name ?? sid,
    rarity: mode?.rarity ?? RARITY_MAP[ref?.rarity] ?? '',
    icon: mode?.icon ?? catalog?.extraIcons?.[sid] ?? '',
    description: mode?.description ?? '',
    key: mode?.key ?? '',
    globalStats: stats?.augment_totals?.[sid] ?? null,
  };
}

function findOwnedSynergies(candidateId, ownedIds, catalog, stats) {
  const cid = String(candidateId);
  const ownedSet = new Set((ownedIds || []).map(String));
  if (!ownedSet.size) return [];
  const matches = [];
  for (const [a, b, reason] of SYNERGY_PAIRS) {
    const other = cid === a ? b : cid === b ? a : null;
    if (!other || !ownedSet.has(other)) continue;
    const card = getAugmentCard(other, catalog, stats);
    if (card) matches.push({ id: other, name: card.name, rarity: card.rarity, reason });
  }
  return matches;
}

function buildRecommendedItems(heroId, bestAid, catalog, stats) {
  if (!heroId || !stats) return [];
  const meta = stats.item_metadata || {};
  const coreBuilds = [...(stats.core_builds?.[heroId] || [])]
    .map((b) => ({ ...b, wr: b.wins / b.games }))
    .sort((a, b) => b.wr - a.wr);
  const bestCore = coreBuilds[0]?.items || [];

  const measured = bestAid ? stats.hero_augment_items?.[heroId]?.[bestAid] : null;
  const measuredItems = [...(measured?.items || [])]
    .map((i) => ({ ...i, wr: i.wins / i.games }))
    .sort((a, b) => b.wr - a.wr);
  const featuredId = measuredItems[0]?.item ? String(measuredItems[0].item) : null;

  const opts = stats.build_options?.[heroId];
  const boots = opts?.boots?.[0] ? String(opts.boots[0]) : null;
  const maxNonBoots = boots ? 5 : 6;
  const result = [];
  const seen = new Set();

  const pushItem = (id, label) => {
    const sid = String(id);
    if (!meta[sid] || seen.has(sid) || result.length >= maxNonBoots) return;
    seen.add(sid);
    result.push({ id: sid, name: meta[sid].name, icon: meta[sid].icon, label });
  };

  if (featuredId) pushItem(featuredId, '联动首件');
  for (const cid of bestCore) pushItem(cid, cid === featuredId ? '联动核心' : '核心');
  for (const eid of opts?.equipment || []) pushItem(eid, '补位');
  if (boots && result.length) {
    result.splice(1, 0, {
      id: boots,
      name: meta[boots]?.name || boots,
      icon: meta[boots]?.icon || '',
      label: '鞋子',
    });
  }
  return result;
}

/**
 * Evaluate 1..4 detected augments for the active hero + owned augments.
 */
function evaluateAugmentOffers({ heroId, offers, ownedIds = [], catalog, stats }) {
  const hero = getHeroSummary(heroId, stats);
  const evaluated = offers.map((offer, slotIndex) => {
    if (!offer?.id) return { slotIndex, empty: true };
    const card = getAugmentCard(offer.id, catalog, stats);
    if (!card) return { slotIndex, empty: true };

    const sample = heroId ? stats?.hero_augments?.[String(heroId)]?.[card.id] : null;
    const hasHeroWin = Boolean(sample && !sample.low_sample && Number.isFinite(sample.win_rate));
    const globalWin = card.globalStats?.win_rate ?? null;
    const effectiveWin = hasHeroWin ? sample.win_rate : globalWin;
    const delta = hasHeroWin && hero ? (sample.win_rate - hero.win_rate) * 100 : null;
    const synergies = findOwnedSynergies(card.id, ownedIds, catalog, stats);

    let score = Number.isFinite(effectiveWin) ? effectiveWin : 0;
    if (!hasHeroWin) score -= 0.025;
    if (synergies.length) score += 0.015 * Math.min(synergies.length, 2);

    return {
      slotIndex,
      empty: false,
      id: card.id,
      name: card.name,
      rarity: card.rarity,
      icon: card.icon,
      description: card.description,
      confidence: offer.confidence ?? 1,
      hasHeroWin,
      heroWin: hasHeroWin ? sample.win_rate : null,
      globalWin,
      effectiveWin,
      delta,
      pick: sample?.pick ?? card.globalStats?.appearance ?? null,
      games: sample?.games ?? card.globalStats?.games ?? null,
      synergies,
      score,
      verdict: 'normal',
      reason: '',
    };
  });

  const filled = evaluated.filter((x) => !x.empty).sort((a, b) => b.score - a.score);
  const bestId = filled[0]?.id ?? null;
  const secondId = filled[1]?.id ?? null;

  for (const item of evaluated) {
    if (item.empty) continue;
    if (item.id === bestId) item.verdict = 'best';
    else if (item.id === secondId) item.verdict = 'second';

    const parts = [];
    if (item.hasHeroWin) {
      const d = Number.isFinite(item.delta)
        ? `（较均值 ${item.delta > 0 ? '+' : ''}${item.delta.toFixed(2)}%）`
        : '';
      parts.push(
        item.verdict === 'best'
          ? `组合胜率领先 ${pct(item.heroWin)}${d}`
          : `组合胜率 ${pct(item.heroWin)}${d}`,
      );
    } else if (Number.isFinite(item.globalWin)) {
      parts.push(`样本偏少，参考全英雄胜率 ${pct(item.globalWin)}`);
    } else {
      parts.push('暂无足够胜率样本，建议结合机制判断');
    }
    if (item.synergies.length) {
      parts.push(`与已选【${item.synergies.map((s) => s.name).join(' / ')}】强联动`);
    }
    item.reason = parts.join('；');
  }

  return {
    hero,
    offers: evaluated,
    bestOfferId: bestId,
    recommendedBuild: buildRecommendedItems(hero?.id, bestId, catalog, stats),
  };
}

module.exports = {
  SYNERGY_PAIRS,
  getHeroSummary,
  getAugmentCard,
  findOwnedSynergies,
  evaluateAugmentOffers,
};
