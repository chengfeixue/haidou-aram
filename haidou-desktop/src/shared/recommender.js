'use strict';

// Shared synergy, champ-select sorting & multi-augment dynamic loadout engine (282 augments aware).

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
const TIER_ORDER = { S: 0, A: 1, B: 2, C: 3 };

// Layer 1: Explicit augment -> direct must-have item bindings (verified against CN catalog.json)
const AUGMENT_EXPLICIT_ITEMS = {
  '1336': ['3031'], // 升级：无尽之刃 -> 无尽之刃
  '1320': ['6676'], // 升级：收集者 -> 收集者
  '1318': ['3157'], // 升级：中娅 -> 中娅沙漏
  '1319': ['6664', '3068'], // 升级：献祭 -> 璀璨回响 / 日炎圣盾
  '1379': ['124011'], // 升级：花晓之剑 -> 花晓之剑
  '2140': ['3074'], // 升级：贪欲九头蛇 -> 贪欲九头蛇
  '2143': ['6610'], // 升级：焚天 -> 焚天
  '2157': ['6333'], // 升级：死亡之舞 -> 死亡之舞
  '3150': ['4646'], // 升级：风暴狂涌 -> 风暴狂涌
  '1996': ['3078', '3100', '6662', '2510'], // 升级：耀光 -> 咒刃装备
  '1152': ['3084'], // 钢化你心 -> 心之钢
  '7010': ['3084'], // 时光发条：心之钢 -> 心之钢
};

// Layer 2: Curated augment -> playstyle tags + archetype item pools
const AUGMENT_ARCHETYPE_OVERRIDES = {
  '1047': ['crit'],
  '1048': ['crit', 'ap_haste'],
  '3123': ['crit', 'ap_haste'],
  '1092': ['crit', 'burn'],
  '1077': ['crit'],
  '1328': ['crit', 'onhit'],
  '1080': ['crit'],
  '1356': ['crit'],
  '3018': ['crit'],
  '2009': ['crit', 'ap_haste'],
  '1225': ['onhit'],
  '1058': ['onhit'],
  '2010': ['onhit', 'crit'],
  '1087': ['onhit'],
  '1079': ['onhit'],
  '1022': ['onhit'],
  '1029': ['onhit', 'burn'],
  '1036': ['burn'],
  '1045': ['burn', 'ap_haste'],
  '1030': ['ap_haste'],
  '1390': ['ap_haste'],
  '1129': ['ap_haste'],
  '1180': ['ap_haste'],
  '1068': ['ap_haste'],
  '1098': ['ap_haste'],
  '3059': ['mana', 'ap_haste'],
  '1056': ['mana', 'hp_tank'],
  '1041': ['hp_tank'],
  '1013': ['hp_tank'],
  '1353': ['hp_tank'],
  '1181': ['hp_tank'],
  '2102': ['hp_tank'],
  '1152': ['hp_tank'],
  '3263': ['resist_tank'],
  '3264': ['resist_tank'],
  '3265': ['resist_tank'],
  '1063': ['resist_tank'],
  '1141': ['heal_shield'],
  '1095': ['heal_shield'],
  '1037': ['heal_shield'],
  '1118': ['heal_shield', 'crit'],
  '1015': ['heal_shield'],
  '3149': ['heal_shield'],
  '1005': ['heal_shield'],
  '1324': ['heal_shield', 'resist_tank'],
};

const ARCHETYPE_ITEMS = {
  crit: ['3031', '6676', '3036', '3033', '6675', '3094', '3046', '3085', '3072', '3508', '4645', '3032'],
  onhit: ['3153', '3124', '6672', '3091', '3302', '3115', '3085', '3078', '3087'],
  burn: ['6653', '2503', '3116', '4645', '3135', '3137'],
  ap_haste: ['3089', '4645', '4646', '3135', '3137', '6655', '4628', '4629', '3157', '3118', '3040', '3003', '3100'],
  mana: ['3003', '3040', '3004', '3042', '3119', '3121', '6657', '6655', '2503', '3110', '3118'],
  hp_tank: ['3084', '3083', '2501', '3748', '2502', '6664', '3068', '3065', '3119', '3121', '3053'],
  resist_tank: ['6665', '3075', '2504', '3065', '3143', '3110', '4401', '2502', '3190', '6662'],
  heal_shield: ['6617', '3107', '3504', '6616', '6621', '3222', '6620', '3190', '2065'],
};

