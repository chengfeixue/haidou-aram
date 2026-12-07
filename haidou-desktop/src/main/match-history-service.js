'use strict';

const { getAugmentCard } = require('../shared/recommender');

const QUEUE_LABELS = {
  2400: '海克斯大乱斗',
  450: '极地大乱斗',
  1700: '斗魂竞技场',
  420: '单双排位',
  440: '灵活排位',
  430: '匹配模式',
  400: '征召匹配',
  900: '无限火力',
  1900: '无限乱斗',
};

function formatSummonerName(obj = {}) {
  const gn = String(obj.gameName || '').trim();
  const tl = String(obj.tagLine || '').trim();
  if (gn && tl) return `${gn}#${tl}`;
  if (gn) return gn;
  return String(obj.displayName || obj.summonerName || obj.internalName || '未知玩家').trim();
}

function extractAugmentsFromStats(pStats = {}, catalog, stats) {
  const rawIds = [];
  for (let i = 1; i <= 6; i++) {
    const val = pStats[`playerAugment${i}`];
    if (val && Number(val) > 0) rawIds.push(String(val));
  }
  if (Array.isArray(pStats.augments)) {
    for (const val of pStats.augments) {
      const id = typeof val === 'object' ? val?.id : val;
      if (id && Number(id) > 0) rawIds.push(String(id));
    }
  }
  const uniqueIds = [...new Set(rawIds)];
  return uniqueIds.map((id) => {
    const card = getAugmentCard(id, catalog, stats);
    return {
      id,
      name: card?.name || `海克斯 #${id}`,
      rarity: card?.rarity || '',
      icon: card?.icon || '',
    };
  });
}

function extractItemsFromStats(pStats = {}, stats) {
  const meta = stats?.item_metadata || {};
  const list = [];
  for (let i = 0; i <= 5; i++) {
    const val = pStats[`item${i}`];
    if (val && Number(val) > 0) {
      const id = String(val);
      list.push({
        id,
        name: meta[id]?.name || `装备 #${id}`,
        icon: meta[id]?.icon || '',
      });
    }
  }
  return list;
}

function detectModeInfo(game = {}, participants = []) {
  const mode = String(game.gameMode || '').toUpperCase();
  const queueId = Number(game.queueId || 0);
  const hasAnyAugment = participants.some((p) => p.augments && p.augments.length > 0);
  const isKiwi =
    mode.includes('KIWI') ||
    queueId === 2400 ||
    (mode === 'ARAM' && hasAnyAugment);
  const isAram = isKiwi || mode === 'ARAM' || queueId === 450;

  let modeLabel = QUEUE_LABELS[queueId] || '';
  if (isKiwi) modeLabel = '海克斯大乱斗';
  else if (!modeLabel) {
    if (mode === 'ARAM') modeLabel = '极地大乱斗';
    else if (mode === 'CHERRY') modeLabel = '斗魂竞技场';
    else if (mode === 'CLASSIC') modeLabel = '召唤师峡谷';
    else modeLabel = mode || '对局';
  }

  return {
    gameMode: mode,
    queueId,
    modeLabel,
    isHaidou: isKiwi || (mode === 'CHERRY' && hasAnyAugment),
    isAram,
  };
}

function normalizeGameDetail(rawGame, targetPuuid, catalog, stats) {
  const heroes = stats?.heroes || {};
  const identities = new Map();
  for (const ident of rawGame.participantIdentities || []) {
    if (ident?.participantId != null) {
      identities.set(ident.participantId, ident.player || {});
    }
  }

  const participants = (rawGame.participants || []).map((p) => {
    const player = identities.get(p.participantId) || {};
    const heroId = String(p.championId || '');
    const hero = heroes[heroId];
    const st = p.stats || {};
    const puuid = String(player.puuid || p.puuid || '');
    const kills = Number(st.kills || 0);
    const deaths = Number(st.deaths || 0);
    const assists = Number(st.assists || 0);

    return {
      participantId: p.participantId,
      puuid,
      summonerId: player.summonerId ? String(player.summonerId) : '',
      displayName: formatSummonerName(player),
      teamId: Number(p.teamId || 100),
      heroId,
      heroName: hero?.name || `英雄 #${heroId}`,
      heroIcon: hero?.icon || '',
      win: Boolean(st.win),
      kills,
      deaths,
      assists,
      kda: Number(((kills + assists) / Math.max(1, deaths)).toFixed(2)),
      damage: Number(st.totalDamageDealtToChampions || 0),
      gold: Number(st.goldEarned || 0),
      cs: Number((st.totalMinionsKilled || 0) + (st.neutralMinionsKilled || 0)),
      augments: extractAugmentsFromStats(st, catalog, stats),
      items: extractItemsFromStats(st, stats),
      isTarget: Boolean(targetPuuid && puuid === targetPuuid),
    };
  });

  const me =
    participants.find((p) => p.isTarget) ||
    participants[0] ||
    null;

  const modeInfo = detectModeInfo(rawGame, participants);

  return {
    gameId: String(rawGame.gameId || ''),
    gameCreation: Number(rawGame.gameCreation || Date.now()),
    gameDuration: Number(rawGame.gameDuration || 0),
    ...modeInfo,
    me,
    participants,
    hasFullRoster: participants.length >= 2,
  };
}

