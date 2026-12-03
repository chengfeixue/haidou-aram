'use strict';

const EventEmitter = require('node:events');
const { LcuClient } = require('./lcu-client');
const { LiveClient } = require('./live-client');

class GameWatcher extends EventEmitter {
  constructor({ getStats }) {
    super();
    this.getStats = getStats;
    this.lcu = new LcuClient();
    this.live = new LiveClient();
    this.timer = null;
    this.polling = false;
    this.simulatorState = null;

    this.state = {
      source: 'idle',
      connected: false,
      phase: 'None',
      heroId: '',
      benchHeroIds: [],
      gameMode: '',
      gameTime: 0,
      items: [],
    };
  }

  getState() {
    return {
      ...this.state,
      benchHeroIds: [...this.state.benchHeroIds],
      items: [...this.state.items],
    };
  }

  setSimulator(simState) {
    if (!simState) {
      this.simulatorState = null;
      this._applyState({
        source: 'idle',
        connected: false,
        phase: 'None',
        heroId: '',
        benchHeroIds: [],
        gameMode: '',
        gameTime: 0,
        items: [],
      });
      return this.getState();
    }
    this.simulatorState = {
      source: 'simulator',
      connected: true,
      phase: simState.phase || 'InProgress',
      heroId: String(simState.heroId || ''),
      benchHeroIds: Array.isArray(simState.benchHeroIds)
        ? simState.benchHeroIds.map(String)
        : [],
      gameMode: simState.gameMode || 'KIWI',
      gameTime: Number(simState.gameTime ?? 90),
      items: Array.isArray(simState.items) ? simState.items.map(String) : [],
    };
    this._applyState(this.simulatorState);
    return this.getState();
  }

  _applyState(next) {
    const prev = this.state;
    const isNewMatch =
      next.phase === 'InProgress' &&
      (prev.phase !== 'InProgress' ||
        (next.heroId && prev.heroId && next.heroId !== prev.heroId) ||
        (next.gameTime > 0 && prev.gameTime > 60 && next.gameTime < 25));

    const changed =
      prev.source !== next.source ||
      prev.connected !== next.connected ||
      prev.phase !== next.phase ||
      prev.heroId !== next.heroId ||
      prev.gameMode !== next.gameMode ||
      JSON.stringify(prev.benchHeroIds) !== JSON.stringify(next.benchHeroIds);

    this.state = next;
    if (isNewMatch) this.emit('new-match', this.getState());
    if (changed) this.emit('state-changed', this.getState());
  }

  async _tick() {
    if (this.polling || this.simulatorState) return;
    this.polling = true;
    try {
      const heroesMap = this.getStats()?.heroes || {};

      // 1. Check Live Client Data 2999 first (authoritative when actually in game)
      const liveRes = await this.live.poll(heroesMap);
      if (liveRes.connected) {
        this._applyState({
          source: 'live',
          connected: true,
          phase: 'InProgress',
          heroId: liveRes.heroId || this.state.heroId,
          benchHeroIds: [],
          gameMode: liveRes.gameMode || 'KIWI',
          gameTime: liveRes.gameTime || 0,
          items: liveRes.items || [],
        });
        return;
      }

      // 2. Otherwise check LCU (lobby / champ select / bench)
      const lcuRes = await this.lcu.poll();
      if (lcuRes.connected) {
        this._applyState({
          source: 'lcu',
          connected: true,
          phase: lcuRes.phase,
          heroId: lcuRes.heroId || (lcuRes.phase === 'InProgress' ? this.state.heroId : ''),
          benchHeroIds: lcuRes.benchHeroIds || [],
          gameMode: '',
          gameTime: 0,
          items: [],
        });
        return;
      }

      // 3. Idle
      this._applyState({
        source: 'idle',
        connected: false,
        phase: 'None',
        heroId: '',
        benchHeroIds: [],
        gameMode: '',
        gameTime: 0,
        items: [],
      });
    } finally {
      this.polling = false;
    }
  }

  start(intervalMs = 1500) {
    if (this.timer) clearInterval(this.timer);
    this._tick().catch(() => {});
    this.timer = setInterval(() => {
      this._tick().catch(() => {});
    }, intervalMs);
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}

module.exports = { GameWatcher };