const EXCLUSIVE_GROUPS = [
  ['3003', '3040'],
  ['3004', '3042'],
  ['3119', '3121'],
  ['3033', '3036', '6694'],
  ['3053', '3156', '6673'],
  ['3068', '6664'],
  ['3074', '3748', '6631', '6698', '226668'],
  ['3078', '3100', '6662', '2510'],
  ['3135', '3137'],
  ['2526', '2530'],
];

const UPGRADE_EQUIVALENTS = [
  ['3003', '3040'],
  ['3004', '3042'],
  ['3119', '3121'],
  ['2526', '2530'],
];

const UPGRADED_BOOTS = new Set([
  '3005', '3006', '3008', '3009', '3020', '3047', '3111', '3117', '3158',
]);

const SUPPORT_ITEMS = new Set([
  '2065', '2526', '2530', '3050', '3107', '3109', '3190',
  '3222', '3504', '4005', '6616', '6617', '6620', '6621',
]);

function pct(val) {
  return Number.isFinite(val) ? `${(val * 100).toFixed(2)}%` : '—';
}

function heroTier(rank, total) {
  if (rank <= Math.ceil(total * 0.1)) return 'S';
  if (rank <= Math.ceil(total * 0.3)) return 'A';
  if (rank <= Math.ceil(total * 0.65)) return 'B';
  return 'C';
}

function isExclusive(a, b) {
  const sa = String(a);
  const sb = String(b);
  if (sa === sb) return true;
  return EXCLUSIVE_GROUPS.some((g) => g.includes(sa) && g.includes(sb));
}

function itemStyle(id, metadata) {
  const sid = String(id);
  const types = metadata?.[sid]?.types ?? [];
  if (SUPPORT_ITEMS.has(sid)) return 'support';
  if (
    types.some((t) =>
      ['Damage', 'AttackSpeed', 'CriticalStrike', 'ArmorPenetration'].includes(t),
    )
  ) {
    return 'physical';
  }
  if (types.includes('SpellDamage')) return 'magic';
  if (types.some((t) => ['Armor', 'SpellBlock', 'Health'].includes(t))) return 'tank';
  return '';
}