/**
 * Compute "海斗复盘看板" stats from recent matches:
 *   - Overall win rate, KDA, total games
 *   - Best/most-played heroes (本命英雄)
 *   - Best/most-picked augments (本命海克斯)
 *   - Frequent premade buddies with red/black tags (搭子红黑榜)
 */
function buildSummaryStats(matches = [], targetPuuid = '') {
  const totalGames = matches.length;
  let wins = 0;
  let totalKills = 0;
  let totalDeaths = 0;
  let totalAssists = 0;

  const heroMap = new Map();
  const augMap = new Map();
  const buddyMap = new Map();

  for (const m of matches) {
    const me = m.me;
    if (!me) continue;
    if (me.win) wins += 1;
    totalKills += me.kills;
    totalDeaths += me.deaths;
    totalAssists += me.assists;

    // Hero aggregation
    if (me.heroId) {
      const h = heroMap.get(me.heroId) || {
        heroId: me.heroId,
        name: me.heroName,
        icon: me.heroIcon,
        games: 0,
        wins: 0,
        kills: 0,
        deaths: 0,
        assists: 0,
      };
      h.games += 1;
      if (me.win) h.wins += 1;
      h.kills += me.kills;
      h.deaths += me.deaths;
      h.assists += me.assists;
      heroMap.set(me.heroId, h);
    }

    // Augment aggregation
    for (const aug of me.augments || []) {
      const a = augMap.get(aug.id) || {
        id: aug.id,
        name: aug.name,
        rarity: aug.rarity,
        icon: aug.icon,
        games: 0,
        wins: 0,
      };
      a.games += 1;
      if (me.win) a.wins += 1;
      augMap.set(aug.id, a);
    }

    // Same-team teammates for buddy analysis
    if (m.hasFullRoster && Array.isArray(m.participants)) {
      for (const p of m.participants) {
        if (!p.puuid || p.puuid === (targetPuuid || me.puuid)) continue;
        if (p.teamId !== me.teamId) continue;
        const b = buddyMap.get(p.puuid) || {
          puuid: p.puuid,
          displayName: p.displayName,
          games: 0,
          wins: 0,
          gameIds: [],
        };
        b.games += 1;
        if (me.win) b.wins += 1;
        b.gameIds.push(m.gameId);
        // Keep latest display name
        if (p.displayName && p.displayName !== '未知玩家') b.displayName = p.displayName;
        buddyMap.set(p.puuid, b);
      }
    }
  }

  const topHeroes = [...heroMap.values()]
    .map((h) => ({
      ...h,
      winRate: h.games ? h.wins / h.games : 0,
      kda: Number(((h.kills + h.assists) / Math.max(1, h.deaths)).toFixed(2)),
    }))
    .sort((a, b) => b.games - a.games || b.winRate - a.winRate)
    .slice(0, 4);

  const topAugments = [...augMap.values()]
    .map((a) => ({
      ...a,
      winRate: a.games ? a.wins / a.games : 0,
    }))
    .sort((a, b) => b.games - a.games || b.winRate - a.winRate)
    .slice(0, 6);

  const buddies = [...buddyMap.values()]
    .filter((b) => b.games >= 2)
    .map((b) => {
      const winRate = b.wins / b.games;
      let tag = '常驻搭子';
      let badgeType = 'neutral';
      if (winRate >= 0.65) {
        tag = '上分大腿';
        badgeType = 'red';
      } else if (winRate <= 0.35) {
        tag = '嫌疑坑友';
        badgeType = 'black';
      }
      return {
        ...b,
        winRate,
        tag,
        badgeType,
      };
    })
    .sort((a, b) => b.games - a.games || b.winRate - a.winRate);

  return {
    totalGames,
    wins,
    losses: Math.max(0, totalGames - wins),
    winRate: totalGames ? wins / totalGames : 0,
    avgKda: totalGames
      ? Number(((totalKills + totalAssists) / Math.max(1, totalDeaths)).toFixed(2))
      : 0,
    avgKills: totalGames ? Number((totalKills / totalGames).toFixed(1)) : 0,
    avgDeaths: totalGames ? Number((totalDeaths / totalGames).toFixed(1)) : 0,
    avgAssists: totalGames ? Number((totalAssists / totalGames).toFixed(1)) : 0,
    topHeroes,
    topAugments,
    buddies,
  };
}

/**
 * Pure clustering algorithm: given current match participants and each player's recent (gameId -> teamId) map,
 * cluster same-team players who co-appeared on the same team in >= minCoGames matches.
 */
