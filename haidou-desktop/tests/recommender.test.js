'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { evaluateAugmentOffers } = require('../src/shared/recommender');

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
});

test('falls back cleanly to global augment win rate when hero sample is missing/low', () => {
  // Hero 11 (易) + 1141 (全心为你 - support augment) or any rare augment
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
