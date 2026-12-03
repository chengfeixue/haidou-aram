const STORAGE_KEY = 'haidou_v2_state';

const defaultPersisted = () => ({
  favorites: [],
  recent: [],
  draft: [],
  heroView: 'table',
  picker: {
    heroId: '',
    rarity: '',
    owned: [],
    slots: ['', '', ''],
  },
});

function loadAll() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultPersisted();
    const parsed = JSON.parse(raw);
    const base = defaultPersisted();
    return {
      favorites: Array.isArray(parsed.favorites) ? parsed.favorites.map(String) : [],
      recent: Array.isArray(parsed.recent) ? parsed.recent.map(String).slice(0, 8) : [],
      draft: Array.isArray(parsed.draft) ? parsed.draft.map(String).slice(0, 5) : [],
      heroView: parsed.heroView === 'tier' ? 'tier' : 'table',
      picker: {
        heroId: typeof parsed.picker?.heroId === 'string' ? parsed.picker.heroId : '',
        rarity: typeof parsed.picker?.rarity === 'string' ? parsed.picker.rarity : '',
        owned: Array.isArray(parsed.picker?.owned) ? parsed.picker.owned.map(String).slice(0, 4) : [],
        slots:
          Array.isArray(parsed.picker?.slots) && parsed.picker.slots.length >= 3
            ? parsed.picker.slots.map((v) => (v ? String(v) : '')).slice(0, 4)
            : base.picker.slots,
      },
    };
  } catch {
    return defaultPersisted();
  }
}

let store = loadAll();

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota or private mode failures.
  }
}

export const getFavorites = () => [...store.favorites];
export const isFavorite = (heroId) => store.favorites.includes(String(heroId));
export function toggleFavorite(heroId) {
  const id = String(heroId);
  const idx = store.favorites.indexOf(id);
  if (idx >= 0) store.favorites.splice(idx, 1);
  else store.favorites.unshift(id);
  store.favorites = store.favorites.slice(0, 24);
  persist();
  return idx < 0;
}

export const getRecent = () => [...store.recent];
export function recordRecent(heroId) {
  const id = String(heroId);
  store.recent = [id, ...store.recent.filter((item) => item !== id)].slice(0, 8);
  persist();
}

export const getHeroView = () => store.heroView;
export function setHeroView(view) {
  store.heroView = view === 'tier' ? 'tier' : 'table';
  persist();
}

export const getDraft = () => [...store.draft];
export const inDraft = (heroId) => store.draft.includes(String(heroId));
export function toggleDraft(heroId) {
  const id = String(heroId);
  const idx = store.draft.indexOf(id);
  if (idx >= 0) {
    store.draft.splice(idx, 1);
  } else if (store.draft.length < 5) {
    store.draft.push(id);
  }
  persist();
  return store.draft;
}
export function addToDraft(heroId) {
  const id = String(heroId);
  if (!store.draft.includes(id) && store.draft.length < 5) {
    store.draft.push(id);
    persist();
  }
  return store.draft;
}
export function removeFromDraft(heroId) {
  const id = String(heroId);
  store.draft = store.draft.filter((item) => item !== id);
  persist();
  return store.draft;
}
export function clearDraft() {
  store.draft = [];
  persist();
}

export const getPicker = () => ({
  ...store.picker,
  owned: [...store.picker.owned],
  slots: [...store.picker.slots],
});

export function updatePicker(patch) {
  store.picker = {
    ...store.picker,
    ...patch,
    owned: Array.isArray(patch.owned) ? patch.owned.map(String).slice(0, 4) : store.picker.owned,
    slots: Array.isArray(patch.slots)
      ? patch.slots.map((v) => (v ? String(v) : '')).slice(0, 4)
      : store.picker.slots,
  };
  persist();
  return getPicker();
}

export function resetPickerMatch(keepHero = true) {
  store.picker = {
    heroId: keepHero ? store.picker.heroId : '',
    rarity: '',
    owned: [],
    slots: ['', '', ''],
  };
  persist();
  return getPicker();
}
