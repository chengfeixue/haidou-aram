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
      cardHeroIds: [],
      benchHeroIds: [],
      gameMode: '',
      gameTime: 0,
      items: [],
      liveAugments: [],
    };
    this.baseIntervalMs = 2500;
  }

  getState() {
    return {
      ...this.state,
      cardHeroIds: [...this.state.cardHeroIds],
      benchHeroIds: [...this.state.benchHeroIds],
      items: [...this.state.items],
      liveAugments: [...(this.state.liveAugments || [])],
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
        cardHeroIds: [],
        benchHeroIds: [],
        gameMode: '',
        gameTime: 0,
        items: [],
        liveAugments: [],
      });
      return this.getState();
    }
    this.simulatorState = {
      source: 'simulator',
      connected: true,
      phase: simState.phase || 'InProgress',
      heroId: String(simState.heroId || ''),
      cardHeroIds: Array.isArray(simState.cardHeroIds)
        ? simState.cardHeroIds.map(String)
        : [],
      benchHeroIds: Array.isArray(simState.benchHeroIds)
        ? simState.benchHeroIds.map(String)
        : [],
      gameMode: simState.gameMode || 'KIWI',
      gameTime: Number(simState.gameTime ?? 90),
      items: Array.isArray(simState.items) ? simState.items.map(String) : [],
      liveAugments: Array.isArray(simState.liveAugments) ? simState.liveAugments.map(String) : [],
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
      JSON.stringify(prev.cardHeroIds) !== JSON.stringify(next.cardHeroIds) ||
      JSON.stringify(prev.benchHeroIds) !== JSON.stringify(next.benchHeroIds) ||
      JSON.stringify(prev.items) !== JSON.stringify(next.items) ||
      JSON.stringify(prev.liveAugments || []) !== JSON.stringify(next.liveAugments || []);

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
          cardHeroIds: [],
          benchHeroIds: [],
          gameMode: liveRes.gameMode || 'KIWI',
          gameTime: liveRes.gameTime || 0,
          items: liveRes.items || [],
          liveAugments: liveRes.liveAugments || [],
        });
        return;
      }

      // 2. Otherwise check LCU (lobby / champ select / champion cards / bench)
      const lcuRes = await this.lcu.poll();
      if (lcuRes.connected) {
        this._applyState({
          source: 'lcu',
          connected: true,
          phase: lcuRes.phase,
          heroId: lcuRes.heroId || (lcuRes.phase === 'InProgress' ? this.state.heroId : ''),
          cardHeroIds: lcuRes.cardHeroIds || [],
          benchHeroIds: lcuRes.benchHeroIds || [],
          gameMode: '',
          gameTime: 0,
          items: [],
          liveAugments: [],
        });
        return;
      }

      // 3. Idle
      this._applyState({
        source: 'idle',
        connected: false,
        phase: 'None',
        heroId: '',
        cardHeroIds: [],
        benchHeroIds: [],
        gameMode: '',
        gameTime: 0,
        items: [],
        liveAugments: [],
      });
    } finally {
      this.polling = false;
      this._scheduleNext();
    }
  }

  _scheduleNext() {
    if (!this._running) return;
    if (this.timer) clearTimeout(this.timer);
    // Poll faster (900ms) during ChampSelect so initial 2-3 Champion Cards show immediately
    const delay = this.state.phase === 'ChampSelect' ? 900 : this.baseIntervalMs;
    this.timer = setTimeout(() => {
      this._tick().catch(() => {});
    }, delay);
  }

  start(intervalMs = 1500) {
    this.baseIntervalMs = intervalMs;
    this._running = true;
    if (this.timer) clearTimeout(this.timer);
    this._tick().catch(() => {});
  }

  stop() {
    this._running = false;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }
}

module.exports = { GameWatcher };
