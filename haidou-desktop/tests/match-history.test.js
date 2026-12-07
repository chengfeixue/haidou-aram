'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  extractAugmentsFromStats,
  buildSummaryStats,
  clusterPremadeTeams,
  createDemoMatchData,
} = require('../src/main/match-history-service');

const catalog = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, '../web/data/catalog.json'), 'utf-8'),
);
const stats = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, '../web/data/stats.json'), 'utf-8'),
);

test('extractAugmentsFromStats maps playerAugment1..4 to Chinese catalog metadata', () => {
  const augs = extractAugmentsFromStats(
    {
      playerAugment1: 1047,
      playerAugment2: 1048,
      playerAugment3: 0,
      playerAugment4: 1225,
    },
    catalog,
    stats,
  );
  assert.equal(augs.length, 3);
  assert.equal(augs[0].name, '关键暴击');
  assert.equal(augs[1].name, '珠光护手');
  assert.equal(augs[2].name, '双刀流');
});

test('clusterPremadeTeams identifies multiple same-team premade squads and ignores solo/cross-team players', () => {
  const participants = [
    { puuid: 'b1', teamId: 100, displayName: '蓝1' },
    { puuid: 'b2', teamId: 100, displayName: '蓝2' },
    { puuid: 'b3', teamId: 100, displayName: '蓝3' },
    { puuid: 'b4', teamId: 100, displayName: '蓝单排' },
    { puuid: 'b5', teamId: 100, displayName: '蓝隐藏' },
    { puuid: 'r1', teamId: 200, displayName: '红1' },
    { puuid: 'r2', teamId: 200, displayName: '红2' },
    { puuid: 'r3', teamId: 200, displayName: '红单排' },
  ];

  // b1+b2+b3 share g1 & g2 on same team -> Blue 3-stack
  // r1+r2 share g1 & g3 on same team -> Red 2-stack
  // b4 only shares g1 (current match) -> solo
  // b5 has empty history -> hiddenCount = 1
  const history = new Map([
    ['b1', new Map([['g1', 100], ['g2', 200], ['g9', 100]])],
    ['b2', new Map([['g1', 100], ['g2', 200]])],
    ['b3', new Map([['g1', 100], ['g2', 200]])],
    ['b4', new Map([['g1', 100], ['g8', 100]])],
    ['b5', new Map()],
    ['r1', new Map([['g1', 200], ['g3', 100], ['g4', 200]])],
    ['r2', new Map([['g1', 200], ['g3', 100]])],
    ['r3', new Map([['g1', 200], ['g7', 200]])],
  ]);

  const res = clusterPremadeTeams(participants, history, 2);
  assert.equal(res.hiddenCount, 1);
  assert.equal(res.groups.length, 2);

  const blueGroup = res.groups.find((g) => g.teamId === 100);
  const redGroup = res.groups.find((g) => g.teamId === 200);
  assert.ok(blueGroup);
  assert.equal(blueGroup.size, 3);
  assert.equal(blueGroup.label, '蓝队 3排');
  assert.ok(redGroup);
  assert.equal(redGroup.size, 2);
  assert.equal(redGroup.label, '红队 2排');
  assert.equal(res.memberToGroup['b4'], undefined);
  assert.equal(res.memberToGroup['r3'], undefined);
});

test('createDemoMatchData and buildSummaryStats produce review board with red/black buddies and augments', () => {
  const demo = createDemoMatchData(catalog, stats);
  assert.equal(demo.isDemo, true);
  assert.ok(demo.matches.length >= 5);
  assert.ok(demo.summary.topHeroes.length >= 2);
  assert.ok(demo.summary.topAugments.length >= 3);
  assert.ok(demo.summary.buddies.length >= 2);

  const redBuddy = demo.summary.buddies.find((b) => b.badgeType === 'red');
  const blackBuddy = demo.summary.buddies.find((b) => b.badgeType === 'black');
  assert.ok(redBuddy, 'Demo should contain a high-winrate buddy');
  assert.ok(blackBuddy, 'Demo should contain a low-winrate buddy');

  // Also test buildSummaryStats directly on a subset
  const subSummary = buildSummaryStats(demo.matches.slice(0, 2), demo.summoner.puuid);
  assert.equal(subSummary.totalGames, 2);
  assert.equal(subSummary.wins, 2);
  assert.equal(subSummary.winRate, 1);
});
