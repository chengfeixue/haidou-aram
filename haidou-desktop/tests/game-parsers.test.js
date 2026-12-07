'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  parseLcuCommandLine,
  parseLockfile,
  parseChampSelectSession,
} = require('../src/main/lcu-client');
const {
  resolveHeroIdFromLive,
  parseLiveGameData,
} = require('../src/main/live-client');

const stats = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, '../web/data/stats.json'), 'utf-8'),
);

test('parses Windows WeGame and macOS LeagueClientUx command lines', () => {
  const winCmd =
    '"C:\\WeGameApps\\英雄联盟\\LeagueClient\\LeagueClientUx.exe" "--riotclient-auth-token=abc" "--app-port=54321" "--remoting-auth-token=xYz_123-Token"';
  assert.deepEqual(parseLcuCommandLine(winCmd), {
    port: 54321,
    token: 'xYz_123-Token',
  });
  assert.equal(parseLcuCommandLine('random process'), null);
});

test('parses LeagueClient lockfile fallback format', () => {
  assert.deepEqual(
    parseLockfile('LeagueClient:12844:59123:aBcDeFg123456:https'),
    { port: 59123, token: 'aBcDeFg123456' },
  );
  assert.equal(parseLockfile('invalid'), null);
});

test('parses ARAM champ-select session with local hero and bench champions', () => {
  const session = {
    localPlayerCellId: 2,
    myTeam: [
      { cellId: 1, championId: 157 },
      { cellId: 2, championId: 11 },
    ],
    benchChampions: [
      { championId: 4 },
      { championId: 81 },
      { championId: 114 },
    ],
  };
  assert.deepEqual(parseChampSelectSession(session), {
    heroId: '11',
    cardHeroIds: [],
    benchHeroIds: ['4', '81', '114'],
  });
});

test('parses initial 2-3 ARAM Champion Cards from subset/pickable endpoints and session card fields', () => {
  const session = {
    localPlayerCellId: 1,
    allowSubsetChampionPicks: true,
    benchEnabled: true,
    myTeam: [{ cellId: 1, championId: 0, championPickIntent: 157 }],
    benchChampions: [{ championId: 4 }],
  };
  assert.deepEqual(
    parseChampSelectSession(session, { subsetChampionIds: [157, 11, 81] }),
    {
      heroId: '157',
      cardHeroIds: ['157', '11', '81'],
      benchHeroIds: ['4'],
    },
  );
  // Fallback to pickableChampionIds when small subset pool (2-3 cards), ignores full 170+ roster
  assert.deepEqual(
    parseChampSelectSession(session, { pickableChampionIds: [238, 91] }),
    {
      heroId: '157',
      cardHeroIds: ['238', '91'],
      benchHeroIds: ['4'],
    },
  );
  const fullRoster = Array.from({ length: 170 }, (_, i) => i + 1);
  assert.deepEqual(
    parseChampSelectSession(session, { pickableChampionIds: fullRoster }),
    {
      heroId: '157',
      cardHeroIds: [],
      benchHeroIds: ['4'],
    },
  );
});

test('resolves heroId from Live Client Data 2999 rawChampionName and Chinese display name', () => {
  assert.equal(
    resolveHeroIdFromLive({ rawChampionName: 'game_character_displayname_MasterYi', championName: '易' }, stats.heroes),
    '11',
  );
  assert.equal(
    resolveHeroIdFromLive({ rawChampionName: 'game_character_displayname_Yasuo', championName: '亚索' }, stats.heroes),
    '157',
  );
  assert.equal(
    resolveHeroIdFromLive({ rawChampionName: '', championName: '伊泽瑞尔' }, stats.heroes),
    '81',
  );
});

test('parses full Live Client Data 2999 payload', () => {
  const mockLive = {
    activePlayer: {
      riotId: 'Player#CN1',
      summonerName: 'Player',
      level: 11,
    },
    allPlayers: [
      {
        riotId: 'Other#CN1',
        summonerName: 'Other',
        rawChampionName: 'game_character_displayname_Teemo',
        championName: '提莫',
        items: [],
      },
      {
        riotId: 'Player#CN1',
        summonerName: 'Player',
        rawChampionName: 'game_character_displayname_MasterYi',
        championName: '易',
        items: [{ itemID: 3153 }, { itemID: 3124 }],
      },
    ],
    gameData: {
      gameMode: 'KIWI',
      gameTime: 245.6,
    },
  };
  const parsed = parseLiveGameData(mockLive, stats.heroes);
  assert.equal(parsed.heroId, '11');
  assert.equal(parsed.gameMode, 'KIWI');
  assert.deepEqual(parsed.items, ['3153', '3124']);
  assert.equal(parsed.level, 11);
});

test('matches riotIdGameName/tagLine and never falls back to a random teammate in allPlayers[0]', () => {
  const mockWithGameName = {
    activePlayer: {
      riotIdGameName: 'SnowPlayer',
      riotIdTagLine: '8888',
      summonerName: '',
      level: 6,
    },
    allPlayers: [
      {
        riotId: 'Teammate#1111',
        rawChampionName: 'game_character_displayname_Teemo',
        championName: '提莫',
        items: [],
      },
      {
        riotId: 'snowplayer#8888',
        rawChampionName: 'game_character_displayname_Yasuo',
        championName: '亚索',
        items: [{ itemID: 3031 }],
      },
    ],
    gameData: { gameMode: 'KIWI', gameTime: 100 },
  };
  const matched = parseLiveGameData(mockWithGameName, stats.heroes);
  assert.equal(matched.heroId, '157');

  const unmatched = parseLiveGameData(
    {
      ...mockWithGameName,
      activePlayer: { riotId: 'SomeoneElse#9999', summonerName: '', level: 6 },
    },
    stats.heroes,
  );
  assert.equal(unmatched.heroId, '');
});


test('probes forward-compatible augments from Live Client Data 2999 when present', () => {
  const mockLiveWithAugs = {
    activePlayer: {
      riotId: 'Player#CN1',
      summonerName: 'Player',
      level: 14,
      augments: [{ id: 1047 }, { augmentId: 1048 }],
    },
    allPlayers: [
      {
        riotId: 'Player#CN1',
        summonerName: 'Player',
        rawChampionName: 'game_character_displayname_MasterYi',
        championName: '易',
        items: [{ itemID: 6676 }],
      },
    ],
    gameData: {
      gameMode: 'KIWI',
      gameTime: 410,
    },
  };
  const parsed = parseLiveGameData(mockLiveWithAugs, stats.heroes);
  assert.deepEqual(parsed.liveAugments, ['1047', '1048']);
});
