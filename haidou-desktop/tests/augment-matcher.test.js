'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  buildAugmentIndex,
  matchOcrText,
  matchSlots,
  matchThreeSlots,
} = require('../src/shared/augment-matcher');

const catalog = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, '../web/data/catalog.json'), 'utf-8'),
);
const index = buildAugmentIndex(catalog);

test('builds complete augment index from catalog.json', () => {
  assert.ok(index.length >= 250, `Expected >= 250 augments, got ${index.length}`);
});

test('matches 100% of exact catalog augment names', () => {
  let failures = [];
  for (const aug of index) {
    const res = matchOcrText(aug.name, index);
    if (!res || res.name !== aug.name) {
      failures.push(`${aug.name} -> ${res?.name ?? 'null'}`);
    }
  }
  assert.deepEqual(failures, []);
});

test('recovers from realistic Chinese OCR typos and multi-line card noise', () => {
  const cases = [
    ['珠光护乎', '珠光护手'],
    ['歌利业巨人', '歌利亚巨人'],
    ['关建暴击', '关键暴击'],
    ['黄金\n全心为你\n对友军的治疗和护盾', '全心为你'],
    ['棱彩阶\n无限循环往复', '无限循环往复'],
    ['史上最大雪', '史上最大雪球'],
    ['重星级打击手', '重量级打击手'],
  ];

  for (const [ocrText, expectedName] of cases) {
    const res = matchOcrText(ocrText, index);
    assert.ok(res, `Expected match for "${ocrText}"`);
    assert.equal(res.name, expectedName, `OCR "${ocrText}" matched "${res.name}" instead of "${expectedName}"`);
  }
});

test('rejects non-augment HUD text and random game chat (zero false positives)', () => {
  const noise = [
    '大杀特杀！',
    '敌方防御塔已被摧毁',
    '12 / 4 / 19',
    '按 B 键回城',
    '准备就绪 00:15',
    '双杀！',
    '亚索 击杀了 提莫',
  ];
  for (const text of noise) {
    const res = matchOcrText(text, index);
    assert.equal(res, null, `Noise "${text}" falsely matched "${res?.name}" (${res?.confidence})`);
  }
});

test('matchThreeSlots resolves 3 distinct augments cleanly', () => {
  const res = matchThreeSlots(['棱彩\n珠光护乎', '黄金\n关建暴击', '歌利亚巨人'], index);
  assert.equal(res.filter(Boolean).length, 3);
  assert.deepEqual(
    res.map((r) => r.name),
    ['珠光护手', '关键暴击', '歌利亚巨人'],
  );
});

test('matchSlots resolves 4 distinct portal/region augments cleanly', () => {
  const res = matchSlots(
    ['没 法 力 ， 没 同 以', '* 果 化', '冰 寒', '物 转 魔 法'],
    index,
  );
  assert.equal(res.length, 4);
  assert.equal(res.filter(Boolean).length, 4);
  assert.deepEqual(
    res.map((r) => r.name),
    ['没法力，没问题', '水果化', '冰寒', '物理转魔法'],
  );
});
