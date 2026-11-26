// Zentraler Speicher: localStorage, Ereignisse und Modul-Metadaten.
// Alles bleibt auf dem Gerät. Kein Konto, kein Server.

import { todayKey } from "./util.js";

const PREFIX = "snowfox.";

export const MODULES = {
  settings: { label: "Einstellungen", icon: "settings", desc: "Design, Suche, Player" },
  playlists: { label: "Playlists", icon: "list-music", desc: "Eigene Sammlungen" },
  library: { label: "Mediathek", icon: "library", desc: "Gespeichert, Verlauf, lokale Medien" },
  notes: { label: "Notizen", icon: "notes", desc: "Texte und Markdown" },
  tasks: { label: "Aufgaben", icon: "tasks", desc: "To-dos und Projekte" },
  focus: { label: "Fokus", icon: "focus", desc: "Timer und Sitzungen" },
  learn: { label: "Wissen", icon: "learn", desc: "Decks und Lernfortschritt" },
  reader: { label: "Reader", icon: "reader", desc: "Gespeicherte Artikel" },
  stats: { label: "Aktivität", icon: "sparkles", desc: "Verlauf und Tagesstatistik" },
  player: { label: "Player", icon: "music", desc: "Warteschlange und Lautstärke" },
  vault: { label: "Ablage", icon: "vault", desc: "Datei-Metadaten" }
};

export const DEFAULTS = {
  settings: {
    theme: "auto",
    density: "comfortable",
    reduceMotion: false,
    readingSize: 17,
    apiKey: "",
    provider: "auto",
    pipedBase: "",
    volume: 0.8,
    autoplayNext: true,
    rememberQueue: true,
    notifyOnTimer: false,
    installDismissed: false,
    seenTips: [],
    onboarded: false
  },
  playlists: {
    items: []
  },
  library: {
    saved: [],
    history: [],
    localMedia: []
  },
  notes: {
    items: []
  },
  tasks: {
    tasks: [],
    projects: ["Persönlich", "Lernen", "Haushalt"]
  },
  focus: {
    settings: {
      focusMin: 25,
      shortMin: 5,
      longMin: 15,
      longEvery: 4,
      autoStart: false,
      sound: "none",
      soundVolume: 0.3
    },
    state: {
      mode: "focus",
      running: false,
      endAt: null,
      remaining: 25 * 60,
      round: 0,
      taskId: ""
    },
    sessions: []
  },
  learn: {
    decks: [],
    progress: {},
    stats: { reviews: 0, lastReview: null, days: {} }
  },
  reader: {
    items: []
  },
  stats: {
    launches: {},
    recent: [],
    daily: {},
    firstRun: null,
    lastBackup: null,
    installed: false
  },
  player: {
    queue: [],
    index: -1,
    time: 0,
    repeat: "off",
    shuffle: false,
    volume: 0.8
  },
  vault: {
    items: []
  }
};

const listeners = new Map();

function clone(value) {
  if (value == null) return value;
  if (typeof structuredClone === "function") {
    try { return structuredClone(value); } catch { /* fall through */ }
  }
  return JSON.parse(JSON.stringify(value));
}

export function isPlainObject(value) {
  return value != null && typeof value === "object" && !Array.isArray(value);
}

export function deepMerge(base, patch) {
  if (!isPlainObject(base) || !isPlainObject(patch)) return clone(patch);
  const out = clone(base);
  for (const [key, value] of Object.entries(patch)) {
    if (isPlainObject(value) && isPlainObject(out[key])) out[key] = deepMerge(out[key], value);
    else out[key] = clone(value);
  }
  return out;
}

function storageKey(name) {
  return `${PREFIX}${name}`;
}

function readRaw(name) {
  try {
    const raw = localStorage.getItem(storageKey(name));
    if (!raw) return null;
    return JSON.parse(raw);
  } catch (error) {
    console.warn(`[SnowFox] Konnte ${name} nicht lesen`, error);
    return null;
  }
}

function emit(name, value) {
  const set = listeners.get(name);
  if (set) set.forEach((fn) => { try { fn(value); } catch (e) { console.error(e); } });
  document.dispatchEvent(new CustomEvent("snowfox:store", { detail: { name, value } }));
}