function clusterPremadeTeams(participants = [], historyByPuuid = new Map(), minCoGames = 2) {
  const validPlayers = participants.filter((p) => p && p.puuid);
  const parent = new Map();
  const find = (x) => {
    if (!parent.has(x)) parent.set(x, x);
    let r = x;
    while (parent.get(r) !== r) r = parent.get(r);
    let cur = x;
    while (cur !== r) {
      const nxt = parent.get(cur);
      parent.set(cur, r);
      cur = nxt;
    }
    return r;
  };
  const union = (a, b) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(ra, rb);
  };

  const pairCoGames = new Map();
  let hiddenCount = 0;

  for (const p of validPlayers) {
    const hist = historyByPuuid.get(p.puuid);
    if (!hist || hist.size === 0) hiddenCount += 1;
  }

  for (let i = 0; i < validPlayers.length; i++) {
    for (let j = i + 1; j < validPlayers.length; j++) {
      const a = validPlayers[i];
      const b = validPlayers[j];
      if (a.teamId !== b.teamId) continue;

      const histA = historyByPuuid.get(a.puuid);
      const histB = historyByPuuid.get(b.puuid);
      if (!histA || !histB) continue;

      let shared = 0;
      for (const [gid, tidA] of histA.entries()) {
        const tidB = histB.get(gid);
        if (tidB != null && tidB === tidA) shared += 1;
      }
      if (shared >= minCoGames) {
        union(a.puuid, b.puuid);
        pairCoGames.set(`${a.puuid}|${b.puuid}`, shared);
      }
    }
  }

  const buckets = new Map();
  for (const p of validPlayers) {
    const root = find(p.puuid);
    if (!buckets.has(root)) buckets.set(root, []);
    buckets.get(root).push(p);
  }

  const groups = [];
  const memberToGroup = {};
  const teamSeq = { 100: 0, 200: 0 };
  let colorCursor = 0;

  for (const members of buckets.values()) {
    if (members.length < 2) continue;
    const teamId = members[0].teamId;
    teamSeq[teamId] = (teamSeq[teamId] || 0) + 1;
    const teamPrefix = teamId === 100 ? '蓝队' : '红队';
    const groupId = `${teamId === 100 ? 'B' : 'R'}${teamSeq[teamId]}`;
    const sizeLabel = `${members.length}排`;

    let maxShared = minCoGames;
    for (let i = 0; i < members.length; i++) {
      for (let j = i + 1; j < members.length; j++) {
        const k1 = `${members[i].puuid}|${members[j].puuid}`;
        const k2 = `${members[j].puuid}|${members[i].puuid}`;
        const s = pairCoGames.get(k1) || pairCoGames.get(k2) || 0;
        if (s > maxShared) maxShared = s;
      }
    }

    const groupObj = {
      groupId,
      teamId,
      teamPrefix,
      size: members.length,
      label: `${teamPrefix} ${sizeLabel}`,
      shortLabel: sizeLabel,
      colorIndex: colorCursor % 6,
      coGames: maxShared,
      memberPuuids: members.map((m) => m.puuid),
      memberNames: members.map((m) => m.displayName),
    };
    colorCursor += 1;
    groups.push(groupObj);
    for (const m of members) {
      memberToGroup[m.puuid] = groupObj;
    }
  }

  return {
    groups,
    memberToGroup,
    hiddenCount,
    analyzedAt: Date.now(),
  };
}

async function runPool(items, concurrency, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  async function next() {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx], idx);
    }
  }
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, () => next());
  await Promise.all(runners);
  return results;
}

/**
 * Rich realistic demo dataset so users can inspect Match History, Augments & Premade Detection without launching LOL.
 */