function preferredStyle(ids, metadata) {
  const counts = new Map();
  for (const id of ids) {
    const role = itemStyle(id, metadata);
    if (role) counts.set(role, (counts.get(role) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] || '';
}

function isItemBought(itemId, boughtSet, isBootSlot = false) {
  if (!boughtSet || !boughtSet.size) return false;
  const sid = String(itemId);
  if (boughtSet.has(sid)) return true;
  if (isBootSlot) {
    for (const b of boughtSet) {
      if (UPGRADED_BOOTS.has(b)) return true;
    }
  }
  for (const pair of UPGRADE_EQUIVALENTS) {
    if (pair.includes(sid) && pair.some((x) => boughtSet.has(x))) return true;
  }
  return false;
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

/**
 * Sort champion-select pool:
 *   1. Current selected hero ALWAYS first
 *   2. Remaining bench heroes sorted by Tier (S -> A -> B -> C), then win_rate desc
 */
function sortChampSelectPool(poolIds, currentHeroId, heroMap) {
  const curId = String(currentHeroId || '');
  const uniqueIds = [...new Set([curId, ...(poolIds || []).map(String)].filter(Boolean))];
  const heroes = uniqueIds
    .map((id) => (heroMap instanceof Map ? heroMap.get(id) : heroMap?.[id]))
    .filter(Boolean);

  heroes.sort((a, b) => {
    const aCur = a.id === curId ? 0 : 1;
    const bCur = b.id === curId ? 0 : 1;
    if (aCur !== bCur) return aCur - bCur;
    const ta = TIER_ORDER[a.tier] ?? 9;
    const tb = TIER_ORDER[b.tier] ?? 9;
    if (ta !== tb) return ta - tb;
    return (b.win_rate ?? 0) - (a.win_rate ?? 0) || (a.winRank ?? 999) - (b.winRank ?? 999);
  });

  const currentHero = heroes.find((h) => h.id === curId) || null;
  const highestWinHero = [...heroes].sort((a, b) => (b.win_rate ?? 0) - (a.win_rate ?? 0))[0] || null;
  const bestSwapId =
    highestWinHero &&
    highestWinHero.id !== curId &&
    (!currentHero || (highestWinHero.win_rate ?? 0) > (currentHero.win_rate ?? 0) + 0.005)
      ? highestWinHero.id
      : '';

  return {
    heroes,
    currentHeroId: curId,
    bestSwapId,
  };
}

/**
 * Infer playstyle archetypes for any of the 282 augments from curated table + Chinese text semantics.
 */
function inferAugmentArchetypes(card) {
  if (!card) return [];
  const tags = new Set(AUGMENT_ARCHETYPE_OVERRIDES[card.id] || []);
  const text = `${card.name || ''} ${card.description || ''}`;

  if (/暴击/.test(text) && !/暴击治疗/.test(text)) tags.add('crit');
  if (/攻击特效|攻速|攻击速度|弩箭|分裂箭/.test(text)) tags.add('onhit');
  if (/灼烧|持续伤害|燃烧/.test(text)) tags.add('burn');
  if (/法术强度|法强|技能急速/.test(text)) tags.add('ap_haste');
  if (/法力值|最大法力/.test(text)) tags.add('mana');
  if (/最大生命值|额外生命值|心之钢|体型/.test(text)) tags.add('hp_tank');
  if (/护甲和魔法抗性|额外魔抗|额外护甲|双抗/.test(text)) tags.add('resist_tank');
  if (/治疗和护盾|治疗效果|护盾强度|治疗友军/.test(text)) tags.add('heal_shield');

  return [...tags];
}

/**
 * Extract explicit item IDs referenced in augment name/description (e.g. 【无尽之刃】, 【中娅沙漏】).
 */
function extractMentionedItemIds(card, meta) {
  const result = [];
  if (!card || !meta) return result;
  if (AUGMENT_EXPLICIT_ITEMS[card.id]) {
    for (const id of AUGMENT_EXPLICIT_ITEMS[card.id]) {
      if (meta[id]) result.push(id);
    }
  }
  const matches = String(card.description || '').match(/【([^【】]{2,12})】/g) || [];
  if (matches.length) {
    for (const raw of matches) {
      const name = raw.slice(1, -1);
      for (const [itemId, info] of Object.entries(meta)) {
        if (info?.name === name && !result.includes(itemId)) {
          result.push(itemId);
        }
      }
    }
  }
  return result;
}

/**
 * Aggregate item affinities across ALL active augments (0..4) using 3 layers:
 *   1. Official measured hero_augment_items (e.g. 命运之武器 3081)
 *   2. Explicit upgrade/item-bound augments (e.g. 升级：无尽之刃/收集者/中娅/献祭/贪欲/焚天/死舞/心之钢)
 *   3. Playstyle archetype item matching strictly constrained to the hero's real viable item pool!
 */
function collectAugmentItemAffinities(heroId, augmentIds, catalog, stats) {
  const sid = String(heroId || '');
  const heroWin = stats?.heroes?.[sid]?.win_rate ?? 0.5;
  const meta = stats?.item_metadata || {};
  const opts = stats?.build_options?.[sid] || {};
  const heroEquipment = (opts.equipment || []).map(String);
  const heroCoreItems = new Set(
    (stats?.core_builds?.[sid] || []).flatMap((b) => (b.items || []).map(String)),
  );
  // Hero's realistic viable item pool (top 36 popular items + all core_builds items)
  const viablePool = new Set([...heroEquipment.slice(0, 36), ...heroCoreItems]);
  const popularityRank = new Map(heroEquipment.map((id, idx) => [id, idx]));

  const byItem = new Map();
  const addAffinity = (itemId, weight, augCard, reasonTag, forceFirst = false) => {
    if (!itemId || !meta[itemId]) return;
    const prev = byItem.get(itemId) || {
      itemId,
      score: 0,
      forceFirst: false,
      augments: [],
    };
    prev.score += weight;
    if (forceFirst) prev.forceFirst = true;
    if (augCard && !prev.augments.some((a) => a.id === augCard.id)) {
      prev.augments.push({
        id: augCard.id,
        name: augCard.name,
        rarity: augCard.rarity || '',
        reasonTag,
      });
    }
    byItem.set(itemId, prev);
  };

  const list = [...new Set((augmentIds || []).map(String).filter(Boolean))];
  for (const aid of list) {
    const augCard = getAugmentCard(aid, catalog, stats);
    if (!augCard) continue;

    // Layer 1: Official measured hero_augment_items (e.g. Destiny's Weapon 3081)
    const measured = stats?.hero_augment_items?.[sid]?.[aid];
    if (measured && Array.isArray(measured.items)) {
      for (const row of measured.items) {
        const itemId = String(row.item || '');
        if (!itemId || !meta[itemId] || !row.games || row.games < 100) continue;
        if (row.low_sample && row.games < 500) continue;
        const wr = row.wins / row.games;
        const ctrlWr = row.control?.games > 0 ? row.control.wins / row.control.games : heroWin;
        const lift = wr - ctrlWr;
        addAffinity(itemId, 0.9 + Math.max(0, lift) * 2.5, augCard, '实测首件', true);
      }
    }

    // Layer 2: Explicit item upgrade / direct item-binding augments (always force-recommended!)
    const explicitIds = extractMentionedItemIds(augCard, meta);
    if (explicitIds.length) {
      // If multiple alternatives (e.g. 升级：耀光 / 升级：献祭), prefer the one in hero's viablePool
      const preferred = explicitIds.filter((id) => viablePool.has(id));
      const targets = preferred.length ? preferred : [explicitIds[0]];
      for (let i = 0; i < targets.length; i++) {
        addAffinity(targets[i], 1.2 - i * 0.15, augCard, '专属升级', i === 0);
      }
    }

    // Layer 3: Playstyle archetype matching strictly within this hero's viablePool
    const archetypes = inferAugmentArchetypes(augCard);
    for (const arch of archetypes) {
      const archItems = ARCHETYPE_ITEMS[arch] || [];
      for (let idx = 0; idx < archItems.length; idx++) {
        const iid = archItems[idx];
        if (!viablePool.has(iid)) continue;
        const popIdx = popularityRank.has(iid) ? popularityRank.get(iid) : 30;
        // Higher score for core/high-popularity items of this hero that match the augment archetype
        const popFactor = Math.max(0.35, 1 - popIdx / 42);
        const rankFactor = Math.max(0.55, 1 - idx * 0.06);
        const coreBoost = heroCoreItems.has(iid) ? 0.14 : 0;
        addAffinity(iid, 0.36 * popFactor * rankFactor + coreBoost, augCard, arch, false);
      }
    }
  }

  return [...byItem.values()].sort(
    (a, b) => Number(b.forceFirst) - Number(a.forceFirst) || b.score - a.score,
  );
}

/**
 * Build ordered 6-slot loadout plans adapting dynamically to ALL owned augments (0..4) + live bought items.
 */
function buildDynamicLoadouts({
  heroId,
  ownedIds = [],
  candidateAid = '',
  boughtItems = [],
  catalog,
  stats,
  maxPlans = 3,
}) {
  const sid = String(heroId || '');
  if (!sid || !stats?.heroes?.[sid]) {
    return { heroId: sid, ownedAugments: [], plans: [], primaryPlan: null };
  }

  const meta = stats.item_metadata || {};
  const opts = stats.build_options?.[sid] || {};
  const bootsId = opts.boots?.[0] ? String(opts.boots[0]) : null;
  const maxNonBoots = bootsId ? 5 : 6;
  const boughtSet = new Set((boughtItems || []).map(String).filter(Boolean));

  const cleanOwned = [...new Set((ownedIds || []).map(String).filter(Boolean))];
  const ownedCards = cleanOwned.map((id) => getAugmentCard(id, catalog, stats)).filter(Boolean);

  const activeAugIds = cleanOwned.length
    ? cleanOwned
    : candidateAid
      ? [String(candidateAid)]
      : [];
  const isPreviewOnly = !cleanOwned.length && Boolean(candidateAid);

  const affinities = collectAugmentItemAffinities(sid, activeAugIds, catalog, stats);
  const affinityMap = new Map(affinities.map((a) => [a.itemId, a]));
  const topSynergy = affinities[0] || null;
  const topStyle = topSynergy ? itemStyle(topSynergy.itemId, meta) : '';

  // Score and sort core_builds so choosing e.g. Crit vs On-Hit vs AP vs Tank augments switches the whole core route!
  const rawCores = [...(stats.core_builds?.[sid] || [])]
    .filter((b) => Array.isArray(b.items) && b.items.length > 0 && b.games > 0)
    .map((b) => {
      const wr = b.wins / b.games;
      const coreIds = b.items.map(String);
      let fitBonus = 0;
      const matchedAugNames = new Set();

      for (const cid of coreIds) {
        const aff = affinityMap.get(cid);
        if (aff) {
          fitBonus += 0.045 + Math.min(0.12, aff.score * 0.14);
          for (const aug of aff.augments) matchedAugNames.add(aug.name);
        }
      }
      if (topStyle) {
        const coreStyle = preferredStyle(coreIds, meta);
        if (coreStyle === topStyle) fitBonus += 0.025;
        else if (
          (topStyle === 'magic' && coreStyle === 'physical') ||
          (topStyle === 'physical' && coreStyle === 'magic')
        ) {
          fitBonus -= 0.04;
        }
      }

      return {
        ...b,
        items: coreIds,
        wr,
        fitBonus,
        totalScore: wr + fitBonus,
        matchedAugNames: [...matchedAugNames],
      };
    })
    .sort((a, b) => b.totalScore - a.totalScore || b.wr - a.wr);

  const selectedCores = (rawCores.length ? rawCores : [null]).slice(0, maxPlans);

  const plans = selectedCores.map((coreBuild, planIdx) => {
    const coreIds = coreBuild?.items || [];
    const entries = [];
    const matchedAugSet = new Set();

    const canAdd = (itemId) => {
      const idStr = String(itemId);
      if (!meta[idStr] || entries.length >= maxNonBoots) return false;
      return !entries.some((e) => isExclusive(e.id, idStr));
    };

    const pushEntry = (itemId, baseLabel) => {
      const idStr = String(itemId);
      if (!canAdd(idStr)) return false;
      const aff = affinityMap.get(idStr);
      const synergyAugments = aff ? aff.augments : [];
      for (const aug of synergyAugments) matchedAugSet.add(aug.name);
      entries.push({
        id: idStr,
        name: meta[idStr].name,
        icon: meta[idStr].icon || '',
        label: baseLabel,
        synergyAugments,
        isBoot: false,
      });
      return true;
    };

    const coreStyle = preferredStyle(coreIds, meta);
    const shouldForceTopFirst =
      planIdx === 0 &&
      topSynergy &&
      (topSynergy.forceFirst ||
        topSynergy.score >= 0.42 ||
        !coreIds.length ||
        coreIds.includes(topSynergy.itemId));

    const planSynergyFirst =
      shouldForceTopFirst &&
      !(
        !topSynergy.forceFirst &&
        topStyle &&
        coreStyle &&
        ((topStyle === 'magic' && coreStyle === 'physical') ||
          (topStyle === 'physical' && coreStyle === 'magic')) &&
        coreBuild?.fitBonus <= 0
      )
        ? topSynergy
        : null;

    // 1. Place highest-affinity augment synergy item first on primary plan
    if (planSynergyFirst) {
      const inCore = coreIds.includes(planSynergyFirst.itemId);
      pushEntry(
        planSynergyFirst.itemId,
        planSynergyFirst.forceFirst ? '必出首件' : inCore ? '联动首件' : '海克斯首件',
      );
    }

    // 2. Follow ordered core 3-item sequence
    for (const cid of coreIds) {
      if (
        planSynergyFirst &&
        cid !== planSynergyFirst.itemId &&
        isExclusive(cid, planSynergyFirst.itemId)
      ) {
        continue;
      }
      const cStyle = itemStyle(cid, meta);
      if (
        planSynergyFirst &&
        !planSynergyFirst.forceFirst &&
        ((topStyle === 'magic' && cStyle === 'physical') ||
          (topStyle === 'physical' && cStyle === 'magic'))
      ) {
        continue;
      }
      const hasAff = affinityMap.has(cid);
      pushEntry(cid, hasAff ? '联动核心' : '核心');
    }

    // 3. Add remaining compatible augment-synergy items from all owned augments
    const activeStyle =
      (planSynergyFirst ? topStyle : '') ||
      coreStyle ||
      preferredStyle(opts.equipment?.slice(0, 5) || [], meta);

    for (const aff of affinities) {
      const aStyle = itemStyle(aff.itemId, meta);
      if (
        !aff.forceFirst &&
        activeStyle &&
        ((activeStyle === 'magic' && aStyle === 'physical') ||
          (activeStyle === 'physical' && aStyle === 'magic'))
      ) {
        continue;
      }
      pushEntry(aff.itemId, aff.forceFirst ? '必出联动' : '海克斯联动');
    }

    // 4. Fill remaining slots by style match then general build_options
    const equipment = (opts.equipment || []).map(String);
    for (const eid of equipment) {
      if (activeStyle && itemStyle(eid, meta) === activeStyle) {
        pushEntry(eid, '补位');
      }
    }
    for (const eid of equipment) {
      pushEntry(eid, '补位');
    }

    // 5. Insert boots at slot #2 (1st core -> Boots -> 2nd core...)
    if (bootsId && meta[bootsId] && entries.length) {
      entries.splice(1, 0, {
        id: bootsId,
        name: meta[bootsId].name,
        icon: meta[bootsId].icon || '',
        label: '鞋子',
        synergyAugments: [],
        isBoot: true,
      });
    }

    // 6. Assign purchase order labels + bought / next-item flags
    let nonBootOrder = 0;
    let nextAssigned = false;
    const orderedItems = entries.map((item, idx) => {
      if (!item.isBoot) nonBootOrder += 1;
      const bought = isItemBought(item.id, boughtSet, item.isBoot);
      let isNext = false;
      if (!bought && !nextAssigned) {
        isNext = true;
        nextAssigned = true;
      }
      return {
        ...item,
        slotOrder: idx + 1,
        orderLabel: item.isBoot ? '鞋子' : `第${nonBootOrder}件`,
        bought,
        isNext,
      };
    });

    const matchedAugments = [...matchedAugSet];
    let title = planIdx === 0 ? '国服最优出装顺序' : `备选顺序 ${planIdx}`;
    let summary = '基于当前版本国服核心三件套胜率与流派顺序生成';
    if (planIdx === 0 && matchedAugments.length) {
      title = isPreviewOnly ? '首选海克斯联动顺序' : '已适配本局海克斯 · 最优顺序';
      const augNames = matchedAugments.slice(0, 3).join(' + ');
      const topItemNames = orderedItems
        .filter((it) => it.synergyAugments.length)
        .slice(0, 2)
        .map((it) => it.name)
        .join('、');
      summary = `已结合【${augNames}】动态调优路线与顺位，优先成型 ${topItemNames || orderedItems[0]?.name || ''}`;
    } else if (planIdx === 0 && ownedCards.length) {
      title = '本局最优出装顺序';
      summary = `已选【${ownedCards.map((c) => c.name).join(' + ')}】，当前海克斯偏通用增益，沿用最高胜率核心顺序`;
    }

    return {
      id: `plan-${planIdx}`,
      title,
      summary,
      coreWinRate: coreBuild?.wr ?? null,
      matchedAugments,
      items: orderedItems,
    };
  });

  return {
    heroId: sid,
    ownedAugments: ownedCards,
    isPreviewOnly,
    plans,
    primaryPlan: plans[0] || null,
  };
}

/**
 * Determine whether the current 3/4-offer roll is weak enough to advise rerolling.
 */
function computeRerollAdvice(evaluatedOffers) {
  const filled = (evaluatedOffers || []).filter((o) => o && !o.empty);
  if (filled.length < 2) {
    return { shouldReroll: false, reason: '', severity: 'none' };
  }
  const hasAnySynergy = filled.some((o) => o.synergies && o.synergies.length > 0);
  if (hasAnySynergy) {
    return { shouldReroll: false, reason: '', severity: 'none' };
  }

  const withDelta = filled.filter((o) => o.hasHeroWin && Number.isFinite(o.delta));
  if (withDelta.length >= 2 && withDelta.every((o) => o.delta < 0)) {
    const bestDelta = Math.max(...withDelta.map((o) => o.delta));
    if (bestDelta <= -0.8) {
      return {
        shouldReroll: true,
        severity: bestDelta <= -2.0 ? 'high' : 'medium',
        reason: `本轮 ${withDelta.length} 项相对胜差均为负（最高仅 ${bestDelta.toFixed(2)}%），建议刷新重随`,
      };
    }
  }

  const withWin = filled.filter((o) => Number.isFinite(o.effectiveWin));
  if (withWin.length >= 2 && withWin.every((o) => o.effectiveWin < 0.48)) {
    const bestWin = Math.max(...withWin.map((o) => o.effectiveWin));
    return {
      shouldReroll: true,
      severity: 'medium',
      reason: `本轮最高胜率仅 ${pct(bestWin)} 且无已选联动，建议刷新重随`,
    };
  }

  return { shouldReroll: false, reason: '', severity: 'none' };
}

/**
 * Evaluate 1..4 detected augments for the active hero + owned augments.
 */
function evaluateAugmentOffers({
  heroId,
  offers,
  ownedIds = [],
  boughtItems = [],
  catalog,
  stats,
}) {
  const hero = getHeroSummary(heroId, stats);
  const evaluated = (offers || []).map((offer, slotIndex) => {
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

  const rerollAdvice = computeRerollAdvice(evaluated);
  const dynamicLoadouts = buildDynamicLoadouts({
    heroId: hero?.id,
    ownedIds,
    candidateAid: bestId,
    boughtItems,
    catalog,
    stats,
  });

  return {
    hero,
    offers: evaluated,
    bestOfferId: bestId,
    rerollAdvice,
    dynamicLoadouts,
    recommendedBuild: dynamicLoadouts.primaryPlan?.items || [],
  };
}

module.exports = {
  SYNERGY_PAIRS,
  TIER_ORDER,
  getHeroSummary,
  getAugmentCard,
  findOwnedSynergies,
  inferAugmentArchetypes,
  sortChampSelectPool,
  buildDynamicLoadouts,
  computeRerollAdvice,
  evaluateAugmentOffers,
};