export const Store = {
  get(name) {
    const fallback = DEFAULTS[name] ?? null;
    const stored = readRaw(name);
    if (stored == null) return clone(fallback);
    if (isPlainObject(fallback) && isPlainObject(stored)) return deepMerge(fallback, stored);
    return stored;
  },

  set(name, value) {
    try {
      localStorage.setItem(storageKey(name), JSON.stringify(value));
      emit(name, value);
      return true;
    } catch (error) {
      console.warn(`[SnowFox] Speichern von ${name} fehlgeschlagen`, error);
      document.dispatchEvent(new CustomEvent("snowfox:quota", { detail: { name, error } }));
      return false;
    }
  },

  patch(name, patch) {
    const next = deepMerge(this.get(name), patch);
    this.set(name, next);
    return next;
  },

  update(name, fn) {
    const next = fn(this.get(name));
    this.set(name, next);
    return next;
  },

  reset(name) {
    localStorage.removeItem(storageKey(name));
    emit(name, this.get(name));
  },

  resetAll() {
    Object.keys(MODULES).forEach((name) => localStorage.removeItem(storageKey(name)));
    localStorage.removeItem(`${PREFIX}meta`);
    Object.keys(MODULES).forEach((name) => emit(name, this.get(name)));
  },

  on(name, fn) {
    if (!listeners.has(name)) listeners.set(name, new Set());
    listeners.get(name).add(fn);
    return () => listeners.get(name)?.delete(fn);
  },

  raw(name) {
    return readRaw(name);
  },

  exists(name) {
    return localStorage.getItem(storageKey(name)) != null;
  },

  keys() {
    return Object.keys(MODULES);
  },

  sizes() {
    return Object.fromEntries(Object.keys(MODULES).map((name) => {
      const raw = localStorage.getItem(storageKey(name)) || "";
      return [name, new Blob([raw]).size];
    }));
  },

  totalSize() {
    return Object.values(this.sizes()).reduce((a, b) => a + b, 0);
  },

  exportSelection(names = Object.keys(MODULES)) {
    const modules = {};
    for (const name of names) {
      if (!MODULES[name]) continue;
      modules[name] = this.raw(name) ?? this.get(name);
    }
    return {
      app: "SnowFox",
      version: 1,
      exportedAt: new Date().toISOString(),
      modules
    };
  },

  importSelection(payload, { mode = "replace", names } = {}) {
    if (!payload || typeof payload !== "object" || !payload.modules) {
      throw new Error("Ungültiges Backup: Der Schlüssel »modules« fehlt.");
    }
    const allowed = new Set(names || Object.keys(payload.modules));
    let imported = 0;
    for (const [name, value] of Object.entries(payload.modules)) {
      if (!MODULES[name] || !allowed.has(name)) continue;
      if (mode === "merge") {
        const current = this.get(name);
        if (Array.isArray(current) && Array.isArray(value)) {
          this.set(name, [...current, ...value]);
        } else if (isPlainObject(current) && isPlainObject(value)) {
          const merged = { ...current, ...value };
          if (Array.isArray(current.items) && Array.isArray(value.items)) {
            const seen = new Set(current.items.map((x) => x?.id).filter(Boolean));
            merged.items = [...current.items, ...value.items.filter((x) => !x?.id || !seen.has(x.id))];
          }
          this.set(name, merged);
        } else {
          this.set(name, value);
        }
      } else {
        this.set(name, value);
      }
      imported += 1;
    }
    if (!imported) throw new Error("Keine passenden Module im Backup gefunden.");
    return imported;
  },

  // ---------- Aktivität ----------
  recordLaunch(appId) {
    const stats = this.get("stats");
    stats.launches[appId] = (stats.launches[appId] || 0) + 1;
    const key = todayKey();
    stats.daily[key] ||= { focusMin: 0, tasksDone: 0, notes: 0, reviews: 0, launches: 0 };
    stats.daily[key].launches = (stats.daily[key].launches || 0) + 1;
    if (!stats.firstRun) stats.firstRun = new Date().toISOString();
    this.set("stats", stats);
  },

  bumpDaily(field, amount = 1) {
    const stats = this.get("stats");
    const key = todayKey();
    stats.daily[key] ||= { focusMin: 0, tasksDone: 0, notes: 0, reviews: 0, launches: 0 };
    stats.daily[key][field] = (stats.daily[key][field] || 0) + amount;
    this.set("stats", stats);
  },

  recordRecent(entry) {
    const stats = this.get("stats");
    const item = { id: entry.id || `${entry.type}-${Date.now()}`, at: new Date().toISOString(), ...entry };
    stats.recent = [item, ...(stats.recent || []).filter((x) => !(x.type === item.type && x.id === item.id))].slice(0, 40);
    this.set("stats", stats);
  },

  recent(limit = 8) {
    return (this.get("stats").recent || []).slice(0, limit);
  },

  markBackup() {
    const stats = this.get("stats");
    stats.lastBackup = new Date().toISOString();
    this.set("stats", stats);
  },

  // ---------- Player ----------
  savePlayer(patch) {
    if (!this.get("settings").rememberQueue) return;
    this.patch("player", patch);
  }
};

// Bequeme Kurzformen
export const getSettings = () => Store.get("settings");
export const setSettings = (patch) => Store.patch("settings", patch);
export const onStore = (name, fn) => Store.on(name, fn);
