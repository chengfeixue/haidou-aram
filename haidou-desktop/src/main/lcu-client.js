'use strict';

const { execFile } = require('node:child_process');
const fsp = require('node:fs/promises');
const https = require('node:https');
const path = require('node:path');

const LOCAL_AGENT = new https.Agent({ rejectUnauthorized: false, keepAlive: true });

function parseLcuCommandLine(commandLine = '') {
  const portMatch = String(commandLine).match(/--app-port=(\d+)/);
  const tokenMatch = String(commandLine).match(/--remoting-auth-token=([^\s"']+)/);
  if (!portMatch || !tokenMatch) return null;
  return {
    port: Number(portMatch[1]),
    token: tokenMatch[1],
  };
}

/**
 * Parse LOL LeagueClient lockfile format:
 *   LeagueClient:12345:54321:auth_token_here:https
 */
function parseLockfile(content = '') {
  const parts = String(content).trim().split(':');
  if (parts.length < 5) return null;
  const port = Number(parts[2]);
  const token = parts[3];
  if (!Number.isFinite(port) || port <= 0 || !token) return null;
  return { port, token };
}

function getCandidateLockfilePaths() {
  if (process.platform === 'win32') {
    const drives = ['C', 'D', 'E'];
    const suffixes = [
      'WeGameApps\\英雄联盟\\LeagueClient\\lockfile',
      'Program Files\\腾讯游戏\\英雄联盟\\LeagueClient\\lockfile',
      'Program Files (x86)\\腾讯游戏\\英雄联盟\\LeagueClient\\lockfile',
      '腾讯游戏\\英雄联盟\\LeagueClient\\lockfile',
      '英雄联盟\\LeagueClient\\lockfile',
      'Riot Games\\League of Legends\\lockfile',
    ];
    const paths = [];
    for (const d of drives) {
      for (const s of suffixes) paths.push(`${d}:\\${s}`);
    }
    return paths;
  }
  if (process.platform === 'darwin') {
    return ['/Applications/League of Legends.app/Contents/LoL/lockfile'];
  }
  return [];
}

async function discoverFromLockfiles(customLolDir = '') {
  const candidates = [];
  if (customLolDir) {
    candidates.push(path.join(customLolDir, 'lockfile'));
    candidates.push(path.join(customLolDir, 'LeagueClient', 'lockfile'));
  }
  candidates.push(...getCandidateLockfilePaths());

  for (const fp of candidates) {
    try {
      const content = await fsp.readFile(fp, 'utf-8');
      const parsed = parseLockfile(content);
      if (parsed) return parsed;
    } catch {
      // File missing or unreadable; continue non-blockingly
    }
  }
  return null;
}

function extractChampionIds(list) {
  if (!Array.isArray(list)) return [];
  const ids = [];
  for (const item of list) {
    const raw =
      typeof item === 'object' && item !== null
        ? item.championId ?? item.champion_id ?? item.id
        : item;
    const num = Number(raw);
    if (Number.isFinite(num) && num > 0) ids.push(String(num));
  }
  return ids;
}

function parseChampSelectSession(session, extra = {}) {
  if (!session || !Array.isArray(session.myTeam)) return null;
  const localCellId = session.localPlayerCellId;
  const me = session.myTeam.find((member) => member.cellId === localCellId);
  let heroId = me?.championId ? String(me.championId) : '';
  if ((!heroId || heroId === '0') && me?.championPickIntent && Number(me.championPickIntent) > 0) {
    heroId = String(me.championPickIntent);
  }

  if ((!heroId || heroId === '0') && Array.isArray(session.actions)) {
    for (const group of session.actions) {
      if (!Array.isArray(group)) continue;
      const myAction = group.find(
        (act) => act.actorCellId === localCellId && act.championId && Number(act.championId) > 0,
      );
      if (myAction) {
        heroId = String(myAction.championId);
        break;
      }
    }
  }
  if (heroId === '0') heroId = '';

  // Shared team bench (support both benchChampions objects and benchChampionIds numbers)
  const benchHeroIds = [
    ...extractChampionIds(session.benchChampions),
    ...extractChampionIds(session.benchChampionIds),
  ];

  // Initial ARAM / Mayhem 2-3 Champion Cards from subset/pickable endpoints & session card fields
  const cardCandidates = [];
  if (Array.isArray(extra.subsetChampionIds) && extra.subsetChampionIds.length > 0 && extra.subsetChampionIds.length <= 16) {
    cardCandidates.push(...extractChampionIds(extra.subsetChampionIds));
  }
  if (
    cardCandidates.length === 0 &&
    Array.isArray(extra.pickableChampionIds) &&
    extra.pickableChampionIds.length >= 2 &&
    extra.pickableChampionIds.length <= 12
  ) {
    cardCandidates.push(...extractChampionIds(extra.pickableChampionIds));
  }

  // Also inspect explicit or future Riot card/choice arrays on session or local player object
  const cardContainers = [session, me, session.mySelection].filter(
    (obj) => obj && typeof obj === 'object',
  );
  for (const container of cardContainers) {
    for (const [key, val] of Object.entries(container)) {
      if (!Array.isArray(val) || val.length === 0 || val.length > 12) continue;
      if (/card|subset|candidate|choice|offer|pickoption/i.test(key)) {
        cardCandidates.push(...extractChampionIds(val));
      }
    }
  }

  const uniqueCardIds = [...new Set(cardCandidates)];
  const uniqueBenchIds = [...new Set(benchHeroIds)];

  return {
    heroId,
    cardHeroIds: uniqueCardIds,
    benchHeroIds: uniqueBenchIds,
  };
}

/**
 * Ultra-lightweight check on Windows (~15ms, NO PowerShell / NO WMI / NO AMSI scan!)
 * to see if LeagueClientUx.exe is even running before ever touching PowerShell.
 */
function isWinLeagueClientRunning() {
  return new Promise((resolve) => {
    execFile(
      'tasklist.exe',
      ['/FI', 'IMAGENAME eq LeagueClientUx.exe', '/NH', '/FO', 'CSV'],
      { timeout: 2500, windowsHide: true },
      (err, stdout) => {
        if (err || !stdout) return resolve(false);
        resolve(stdout.toLowerCase().includes('leagueclientux.exe'));
      },
    );
  });
}

function discoverLcuFromProcess() {
  return new Promise((resolve) => {
    if (process.platform === 'win32') {
      execFile(
        'powershell.exe',
        [
          '-NoProfile',
          '-NonInteractive',
          '-Command',
          "(Get-CimInstance Win32_Process -Filter \"name='LeagueClientUx.exe'\" | Select-Object -First 1 -ExpandProperty CommandLine)",
        ],
        { timeout: 4000, windowsHide: true },
        (err, stdout) => {
          if (err || !stdout) return resolve(null);
          resolve(parseLcuCommandLine(stdout));
        },
      );
    } else if (process.platform === 'darwin') {
      execFile('ps', ['-Ax', '-o', 'args='], { timeout: 3000 }, (err, stdout) => {
        if (err || !stdout) return resolve(null);
        const line = stdout
          .split(/\r?\n/)
          .find((l) => l.includes('LeagueClientUx') && l.includes('--app-port='));
        resolve(line ? parseLcuCommandLine(line) : null);
      });
    } else {
      resolve(null);
    }
  });
}

async function discoverLcuCredentials(customLolDir = '') {
  // 1. Zero-process async lockfile check first (instant, 0% CPU!)
  const fromLock = await discoverFromLockfiles(customLolDir);
  if (fromLock) return fromLock;

  // 2. On Windows, ONLY query PowerShell if tasklist confirms LeagueClientUx.exe is actually running!
  if (process.platform === 'win32') {
    const running = await isWinLeagueClientRunning();
    if (!running) return null;
  }

  return discoverLcuFromProcess();
}

function lcuGet(creds, endpoint, timeoutMs = 2000) {
  return new Promise((resolve, reject) => {
    const auth = Buffer.from(`riot:${creds.token}`).toString('base64');
    const req = https.request(
      {
        hostname: '127.0.0.1',
        port: creds.port,
        path: endpoint,
        method: 'GET',
        agent: LOCAL_AGENT,
        timeout: timeoutMs,
        headers: {
          Authorization: `Basic ${auth}`,
          Accept: 'application/json',
        },
      },
      (res) => {
        let body = '';
        res.setEncoding('utf-8');
        res.on('data', (chunk) => (body += chunk));
        res.on('end', () => {
          if (res.statusCode < 200 || res.statusCode >= 300) {
            return reject(new Error(`LCU HTTP ${res.statusCode}`));
          }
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
      reject(new Error('LCU timeout'));
    });
    req.on('error', reject);
    req.end();
  });
}

class LcuClient {
  constructor({ getLolDir } = {}) {
    this.getLolDir = getLolDir || (() => '');
    this.creds = null;
    this.lastDiscoverAt = 0;
  }

  async ensureCredentials() {
    if (this.creds) return this.creds;
    this.creds = await discoverLcuCredentials(this.getLolDir());
    this.lastDiscoverAt = Date.now();
    return this.creds;
  }

  async request(endpoint, timeoutMs = 4500) {
    const creds = await this.ensureCredentials();
    if (!creds) throw new Error('未检测到英雄联盟客户端，请先启动游戏');
    try {
      return await lcuGet(creds, endpoint, timeoutMs);
    } catch (err) {
      if (err && /ECONNREFUSED|ECONNRESET|socket hang up/i.test(String(err.message))) {
        this.creds = null;
      }
      throw err;
    }
  }

  async getCurrentSummoner() {
    return this.request('/lol-summoner/v1/current-summoner', 4000);
  }

  async lookupSummoner(query) {
    const raw = String(query || '').trim();
    if (!raw) throw new Error('请输入召唤师名称或 Riot ID');

    if (raw.includes('#')) {
      const [gameName, tagLine] = raw.split('#').map((s) => s.trim());
      if (gameName && tagLine) {
        try {
          const aliasRes = await this.request(
            `/lol-summoner/v1/alias/lookup?gameName=${encodeURIComponent(gameName)}&tagLine=${encodeURIComponent(tagLine)}`,
            5000,
          );
          if (aliasRes && (aliasRes.puuid || aliasRes.summonerId)) return aliasRes;
        } catch {
          // Fallback to legacy endpoints
        }
      }
    }

    try {
      const res = await this.request(
        `/lol-summoner/v1/summoners?name=${encodeURIComponent(raw)}`,
        5000,
      );
      if (res && (res.puuid || res.summonerId)) return res;
    } catch {
      // Fallback
    }

    if (raw.includes('#')) {
      const bare = raw.split('#')[0].trim();
      if (bare) {
        const res = await this.request(
          `/lol-summoner/v1/summoners?name=${encodeURIComponent(bare)}`,
          5000,
        );
        if (res && (res.puuid || res.summonerId)) return res;
      }
    }
    throw new Error(`未找到召唤师「${raw}」（国服请尝试完整 游戏名#数字编号）`);
  }

  async getSummonerByPuuid(puuid) {
    return this.request(`/lol-summoner/v2/summoners/puuid/${encodeURIComponent(puuid)}`, 4000);
  }

  async getMatchHistory(puuid, begIndex = 0, endIndex = 19) {
    return this.request(
      `/lol-match-history/v1/products/lol/${encodeURIComponent(puuid)}/matches?begIndex=${begIndex}&endIndex=${endIndex}`,
      6000,
    );
  }

  async getMatchDetail(gameId) {
    return this.request(`/lol-match-history/v1/games/${encodeURIComponent(gameId)}`, 6000);
  }

  async poll() {
    const now = Date.now();
    if (!this.creds) {
      // Gentle 6s idle backoff so background discovery uses ~0% CPU
      if (now - this.lastDiscoverAt < 6000) return { connected: false };
      this.lastDiscoverAt = now;
      this.creds = await discoverLcuCredentials(this.getLolDir());
      if (!this.creds) return { connected: false };
    }

    try {
      const phase = await lcuGet(this.creds, '/lol-gameflow/v1/gameflow-phase');
      const result = {
        connected: true,
        phase: typeof phase === 'string' ? phase : 'None',
        heroId: '',
        cardHeroIds: [],
        benchHeroIds: [],
      };
      if (result.phase === 'ChampSelect') {
        try {
          const [session, subsetChampionIds, pickableChampionIds] = await Promise.all([
            lcuGet(this.creds, '/lol-champ-select/v1/session'),
            lcuGet(this.creds, '/lol-lobby-team-builder/champ-select/v1/subset-champion-list').catch(() => null),
            lcuGet(this.creds, '/lol-champ-select/v1/pickable-champion-ids').catch(() => null),
          ]);
          const parsed = parseChampSelectSession(session, {
            subsetChampionIds,
            pickableChampionIds,
          });
          if (parsed) {
            result.heroId = parsed.heroId;
            result.cardHeroIds = parsed.cardHeroIds;
            result.benchHeroIds = parsed.benchHeroIds;
          }
        } catch {
          // Session might not be ready on the first tick of ChampSelect.
        }
      }
      return result;
    } catch {
      this.creds = null;
      return { connected: false };
    }
  }
}

module.exports = {
  LcuClient,
  parseLcuCommandLine,
  parseLockfile,
  parseChampSelectSession,
};
