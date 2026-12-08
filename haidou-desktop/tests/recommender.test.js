'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  evaluateAugmentOffers,
  sortChampSelectPool,
  buildDynamicLoadouts,
  computeRerollAdvice,
  inferAugmentArchetypes,
  getAugmentCard,
} = require('../src/shared/recommender');

const catalog = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, '../web/data/catalog.json'), 'utf-8'),
);
const stats = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, '../web/data/stats.json'), 'utf-8'),
);

test('evaluates 3 offers for Master Yi (hero 11) and recommends best pick + build', () => {
  const res = evaluateAugmentOffers({
    heroId: '11',
    offers: [
      { id: '1047', confidence: 0.99 }, // 关键暴击
      { id: '1068', confidence: 0.98 }, // 循环往复
      { id: '1141', confidence: 0.97 }, // 全心为你
    ],
    ownedIds: [],
    catalog,
    stats,
  });

  assert.equal(res.hero.name, '易');
  assert.ok(['S', 'A', 'B', 'C'].includes(res.hero.tier));
  assert.ok(res.bestOfferId);
  const winners = res.offers.filter((o) => o.verdict === 'best');
  assert.equal(winners.length, 1);
  assert.ok(res.recommendedBuild.length >= 5, 'Should return full loadout recommendation');
  assert.ok(res.dynamicLoadouts.plans.length >= 1);
});

test('detects strong synergy with owned augment and adds synergy explanation', () => {
  const res = evaluateAugmentOffers({
    heroId: '11',
    offers: [
      { id: '1048', confidence: 0.99 }, // 珠光护手 (pairs with 1047 关键暴击)
      { id: '1041', confidence: 0.99 }, // 歌利亚巨人
      { id: '1141', confidence: 0.99 }, // 全心为你
    ],
    ownedIds: ['1047'], // 关键暴击
    catalog,
    stats,
  });

  const jeweled = res.offers.find((o) => o.id === '1048');
  assert.ok(jeweled);
  assert.equal(jeweled.synergies.length, 1);
  assert.equal(jeweled.synergies[0].name, '关键暴击');
  assert.match(jeweled.reason, /关键暴击/);
  assert.equal(res.rerollAdvice.shouldReroll, false, 'Strong synergy roll should not suggest reroll');
});

test('falls back cleanly to global augment win rate when hero sample is missing/low', () => {
  const res = evaluateAugmentOffers({
    heroId: '11',
    offers: [{ id: '3149', confidence: 0.95 }], // 一起抱抱
    ownedIds: [],
    catalog,
    stats,
  });
  const card = res.offers[0];
  assert.equal(card.empty, false);
  if (!card.hasHeroWin) {
    assert.ok(Number.isFinite(card.globalWin));
    assert.match(card.reason, /样本偏少/);
  }
});

test('sortChampSelectPool places current selected hero first, then sorts bench by tier S->C and win_rate', () => {
  const heroMap = new Map([
    ['1', { id: '1', name: 'C级英雄', tier: 'C', win_rate: 0.44, winRank: 150 }],
    ['2', { id: '2', name: 'S级英雄', tier: 'S', win_rate: 0.56, winRank: 3 }],
    ['3', { id: '3', name: 'A级英雄', tier: 'A', win_rate: 0.53, winRank: 22 }],
    ['4', { id: '4', name: 'B级英雄', tier: 'B', win_rate: 0.49, winRank: 80 }],
    ['5', { id: '5', name: 'A级低一点', tier: 'A', win_rate: 0.51, winRank: 35 }],
  ]);

  // Current hero is C-tier ('1') -> must STILL be index 0!
  const sorted = sortChampSelectPool(['4', '2', '5', '3'], '1', heroMap);
  assert.deepEqual(
    sorted.heroes.map((h) => h.id),
    ['1', '2', '3', '5', '4'],
  );
  assert.equal(sorted.bestSwapId, '2', 'Should flag S-tier hero as best swap');

  // If player swaps to S-tier hero ('2'), it becomes #1 and no swap banner needed
  const afterSwap = sortChampSelectPool(['1', '4', '5', '3'], '2', heroMap);
  assert.deepEqual(
    afterSwap.heroes.map((h) => h.id),
    ['2', '3', '5', '4', '1'],
  );
  assert.equal(afterSwap.bestSwapId, '');
});

