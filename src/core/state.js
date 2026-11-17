// Persistent progress + preferences via localStorage. FABLE owns.

// Intentionally still the pre-rename key: changing it would wipe every
// player's progress. The game is DAM BREAK; the key is just a key.
const KEY = 'dam-builder-save-v1';

function storage() {
  try { return typeof localStorage !== 'undefined' ? localStorage : null; }
  catch { return null; }
}

function load() {
  const fresh = { unlocked: 1, best: {}, prefs: { showHints: true } };
  try {
    const raw = storage() && storage().getItem(KEY);
    const s = raw ? JSON.parse(raw) : null;
    // Anything on the origin may have written this key. A null, or a save
    // without `best`, made Play do nothing, so each field falls back to its
    // default on its own and whatever progress is sound survives.
    if (s && typeof s === 'object' && !Array.isArray(s)) {
      if (!Number.isFinite(s.unlocked)) s.unlocked = fresh.unlocked;
      if (!s.best || typeof s.best !== 'object') s.best = fresh.best;
      return s;
    }
  } catch { /* corrupted or unavailable: start fresh */ }
  return fresh;
}

export const save = load();

export function persist() {
  try { const s = storage(); if (s) s.setItem(KEY, JSON.stringify(save)); } catch { /* ignore */ }
}

// levelIndex is 1-based position in the campaign order.
export function recordResult(levelId, levelIndex, stats) {
  if (stats.win) {
    save.unlocked = Math.max(save.unlocked, levelIndex + 1);
    const prev = save.best[levelId];
    if (!prev || (stats.cost !== undefined && stats.cost < prev.cost)) {
      save.best[levelId] = { cost: stats.cost, retained: stats.retained, broken: stats.brokenCount };
    }
  }
  persist();
}

export function isUnlocked(levelIndex) { return levelIndex <= save.unlocked; }
export function bestFor(levelId) { return save.best[levelId] || null; }
