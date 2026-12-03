'use strict';

const { execFile } = require('node:child_process');
const https = require('node:https');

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

function discoverLcuCredentials() {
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
  constructor() {
    this.creds = null;
    this.lastDiscoverAt = 0;
  }

  async poll() {
    const now = Date.now();
    if (!this.creds) {
      if (now - this.lastDiscoverAt < 4000) return { connected: false };
      this.lastDiscoverAt = now;
      this.creds = await discoverLcuCredentials();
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
  parseChampSelectSession,
};
