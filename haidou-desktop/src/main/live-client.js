'use strict';

const https = require('node:https');

const LOCAL_AGENT = new https.Agent({ rejectUnauthorized: false, keepAlive: true });

function normalizeKey(str = '') {
  return String(str).toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]/g, '');
}

/**
 * Resolve heroId from Riot Live Client Data player fields against stats.heroes.
 */
function resolveHeroIdFromLive(player, heroesMap) {
  if (!player || !heroesMap) return '';
  const rawName = String(player.rawChampionName || '');
  const aliasFromRaw = rawName.split('_').pop() || '';
  const displayName = String(player.championName || '');

  const candidates = [aliasFromRaw, displayName]
    .map(normalizeKey)
    .filter(Boolean);

  for (const [heroId, row] of Object.entries(heroesMap)) {
    const heroKeys = [row.alias, row.name, row.title].map(normalizeKey).filter(Boolean);
    if (candidates.some((c) => heroKeys.includes(c))) {
      return String(heroId);
    }
  }
  return '';
}

function normalizeName(str = '') {
  return String(str || '').trim().toLowerCase();
}

function collectPlayerIdentities(obj) {
  if (!obj || typeof obj !== 'object') return [];
  const ids = [];
  const push = (v) => {
    const n = normalizeName(v);
    if (n && !ids.includes(n)) ids.push(n);
  };
  push(obj.riotId);
  if (obj.riotIdGameName && obj.riotIdTagLine) {
    push(`${obj.riotIdGameName}#${obj.riotIdTagLine}`);
  }
  push(obj.riotIdGameName);
  push(obj.summonerName);
  // Also allow matching the game-name prefix before '#' when one side includes tagLine and the other doesn't
  if (typeof obj.riotId === 'string' && obj.riotId.includes('#')) {
    push(obj.riotId.split('#')[0]);
  }
  if (typeof obj.summonerName === 'string' && obj.summonerName.includes('#')) {
    push(obj.summonerName.split('#')[0]);
  }
  return ids;
}

function extractLiveAugments(data, me) {
  const raw = [];
  const collect = (list) => {
    if (!Array.isArray(list)) return;
    for (const entry of list) {
      if (entry == null) continue;
      if (typeof entry === 'number' || typeof entry === 'string') {
        const s = String(entry).trim();
        if (s && s !== '0') raw.push(s);
      } else if (typeof entry === 'object') {
        const id = entry.id ?? entry.augmentId ?? entry.augmentID;
        if (id && Number(id) > 0) raw.push(String(id));
      }
    }
  };
  collect(data?.activePlayer?.augments);
  collect(data?.activePlayer?.playerAugments);
  collect(me?.augments);
  collect(me?.playerAugments);
  for (let i = 1; i <= 6; i++) {
    const v1 = data?.activePlayer?.[`playerAugment${i}`];
    const v2 = me?.[`playerAugment${i}`];
    if (v1 && Number(v1) > 0) raw.push(String(v1));
    if (v2 && Number(v2) > 0) raw.push(String(v2));
  }
  return [...new Set(raw)].slice(0, 4);
}

function parseLiveGameData(data, heroesMap) {
  if (!data || !data.activePlayer || !Array.isArray(data.allPlayers)) return null;
  const activeIds = collectPlayerIdentities(data.activePlayer);

  // Strict exact match on full riotId / summonerName first, then gameName prefix match.
  // NEVER silently fall back to allPlayers[0] (which could be a random teammate!).
  let me = null;
  if (activeIds.length) {
    me =
      data.allPlayers.find((p) => {
        const pIds = collectPlayerIdentities(p);
        return pIds.length && activeIds.some((id) => pIds.includes(id));
      }) || null;
  }
  if (!me && data.allPlayers.length === 1) {
    me = data.allPlayers[0];
  }

  const heroId = me ? resolveHeroIdFromLive(me, heroesMap) : '';
  const items = Array.isArray(me?.items)
    ? me.items.map((item) => String(item.itemID)).filter(Boolean)
    : [];
  const liveAugments = extractLiveAugments(data, me);

  return {
    connected: true,
    phase: 'InProgress',
    heroId,
    championName: me?.championName || '',
    gameMode: data.gameData?.gameMode || '',
    gameTime: Number(data.gameData?.gameTime || 0),
    level: Number(data.activePlayer.level || 1),
    items,
    liveAugments,
  };
}

function fetchLiveAllGameData(timeoutMs = 1500) {
  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        hostname: '127.0.0.1',
        port: 2999,
        path: '/liveclientdata/allgamedata',
        method: 'GET',
        agent: LOCAL_AGENT,
        timeout: timeoutMs,
      },
      (res) => {
        let body = '';
        res.setEncoding('utf-8');
        res.on('data', (chunk) => (body += chunk));
        res.on('end', () => {
          if (res.statusCode !== 200) return reject(new Error(`Live HTTP ${res.statusCode}`));
          try {
            resolve(JSON.parse(body));
          } catch (err) {
            reject(err);
          }
        });
      },
    );
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Live API timeout'));
    });
    req.on('error', reject);
    req.end();
  });
}

class LiveClient {
  async poll(heroesMap) {
    try {
      const raw = await fetchLiveAllGameData();
      return parseLiveGameData(raw, heroesMap) || { connected: false };
    } catch {
      return { connected: false };
    }
  }
}

module.exports = {
  LiveClient,
  resolveHeroIdFromLive,
  extractLiveAugments,
  parseLiveGameData,
};
