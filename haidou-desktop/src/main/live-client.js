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

function parseLiveGameData(data, heroesMap) {
  if (!data || !data.activePlayer || !Array.isArray(data.allPlayers)) return null;
  const activeName =
    data.activePlayer.riotId ||
    data.activePlayer.summonerName ||
    '';
  const activeShort = String(data.activePlayer.summonerName || '');

  const me =
    data.allPlayers.find(
      (p) =>
        (activeName && (p.riotId === activeName || p.summonerName === activeName)) ||
        (activeShort && p.summonerName === activeShort),
    ) || data.allPlayers[0];

  const heroId = resolveHeroIdFromLive(me, heroesMap);
  const items = Array.isArray(me?.items)
    ? me.items.map((item) => String(item.itemID)).filter(Boolean)
    : [];

  return {
    connected: true,
    phase: 'InProgress',
    heroId,
    championName: me?.championName || '',
    gameMode: data.gameData?.gameMode || '',
    gameTime: Number(data.gameData?.gameTime || 0),
    level: Number(data.activePlayer.level || 1),
    items,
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
  parseLiveGameData,
};