function createDemoMatchData(catalog, stats) {
  const heroes = stats?.heroes || {};
  const meta = stats?.item_metadata || {};

  const mkItems = (ids) =>
    ids
      .filter((id) => meta[id])
      .map((id) => ({ id, name: meta[id].name, icon: meta[id].icon || '' }));

  const mkAugs = (ids) =>
    ids.map((id) => {
      const c = getAugmentCard(id, catalog, stats);
      return { id, name: c?.name || id, rarity: c?.rarity || '', icon: c?.icon || '' };
    });

  const mkPlayer = ({ puuid, name, teamId, heroId, win, k, d, a, dmg, gold, augs, items, isTarget = false }) => {
    const h = heroes[heroId] || { name: heroId, icon: '' };
    return {
      participantId: puuid,
      puuid,
      displayName: name,
      teamId,
      heroId,
      heroName: h.name,
      heroIcon: h.icon,
      win,
      kills: k,
      deaths: d,
      assists: a,
      kda: Number(((k + a) / Math.max(1, d)).toFixed(2)),
      damage: dmg,
      gold,
      cs: 48,
      augments: mkAugs(augs),
      items: mkItems(items),
      isTarget,
    };
  };

  const now = Date.now();
  const mePuuid = 'demo-me';
  const buddy1 = 'demo-buddy-1'; // 大腿搭子
  const buddy2 = 'demo-buddy-2'; // 另一位开黑搭子
  const buddy3 = 'demo-buddy-3'; // 坑友搭子

  const demoMatches = [
    {
      gameId: 'demo-9001',
      gameCreation: now - 25 * 60 * 1000,
      gameDuration: 1042,
      gameMode: 'KIWI',
      queueId: 2400,
      modeLabel: '海克斯大乱斗',
      isHaidou: true,
      isAram: true,
      hasFullRoster: true,
      participants: [
        mkPlayer({ puuid: mePuuid, name: '霜雪剑心#CN1', teamId: 100, heroId: '11', win: true, k: 22, d: 6, a: 14, dmg: 51200, gold: 18400, augs: ['1047', '1048', '1225', '1077'], items: ['6676', '3006', '3031', '3036', '6333', '3153'], isTarget: true }),
        mkPlayer({ puuid: buddy1, name: '桥头老法师#6688', teamId: 100, heroId: '4', win: true, k: 11, d: 5, a: 28, dmg: 38900, gold: 16200, augs: ['1030', '1098', '1390', '1048'], items: ['3020', '3157', '3089', '3135', '3100', '4645'] }),
        mkPlayer({ puuid: buddy2, name: '别抢我炮车#9527', teamId: 100, heroId: '81', win: true, k: 15, d: 7, a: 21, dmg: 44100, gold: 17100, augs: ['1029', '1058', '1068', '1047'], items: ['3042', '3078', '3158', '3036', '3161', '6694'] }),
        mkPlayer({ puuid: 'demo-rand-1', name: '深渊路人甲#1024', teamId: 100, heroId: '54', win: true, k: 6, d: 9, a: 26, dmg: 22400, gold: 14100, augs: ['1041', '1353', '1181', '1013'], items: ['3084', '3047', '3068', '3075', '3065', '3143'] }),
        mkPlayer({ puuid: 'demo-rand-2', name: '随缘奶妈#3311', teamId: 100, heroId: '16', win: true, k: 2, d: 5, a: 41, dmg: 12100, gold: 13800, augs: ['1141', '1095', '1118', '1037'], items: ['3158', '6617', '3107', '3504', '3083', '3222'] }),
        mkPlayer({ puuid: 'demo-red-1', name: '红方车头大哥#7777', teamId: 200, heroId: '157', win: false, k: 14, d: 11, a: 9, dmg: 39800, gold: 15900, augs: ['1047', '1328', '1080', '1019'], items: ['3006', '3153', '3031', '6673', '6333', '3036'] }),
        mkPlayer({ puuid: 'demo-red-2', name: '红方挂件小弟#7778', teamId: 200, heroId: '89', win: false, k: 4, d: 12, a: 24, dmg: 18500, gold: 13100, augs: ['1018', '1149', '1375', '1041'], items: ['3111', '3084', '3190', '3075', '3110', '3068'] }),
        mkPlayer({ puuid: 'demo-red-3', name: '红方狙击手#7779', teamId: 200, heroId: '202', win: false, k: 13, d: 9, a: 15, dmg: 42300, gold: 16400, augs: ['1047', '1081', '1026', '3018'], items: ['3009', '6676', '3031', '3094', '3036', '3072'] }),
        mkPlayer({ puuid: 'demo-red-4', name: '单排孤狼#4040', teamId: 200, heroId: '99', win: false, k: 8, d: 10, a: 19, dmg: 35600, gold: 14800, augs: ['1030', '1068', '1390', '1045'], items: ['3020', '4645', '3089', '3135', '3157', '3118'] }),
        mkPlayer({ puuid: 'demo-red-5', name: '绝活铁男#5050', teamId: 200, heroId: '82', win: false, k: 7, d: 14, a: 12, dmg: 29100, gold: 13900, augs: ['1041', '2102', '1353', '1013'], items: ['3047', '3116', '4633', '3065', '3075', '3157'] }),
      ],
    },
    {
      gameId: 'demo-9002',
      gameCreation: now - 72 * 60 * 1000,
      gameDuration: 960,
      gameMode: 'KIWI',
      queueId: 2400,
      modeLabel: '海克斯大乱斗',
      isHaidou: true,
      isAram: true,
      hasFullRoster: true,
      participants: [
        mkPlayer({ puuid: mePuuid, name: '霜雪剑心#CN1', teamId: 100, heroId: '81', win: true, k: 18, d: 4, a: 22, dmg: 47800, gold: 17500, augs: ['1029', '1058', '1036', '1047'], items: ['3042', '3078', '3158', '3036', '3161', '3072'], isTarget: true }),
        mkPlayer({ puuid: buddy1, name: '桥头老法师#6688', teamId: 100, heroId: '99', win: true, k: 12, d: 4, a: 27, dmg: 41200, gold: 15800, augs: ['1030', '1390', '1048', '1098'], items: ['3020', '3089', '4645', '3135', '3157', '3118'] }),
        mkPlayer({ puuid: buddy2, name: '别抢我炮车#9527', teamId: 100, heroId: '114', win: true, k: 14, d: 8, a: 16, dmg: 36400, gold: 16100, augs: ['1019', '1027', '1063', '1225'], items: ['3074', '3047', '3078', '6333', '3053', '3071'] }),
        mkPlayer({ puuid: 'demo-rand-3', name: '快乐风男#1111', teamId: 100, heroId: '157', win: true, k: 9, d: 11, a: 14, dmg: 28100, gold: 14500, augs: ['1047', '1077', '1328'], items: ['3006', '3153', '3031', '6673', '6333'] }),
        mkPlayer({ puuid: 'demo-rand-4', name: '大乱斗老兵#2222', teamId: 100, heroId: '111', win: true, k: 3, d: 8, a: 33, dmg: 17900, gold: 13200, augs: ['1018', '1149', '1041'], items: ['3111', '3084', '3068', '3075', '3190'] }),
        mkPlayer({ puuid: 'demo-op-1', name: '深夜战神#8801', teamId: 200, heroId: '11', win: false, k: 12, d: 12, a: 8, dmg: 31200, gold: 14800, augs: ['1225', '1079', '1081'], items: ['3006', '3153', '3124', '6333'] }),
        mkPlayer({ puuid: 'demo-op-2', name: '熬夜冠军#8802', teamId: 200, heroId: '4', win: false, k: 7, d: 11, a: 18, dmg: 26500, gold: 13900, augs: ['1068', '1098', '1030'], items: ['3020', '3100', '3089', '3157'] }),
        mkPlayer({ puuid: 'demo-op-3', name: '摸鱼达人#8803', teamId: 200, heroId: '54', win: false, k: 5, d: 10, a: 20, dmg: 21100, gold: 13100, augs: ['1041', '1353', '2102'], items: ['3047', '3084', '3068', '3075'] }),
        mkPlayer({ puuid: 'demo-op-4', name: '下把一定赢#8804', teamId: 200, heroId: '202', win: false, k: 10, d: 9, a: 14, dmg: 33200, gold: 14400, augs: ['1047', '3018', '1081'], items: ['3009', '6676', '3031', '3094'] }),
        mkPlayer({ puuid: 'demo-op-5', name: '峡谷游侠#8805', teamId: 200, heroId: '16', win: false, k: 1, d: 14, a: 25, dmg: 9800, gold: 12000, augs: ['1141', '1037', '1095'], items: ['3158', '6617', '3107', '3504'] }),
      ],
    },
    {
      gameId: 'demo-9003',
      gameCreation: now - 165 * 60 * 1000,
      gameDuration: 1185,
      gameMode: 'KIWI',
      queueId: 2400,
      modeLabel: '海克斯大乱斗',
      isHaidou: true,
      isAram: true,
      hasFullRoster: true,
      participants: [
        mkPlayer({ puuid: mePuuid, name: '霜雪剑心#CN1', teamId: 200, heroId: '11', win: false, k: 13, d: 11, a: 11, dmg: 37400, gold: 16200, augs: ['1047', '1048', '1080', '1328'], items: ['6676', '3006', '3031', '3036', '6333'], isTarget: true }),
        mkPlayer({ puuid: buddy3, name: '泉水指挥官#0004', teamId: 200, heroId: '157', win: false, k: 3, d: 17, a: 9, dmg: 18400, gold: 12900, augs: ['1019', '1063', '1088'], items: ['3006', '3153', '6673', '3031'] }),
        mkPlayer({ puuid: 'demo-rand-5', name: '路人射手#1234', teamId: 200, heroId: '202', win: false, k: 11, d: 9, a: 13, dmg: 34200, gold: 15100, augs: ['1047', '1081', '1026'], items: ['3009', '6676', '3031', '3094'] }),
        mkPlayer({ puuid: 'demo-rand-6', name: '石头人爱好者#5678', teamId: 200, heroId: '54', win: false, k: 6, d: 10, a: 18, dmg: 22100, gold: 13900, augs: ['1041', '1181', '1353'], items: ['3047', '3084', '3068', '3075'] }),
        mkPlayer({ puuid: 'demo-rand-7', name: '拉克丝专精#9012', teamId: 200, heroId: '99', win: false, k: 9, d: 8, a: 21, dmg: 39100, gold: 15400, augs: ['1030', '1048', '1390'], items: ['3020', '3089', '4645', '3135'] }),
        mkPlayer({ puuid: 'demo-b-1', name: '对面双排A#3001', teamId: 100, heroId: '81', win: true, k: 16, d: 7, a: 22, dmg: 45100, gold: 17400, augs: ['1029', '1058', '1068'], items: ['3042', '3078', '3158', '3036'] }),
        mkPlayer({ puuid: 'demo-b-2', name: '对面双排B#3002', teamId: 100, heroId: '16', win: true, k: 2, d: 6, a: 39, dmg: 11200, gold: 14100, augs: ['1141', '1095', '1118'], items: ['3158', '6617', '3107', '3504'] }),
        mkPlayer({ puuid: 'demo-b-3', name: '铁血前排#3003', teamId: 100, heroId: '89', win: true, k: 5, d: 9, a: 31, dmg: 19200, gold: 14400, augs: ['1018', '1149', '1041'], items: ['3111', '3084', '3190', '3075'] }),
        mkPlayer({ puuid: 'demo-b-4', name: '无情卡牌#3004', teamId: 100, heroId: '4', win: true, k: 13, d: 8, a: 24, dmg: 38200, gold: 16500, augs: ['1030', '1098', '1390'], items: ['3020', '3100', '3089', '3157'] }),
        mkPlayer({ puuid: 'demo-b-5', name: '顺风剑姬#3005', teamId: 100, heroId: '114', win: true, k: 19, d: 12, a: 10, dmg: 41900, gold: 17800, augs: ['1019', '1027', '1225'], items: ['3074', '3047', '3078', '6333'] }),
      ],
    },
    {
      gameId: 'demo-9004',
      gameCreation: now - 260 * 60 * 1000,
      gameDuration: 895,
      gameMode: 'KIWI',
      queueId: 2400,
      modeLabel: '海克斯大乱斗',
      isHaidou: true,
      isAram: true,
      hasFullRoster: true,
      participants: [
        mkPlayer({ puuid: mePuuid, name: '霜雪剑心#CN1', teamId: 100, heroId: '4', win: false, k: 8, d: 10, a: 17, dmg: 31200, gold: 14100, augs: ['1030', '1068', '1098'], items: ['3020', '3100', '3089', '3157'], isTarget: true }),
        mkPlayer({ puuid: buddy3, name: '泉水指挥官#0004', teamId: 100, heroId: '11', win: false, k: 4, d: 15, a: 7, dmg: 19100, gold: 12600, augs: ['1225', '1079', '1080'], items: ['3006', '3153', '3124'] }),
        mkPlayer({ puuid: 'demo-rand-8', name: '快乐大乱斗#6111', teamId: 100, heroId: '81', win: false, k: 9, d: 8, a: 14, dmg: 30900, gold: 14200, augs: ['1029', '1058'], items: ['3042', '3078', '3158'] }),
        mkPlayer({ puuid: 'demo-rand-9', name: '坦克专家#6112', teamId: 100, heroId: '54', win: false, k: 4, d: 9, a: 16, dmg: 17400, gold: 12800, augs: ['1041', '1353'], items: ['3047', '3084', '3068'] }),
        mkPlayer({ puuid: 'demo-rand-10', name: '光辉少女#6113', teamId: 100, heroId: '99', win: false, k: 7, d: 8, a: 15, dmg: 29800, gold: 13600, augs: ['1030', '1390'], items: ['3020', '4645', '3089'] }),
        mkPlayer({ puuid: 'demo-c-1', name: '对手A#7101', teamId: 200, heroId: '157', win: true, k: 16, d: 7, a: 14, dmg: 38800, gold: 16200, augs: ['1047', '1077', '1328'], items: ['3006', '3153', '3031', '6673'] }),
        mkPlayer({ puuid: 'demo-c-2', name: '对手B#7102', teamId: 200, heroId: '89', win: true, k: 4, d: 6, a: 32, dmg: 15400, gold: 13400, augs: ['1018', '1149', '1375'], items: ['3111', '3084', '3190'] }),
        mkPlayer({ puuid: 'demo-c-3', name: '对手C#7103', teamId: 200, heroId: '202', win: true, k: 14, d: 5, a: 18, dmg: 39100, gold: 16100, augs: ['1047', '1081', '3018'], items: ['3009', '6676', '3031', '3094'] }),
        mkPlayer({ puuid: 'demo-c-4', name: '对手D#7104', teamId: 200, heroId: '16', win: true, k: 2, d: 5, a: 34, dmg: 9900, gold: 12900, augs: ['1141', '1095', '1037'], items: ['3158', '6617', '3107'] }),
        mkPlayer({ puuid: 'demo-c-5', name: '对手E#7105', teamId: 200, heroId: '82', win: true, k: 14, d: 9, a: 13, dmg: 34200, gold: 15500, augs: ['1041', '2102', '1353'], items: ['3047', '3116', '4633'] }),
      ],
    },
    {
      gameId: 'demo-9005',
      gameCreation: now - 390 * 60 * 1000,
      gameDuration: 920,
      gameMode: 'KIWI',
      queueId: 2400,
      modeLabel: '海克斯大乱斗',
      isHaidou: true,
      isAram: true,
      hasFullRoster: true,
      participants: [
        mkPlayer({ puuid: mePuuid, name: '霜雪剑心#CN1', teamId: 100, heroId: '11', win: true, k: 19, d: 5, a: 15, dmg: 44800, gold: 17100, augs: ['1047', '1048', '1077', '1225'], items: ['6676', '3006', '3031', '3036', '6333'], isTarget: true }),
        mkPlayer({ puuid: buddy1, name: '桥头老法师#6688', teamId: 100, heroId: '4', win: true, k: 10, d: 4, a: 25, dmg: 35600, gold: 15400, augs: ['1030', '1098', '1390'], items: ['3020', '3100', '3089', '3157'] }),
        mkPlayer({ puuid: 'demo-rand-11', name: '单排路人#1901', teamId: 100, heroId: '54', win: true, k: 5, d: 7, a: 24, dmg: 19800, gold: 13500, augs: ['1041', '1353', '1181'], items: ['3047', '3084', '3068'] }),
        mkPlayer({ puuid: 'demo-rand-12', name: '单排路人#1902', teamId: 100, heroId: '16', win: true, k: 1, d: 4, a: 36, dmg: 9100, gold: 12900, augs: ['1141', '1095', '1037'], items: ['3158', '6617', '3107'] }),
        mkPlayer({ puuid: 'demo-rand-13', name: '单排路人#1903', teamId: 100, heroId: '202', win: true, k: 11, d: 6, a: 18, dmg: 36200, gold: 15200, augs: ['1047', '1081', '1026'], items: ['3009', '6676', '3031', '3094'] }),
        mkPlayer({ puuid: 'demo-d-1', name: '红方单排1#2001', teamId: 200, heroId: '157', win: false, k: 9, d: 10, a: 8, dmg: 26800, gold: 13900, augs: ['1047', '1328'], items: ['3006', '3153', '3031'] }),
        mkPlayer({ puuid: 'demo-d-2', name: '红方单排2#2002', teamId: 200, heroId: '81', win: false, k: 8, d: 9, a: 12, dmg: 29400, gold: 14100, augs: ['1029', '1058'], items: ['3042', '3078', '3158'] }),
        mkPlayer({ puuid: 'demo-d-3', name: '红方单排3#2003', teamId: 200, heroId: '89', win: false, k: 3, d: 10, a: 19, dmg: 14200, gold: 12100, augs: ['1018', '1149'], items: ['3111', '3084', '3190'] }),
        mkPlayer({ puuid: 'demo-d-4', name: '红方单排4#2004', teamId: 200, heroId: '99', win: false, k: 4, d: 9, a: 15, dmg: 24100, gold: 12800, augs: ['1030', '1390'], items: ['3020', '4645', '3089'] }),
        mkPlayer({ puuid: 'demo-d-5', name: '红方单排5#2005', teamId: 200, heroId: '82', win: false, k: 2, d: 8, a: 11, dmg: 18500, gold: 11900, augs: ['1041', '2102'], items: ['3047', '3116', '4633'] }),
      ],
    },
  ];

  for (const m of demoMatches) {
    m.me = m.participants.find((p) => p.isTarget) || m.participants[0];
  }

  const demoPremades = {
    'demo-9001': {
      groups: [
        {
          groupId: 'B1',
          teamId: 100,
          teamPrefix: '蓝队',
          size: 3,
          label: '蓝队 3排',
          shortLabel: '3排',
          colorIndex: 0,
          coGames: 4,
          memberPuuids: [mePuuid, buddy1, buddy2],
          memberNames: ['霜雪剑心#CN1', '桥头老法师#6688', '别抢我炮车#9527'],
        },
        {
          groupId: 'R1',
          teamId: 200,
          teamPrefix: '红队',
          size: 3,
          label: '红队 3排',
          shortLabel: '3排',
          colorIndex: 1,
          coGames: 5,
          memberPuuids: ['demo-red-1', 'demo-red-2', 'demo-red-3'],
          memberNames: ['红方车头大哥#7777', '红方挂件小弟#7778', '红方狙击手#7779'],
        },
      ],
      memberToGroup: {},
      hiddenCount: 0,
      analyzedAt: now,
    },
    'demo-9002': {
      groups: [
        {
          groupId: 'B1',
          teamId: 100,
          teamPrefix: '蓝队',
          size: 3,
          label: '蓝队 3排',
          shortLabel: '3排',
          colorIndex: 0,
          coGames: 4,
          memberPuuids: [mePuuid, buddy1, buddy2],
          memberNames: ['霜雪剑心#CN1', '桥头老法师#6688', '别抢我炮车#9527'],
        },
        {
          groupId: 'R1',
          teamId: 200,
          teamPrefix: '红队',
          size: 2,
          label: '红队 2排',
          shortLabel: '2排',
          colorIndex: 1,
          coGames: 3,
          memberPuuids: ['demo-op-1', 'demo-op-2'],
          memberNames: ['深夜战神#8801', '熬夜冠军#8802'],
        },
      ],
      memberToGroup: {},
      hiddenCount: 1,
      analyzedAt: now,
    },
    'demo-9003': {
      groups: [
        {
          groupId: 'R1',
          teamId: 200,
          teamPrefix: '红队',
          size: 2,
          label: '红队 2排',
          shortLabel: '2排',
          colorIndex: 1,
          coGames: 3,
          memberPuuids: [mePuuid, buddy3],
          memberNames: ['霜雪剑心#CN1', '泉水指挥官#0004'],
        },
        {
          groupId: 'B1',
          teamId: 100,
          teamPrefix: '蓝队',
          size: 2,
          label: '蓝队 2排',
          shortLabel: '2排',
          colorIndex: 0,
          coGames: 6,
          memberPuuids: ['demo-b-1', 'demo-b-2'],
          memberNames: ['对面双排A#3001', '对面双排B#3002'],
        },
      ],
      memberToGroup: {},
      hiddenCount: 0,
      analyzedAt: now,
    },
  };

  for (const pre of Object.values(demoPremades)) {
    for (const g of pre.groups) {
      for (const pid of g.memberPuuids) pre.memberToGroup[pid] = g;
    }
  }

  return {
    isDemo: true,
    summoner: {
      puuid: mePuuid,
      displayName: '霜雪剑心#CN1',
      summonerLevel: 386,
      profileIconId: 4901,
    },
    matches: demoMatches,
    summary: buildSummaryStats(demoMatches, mePuuid),
    demoPremades,
  };
}