test('buildDynamicLoadouts tracks bought items and marks exact next recommended item in order', () => {
  const firstPass = buildDynamicLoadouts({
    heroId: '11',
    ownedIds: ['1047', '1048'],
    boughtItems: [],
    catalog,
    stats,
  });

  assert.ok(firstPass.primaryPlan);
  assert.equal(firstPass.primaryPlan.items.length, 6);
  assert.equal(firstPass.primaryPlan.items[0].isNext, true);
  assert.equal(firstPass.primaryPlan.items[0].bought, false);

  const item1 = firstPass.primaryPlan.items[0].id;
  const item2 = firstPass.primaryPlan.items[1].id;
  const secondPass = buildDynamicLoadouts({
    heroId: '11',
    ownedIds: ['1047', '1048'],
    boughtItems: [item1, item2],
    catalog,
    stats,
  });

  const slots = secondPass.primaryPlan.items;
  assert.equal(slots[0].bought, true);
  assert.equal(slots[1].bought, true);
  assert.equal(slots[2].bought, false);
  assert.equal(slots[2].isNext, true, 'Third slot should become next recommended item');
});

test('computeRerollAdvice triggers when all rolled augments have negative delta and no synergy', () => {
  const weakAdvice = computeRerollAdvice([
    { empty: false, hasHeroWin: true, delta: -2.4, effectiveWin: 0.48, synergies: [] },
    { empty: false, hasHeroWin: true, delta: -3.8, effectiveWin: 0.46, synergies: [] },
    { empty: false, hasHeroWin: true, delta: -1.9, effectiveWin: 0.49, synergies: [] },
  ]);
  assert.equal(weakAdvice.shouldReroll, true);
  assert.ok(weakAdvice.reason.includes('重随'));

  const goodAdvice = computeRerollAdvice([
    { empty: false, hasHeroWin: true, delta: 2.1, effectiveWin: 0.54, synergies: [] },
    { empty: false, hasHeroWin: true, delta: -1.5, effectiveWin: 0.49, synergies: [] },
  ]);
  assert.equal(goodAdvice.shouldReroll, false);
});

test('explicit upgrade augments force-promote their signature item to slot 1', () => {
  // 1336 = 升级：无尽之刃 -> 3031 无尽之刃 on Yasuo (157)
  const iePlan = buildDynamicLoadouts({
    heroId: '157',
    ownedIds: ['1336'],
    boughtItems: [],
    catalog,
    stats,
  });
  assert.ok(iePlan.primaryPlan);
  assert.equal(iePlan.primaryPlan.items[0].id, '3031', 'Infinity Edge should be forced to slot 1');
  assert.ok(iePlan.primaryPlan.items[0].synergyAugments.length >= 1);

  // 1318 = 升级：中娅 -> 3157 中娅沙漏 on Lux (99)
  const zhonyaPlan = buildDynamicLoadouts({
    heroId: '99',
    ownedIds: ['1318'],
    boughtItems: [],
    catalog,
    stats,
  });
  assert.ok(zhonyaPlan.primaryPlan);
  assert.equal(zhonyaPlan.primaryPlan.items[0].id, '3157', 'Zhonya should be forced to slot 1');
});

test('archetype inference dynamically adapts Master Yi (11) builds for Crit vs On-Hit augments', () => {
  const critBuild = buildDynamicLoadouts({
    heroId: '11',
    ownedIds: ['1047'], // 关键暴击 (crit)
    boughtItems: [],
    catalog,
    stats,
  });
  const onHitBuild = buildDynamicLoadouts({
    heroId: '11',
    ownedIds: ['1225'], // 双刀流 (on-hit)
    boughtItems: [],
    catalog,
    stats,
  });

  const critIds = critBuild.primaryPlan.items.map((i) => i.id);
  const onHitIds = onHitBuild.primaryPlan.items.map((i) => i.id);

  assert.ok(
    critBuild.primaryPlan.items.some((i) => i.synergyAugments.length > 0),
    'Crit augment should tag matching crit items with synergyAugments',
  );
  assert.ok(
    onHitBuild.primaryPlan.items.some((i) => i.synergyAugments.length > 0),
    'On-hit augment should tag matching on-hit items with synergyAugments',
  );
  assert.notDeepEqual(
    critIds.slice(0, 3),
    onHitIds.slice(0, 3),
    'Crit vs On-Hit augments should produce different primary build paths',
  );
});

test('inferAugmentArchetypes classifies diverse augments accurately', () => {
  const critCard = getAugmentCard('1047', catalog, stats);
  assert.ok(inferAugmentArchetypes(critCard).includes('crit'));

  const healCard = getAugmentCard('1141', catalog, stats); // 全心为你
  assert.ok(inferAugmentArchetypes(healCard).includes('heal_shield'));

  const tankCard = getAugmentCard('1041', catalog, stats); // 歌利亚巨人
  assert.ok(inferAugmentArchetypes(tankCard).includes('hp_tank'));
});
