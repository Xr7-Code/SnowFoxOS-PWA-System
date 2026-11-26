// YouTube-Suche und Link-Auflösung.
//
// Wiedergabe erfolgt ausschließlich über den offiziellen YouTube-IFrame-Player.
// Für die Suche gibt es drei Wege:
//   1. eigener YouTube-Data-API-v3-Schlüssel (optional, in den Einstellungen)
//   2. öffentliche Piped-Instanzen (CORS-fähig)
//   3. kuratierte lokale Daten als letzter Fallback (in den Apps)
// Es werden keine Streams extrahiert oder heruntergeladen.

import { getSettings } from "./store.js";
import { decodeEntities, youtubeId } from "./util.js";

const DEFAULT_PIPED = [
  "https://pipedapi.ducks.party",
  "https://api.piped.private.coffee"
];

const cache = new Map();
const CACHE_TTL = 10 * 60 * 1000;

function settings() {
  return getSettings();
}

function pipedBases() {
  const custom = String(settings().pipedBase || "").trim().replace(/\/+$/, "");
  const list = custom ? [custom, ...DEFAULT_PIPED] : [...DEFAULT_PIPED];
  return [...new Set(list.filter(Boolean))];
}

async function fetchJson(url, { timeout = 9000, headers = {} } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: "application/json", ...headers },
      credentials: "omit",
      referrerPolicy: "no-referrer"
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    try {
      return JSON.parse(text);
    } catch {
      throw new Error("Antwort war kein JSON");
    }
  } finally {
    clearTimeout(timer);
  }
}

function normalizePipedItem(item, music = false) {
  if (!item || item.type !== "stream") return null;
  if (item.isShort) return null;
  const id = String(item.url || "").match(/[?&]v=([a-zA-Z0-9_-]{11})/)?.[1];
  if (!id) return null;
  const title = decodeEntities(item.title || "").trim();
  if (!title) return null;
  let channelId = "";
  const channelMatch = String(item.uploaderUrl || "").match(/\/channel\/(UC[\w-]+)/);
  if (channelMatch) channelId = channelMatch[1];
  return {
    videoId: id,
    title,
    channel: decodeEntities(item.uploaderName || "YouTube"),
    channelId,
    duration: Number(item.duration) > 0 ? Number(item.duration) : 0,
    thumb: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`,
    views: Number(item.views) > 0 ? Number(item.views) : 0,
    published: "",
    music
  };
}

function normalizeApiItem(item, details = null) {
  const id = item?.id?.videoId;
  if (!id) return null;
  const snippet = item.snippet || {};
  return {
    videoId: id,
    title: decodeEntities(snippet.title || "").trim(),
    channel: decodeEntities(snippet.channelTitle || "YouTube"),
    channelId: snippet.channelId || "",
    duration: details?.duration || 0,
    thumb: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`,
    views: details?.views || 0,
    published: snippet.publishedAt || "",
    music: false
  };
}

function parseIsoDuration(value) {
  const m = String(value || "").match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!m) return 0;
  return (Number(m[1] || 0) * 3600) + (Number(m[2] || 0) * 60) + Number(m[3] || 0);
}

async function searchWithApiKey(query, { music, limit }) {
  const key = String(settings().apiKey || "").trim();
  if (!key) throw new Error("Kein YouTube-API-Schlüssel hinterlegt.");
  const params = new URLSearchParams({
    part: "snippet",
    type: "video",
    maxResults: String(Math.min(50, limit)),
    q: query,
    safeSearch: "moderate",
    key
  });
  if (music) params.set("videoCategoryId", "10");
  const data = await fetchJson(`https://www.googleapis.com/youtube/v3/search?${params}`, { timeout: 11000 });
  if (data.error) throw new Error(data.error.message || `API-Fehler ${data.error.code || ""}`);
  const items = (data.items || []).map((x) => normalizeApiItem(x)).filter(Boolean);

  if (items.length) {
    try {
      const ids = items.map((x) => x.videoId).join(",");
      const detailParams = new URLSearchParams({ part: "contentDetails,statistics", id: ids, key });
      const details = await fetchJson(`https://www.googleapis.com/youtube/v3/videos?${detailParams}`, { timeout: 9000 });
      const map = new Map((details.items || []).map((x) => [x.id, {
        duration: parseIsoDuration(x.contentDetails?.duration),
        views: Number(x.statistics?.viewCount || 0)
      }]));
      items.forEach((item) => {
        const d = map.get(item.videoId);
        if (d) { item.duration = d.duration; item.views = d.views; }
      });
    } catch {
      // Dauer ist optional; die Suche bleibt nutzbar.
    }
  }
  return { items, provider: "YouTube Data API", providerId: "api" };
}