class MatchHistoryService {
  constructor({ lcuClient, getData }) {
    this.lcu = lcuClient;
    this.getData = getData;
    this.detailCache = new Map(); // gameId -> rawGame
    this.premadeCache = new Map(); // gameId -> premadeAnalysis
    this.recentGamesCache = new Map(); // puuid -> { fetchedAt, map: Map<gameId, teamId> }
  }

  async _fetchGameDetailCached(gameId) {
    const gid = String(gameId);
    if (this.detailCache.has(gid)) return this.detailCache.get(gid);
    const detail = await this.lcu.getMatchDetail(gid);
    if (detail && detail.gameId) {
      this.detailCache.set(gid, detail);
      // Cap cache at 200 matches
      if (this.detailCache.size > 200) {
        const firstKey = this.detailCache.keys().next().value;
        this.detailCache.delete(firstKey);
      }
    }
    return detail;
  }

  async _fetchRecentGameTeamMap(puuid, limit = 15) {
    const now = Date.now();
    const cached = this.recentGamesCache.get(puuid);
    if (cached && now - cached.fetchedAt < 3 * 60 * 1000) {
      return cached.map;
    }
    const map = new Map();
    try {
      const res = await this.lcu.getMatchHistory(puuid, 0, Math.max(1, limit - 1));
      const games = res?.games?.games || [];
      for (const g of games) {
        const gid = String(g.gameId || '');
        if (!gid) continue;
        let tid = null;
        if (Array.isArray(g.participants) && g.participants.length === 1) {
          tid = Number(g.participants[0].teamId || 0);
        } else if (Array.isArray(g.participantIdentities) && Array.isArray(g.participants)) {
          const ident = g.participantIdentities.find((id) => id?.player?.puuid === puuid);
          const part = ident
            ? g.participants.find((p) => p.participantId === ident.participantId)
            : null;
          if (part) tid = Number(part.teamId || 0);
        }
        if (tid) map.set(gid, tid);
      }
    } catch {
      // Player may have hidden match history or LCU returned 403/404; return empty map gracefully
    }
    this.recentGamesCache.set(puuid, { fetchedAt: now, map });
    if (this.recentGamesCache.size > 300) {
      const firstKey = this.recentGamesCache.keys().next().value;
      this.recentGamesCache.delete(firstKey);
    }
    return map;
  }

