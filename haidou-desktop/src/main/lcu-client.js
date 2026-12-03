'use strict';

const { execFile } = require('node:child_process');
const fs = require('node:fs');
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
    const drives = ['C', 'D', 'E', 'F', 'G'];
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

function discoverFromLockfiles(customLolDir = '') {
  const candidates = [];
  if (customLolDir) {
    candidates.push(path.join(customLolDir, 'lockfile'));
    candidates.push(path.join(customLolDir, 'LeagueClient', 'lockfile'));
  }
  candidates.push(...getCandidateLockfilePaths());

  for (const fp of candidates) {
    try {
      if (!fs.existsSync(fp)) continue;
      const content = fs.readFileSync(fp, 'utf-8');
      const parsed = parseLockfile(content);
      if (parsed) return parsed;
    } catch {
      // Ignore unreadable lockfile paths
    }
  }
  return null;
}

function parseChampSelectSession(session) {
  if (!session || !Array.isArray(session.myTeam)) return null;
  const localCellId = session.localPlayerCellId;
  const me = session.myTeam.find((member) => member.cellId === localCellId);
  let heroId = me?.championId ? String(me.championId) : '';

  // If not locked yet, inspect hover intent in actions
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

  const benchHeroIds = Array.isArray(session.benchChampions)
    ? session.benchChampions
        .map((b) => String(b.championId || ''))
        .filter((id) => id && id !== '0')
    : [];

  return {
    heroId,
    benchHeroIds: [...new Set(benchHeroIds)],
  };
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
  const fromProc = await discoverLcuFromProcess();
  if (fromProc) return fromProc;
  // Fallback: read LeagueClient\lockfile (works even when WeGame runs elevated on Windows!)
  return discoverFromLockfiles(customLolDir);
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

  async poll() {
    const now = Date.now();
    if (!this.creds) {
      if (now - this.lastDiscoverAt < 4000) return { connected: false };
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
        benchHeroIds: [],
      };
      if (result.phase === 'ChampSelect') {
        try {
          const session = await lcuGet(this.creds, '/lol-champ-select/v1/session');
          const parsed = parseChampSelectSession(session);
          if (parsed) {
            result.heroId = parsed.heroId;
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