async function searchWithPiped(query, { music, limit }) {
  const filter = music ? "music_songs" : "videos";
  const errors = [];
  for (const base of pipedBases()) {
    try {
      const url = `${base}/search?q=${encodeURIComponent(query)}&filter=${filter}`;
      const data = await fetchJson(url, { timeout: 9000 });
      if (data.error) throw new Error(data.message || data.error);
      const items = (data.items || [])
        .map((x) => normalizePipedItem(x, music))
        .filter(Boolean)
        .slice(0, limit);
      if (!items.length) throw new Error("Keine Treffer");
      const host = (() => { try { return new URL(base).hostname.replace(/^www\./, ""); } catch { return base; } })();
      return { items, provider: `Piped · ${host}`, providerId: "piped" };
    } catch (error) {
      errors.push(`${base}: ${error?.message || error}`);
    }
  }
  throw new Error(`Piped nicht erreichbar (${errors.join(" · ")})`);
}

export async function searchYouTube(query, options = {}) {
  const q = String(query || "").trim();
  if (!q) return { items: [], provider: "", providerId: "" };
  const { music = false, limit = 24, force = false } = options;
  const cacheKey = `${music ? "m" : "v"}:${q.toLowerCase()}:${limit}`;
  const cached = cache.get(cacheKey);
  if (!force && cached && Date.now() - cached.at < CACHE_TTL) return cached.value;

  const pref = settings().provider || "auto";
  let result;
  let apiError = null;

  if (pref === "api" || (pref === "auto" && settings().apiKey)) {
    try {
      result = await searchWithApiKey(q, { music, limit });
    } catch (error) {
      apiError = error;
      if (pref === "api") throw new Error(`YouTube-API: ${error.message}`);
    }
  }

  if (!result) {
    try {
      result = await searchWithPiped(q, { music, limit });
    } catch (error) {
      const hint = apiError ? ` · API: ${apiError.message}` : "";
      throw new Error(`${error.message}${hint}`);
    }
  }

  if (cache.size > 60) cache.clear();
  cache.set(cacheKey, { at: Date.now(), value: result });
  return result;
}

export async function fetchOEmbed(videoId) {
  const id = youtubeId(videoId);
  if (!id) throw new Error("Keine gültige YouTube-ID.");
  const url = `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}&format=json`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(url, { signal: controller.signal, credentials: "omit" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    return {
      videoId: id,
      title: decodeEntities(data.title || "YouTube-Video"),
      channel: decodeEntities(data.author_name || "YouTube"),
      channelUrl: data.author_url || "",
      thumb: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function resolveYouTubeLink(input) {
  const id = youtubeId(input);
  if (!id) throw new Error("Das sieht nicht nach einem YouTube-Link aus.");
  try {
    return await fetchOEmbed(id);
  } catch {
    return {
      videoId: id,
      title: "YouTube-Video",
      channel: "YouTube",
      channelUrl: "",
      thumb: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`
    };
  }
}

export function clearSearchCache() {
  cache.clear();
}

export async function checkProviders() {
  const out = [];
  const key = String(settings().apiKey || "").trim();
  if (key) {
    try {
      await fetchJson(`https://www.googleapis.com/youtube/v3/videos?part=id&id=dQw4w9WgXcQ&key=${encodeURIComponent(key)}`, { timeout: 8000 });
      out.push({ id: "api", name: "YouTube Data API", ok: true, detail: "Schlüssel gültig" });
    } catch (error) {
      out.push({ id: "api", name: "YouTube Data API", ok: false, detail: error.message });
    }
  } else {
    out.push({ id: "api", name: "YouTube Data API", ok: null, detail: "Kein Schlüssel hinterlegt" });
  }
  for (const base of pipedBases()) {
    try {
      const data = await fetchJson(`${base}/search?q=lofi&filter=music_songs`, { timeout: 8000 });
      const ok = Array.isArray(data.items) && data.items.length > 0;
      out.push({ id: base, name: base.replace(/^https?:\/\//, ""), ok, detail: ok ? `${data.items.length} Treffer` : "Leere Antwort" });
    } catch (error) {
      out.push({ id: base, name: base.replace(/^https?:\/\//, ""), ok: false, detail: error.message });
    }
  }
  return out;
}