  async _buildSummonerHistory(summoner, count = 20) {
    const puuid = String(summoner.puuid || '');
    if (!puuid) throw new Error('召唤师缺少 PUUID，无法拉取战绩');

    const { catalog, stats } = this.getData();
    const rawHistory = await this.lcu.getMatchHistory(puuid, 0, Math.max(1, count - 1));
    const listGames = rawHistory?.games?.games || [];

    // Fetch full 10-player details with bounded concurrency so buddy & augment stats are complete
    const detailedRaw = await runPool(listGames, 5, async (g) => {
      if (Array.isArray(g.participants) && g.participants.length >= 6) {
        this.detailCache.set(String(g.gameId), g);
        return g;
      }
      try {
        return await this._fetchGameDetailCached(g.gameId);
      } catch {
        return g;
      }
    });

    const matches = detailedRaw
      .filter(Boolean)
      .map((raw) => normalizeGameDetail(raw, puuid, catalog, stats))
      .sort((a, b) => b.gameCreation - a.gameCreation);

    const summary = buildSummaryStats(matches, puuid);

    // Annotate each match with cached premade info if already analyzed
    const enrichedMatches = matches.map((m) => ({
      ...m,
      premades: this.premadeCache.get(m.gameId) || null,
    }));

    return {
      isDemo: false,
      summoner: {
        puuid,
        displayName: formatSummonerName(summoner),
        summonerLevel: Number(summoner.summonerLevel || 0),
        profileIconId: Number(summoner.profileIconId || 0),
      },
      matches: enrichedMatches,
      summary,
    };
  }

  async getCurrentHistory(count = 20) {
    const summoner = await this.lcu.getCurrentSummoner();
    return this._buildSummonerHistory(summoner, count);
  }

  async searchHistory(query, count = 20) {
    const summoner = await this.lcu.lookupSummoner(query);
    return this._buildSummonerHistory(summoner, count);
  }

  async getHistoryByPuuid(puuid, count = 20) {
    const summoner = await this.lcu.getSummonerByPuuid(puuid);
    return this._buildSummonerHistory(summoner, count);
  }

  async analyzeMatchPremades(gameId, participantsOverride = null) {
    const gid = String(gameId || '');
    if (!gid) throw new Error('缺少对局 ID');
    if (this.premadeCache.has(gid)) {
      return this.premadeCache.get(gid);
    }

    const { catalog, stats } = this.getData();
    let participants = participantsOverride;
    if (!Array.isArray(participants) || participants.length < 2) {
      const raw = await this._fetchGameDetailCached(gid);
      const norm = normalizeGameDetail(raw, '', catalog, stats);
      participants = norm.participants;
    }

    const uniquePuuids = [...new Set(participants.map((p) => p.puuid).filter(Boolean))];
    const historyByPuuid = new Map();

    await runPool(uniquePuuids, 4, async (pid) => {
      const m = await this._fetchRecentGameTeamMap(pid, 15);
      // Ensure current game is always present in map for co-appearance count
      const player = participants.find((p) => p.puuid === pid);
      if (player && m.size > 0 && !m.has(gid)) {
        m.set(gid, player.teamId);
      }
      historyByPuuid.set(pid, m);
    });

    const result = clusterPremadeTeams(participants, historyByPuuid, 2);
    this.premadeCache.set(gid, result);
    if (this.premadeCache.size > 120) {
      const firstKey = this.premadeCache.keys().next().value;
      this.premadeCache.delete(firstKey);
    }
    return result;
  }

  getDemoHistory() {
    const { catalog, stats } = this.getData();
    return createDemoMatchData(catalog, stats);
  }
}

module.exports = {
  MatchHistoryService,
  formatSummonerName,
  extractAugmentsFromStats,
  normalizeGameDetail,
  buildSummaryStats,
  clusterPremadeTeams,
  createDemoMatchData,
};
