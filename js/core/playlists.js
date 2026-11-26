// Gemeinsame Playlists für Musik und Videos. Kein Konto nötig.

import { Store } from "./store.js";
import { uid } from "./util.js";

export function getPlaylists() {
  return Store.get("playlists").items || [];
}

export function getPlaylist(id) {
  return getPlaylists().find((p) => p.id === id) || null;
}

export function createPlaylist(name, desc = "") {
  const clean = String(name || "").trim();
  if (!clean) throw new Error("Bitte einen Namen eingeben.");
  const playlist = {
    id: uid("pl"),
    name: clean,
    desc: String(desc || "").trim(),
    items: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  Store.update("playlists", (data) => ({ ...data, items: [playlist, ...(data.items || [])] }));
  return playlist;
}

export function updatePlaylist(id, patch) {
  Store.update("playlists", (data) => ({
    ...data,
    items: (data.items || []).map((p) => p.id === id ? { ...p, ...patch, id, updatedAt: new Date().toISOString() } : p)
  }));
  return getPlaylist(id);
}

export function deletePlaylist(id) {
  Store.update("playlists", (data) => ({ ...data, items: (data.items || []).filter((p) => p.id !== id) }));
}

export function trackKey(track) {
  if (!track) return "";
  if (track.type === "youtube") return `yt:${track.videoId || track.id || ""}`;
  if (track.type === "radio") return `radio:${track.url || track.id || ""}`;
  if (track.type === "audio" || track.type === "video") return `file:${track.fileId || track.id || ""}`;
  return `x:${track.id || track.title || ""}`;
}

export function addToPlaylist(id, track) {
  const playlist = getPlaylist(id);
  if (!playlist) throw new Error("Playlist nicht gefunden.");
  const key = trackKey(track);
  if (playlist.items.some((x) => trackKey(x) === key)) return false;
  const item = { ...track, addedAt: new Date().toISOString() };
  delete item._url;
  delete item._blobUrl;
  delete item.loaded;
  Store.update("playlists", (data) => ({
    ...data,
    items: data.items.map((p) => p.id === id ? { ...p, items: [...p.items, item], updatedAt: new Date().toISOString() } : p)
  }));
  return true;
}

export function removeFromPlaylist(id, keyOrIndex) {
  Store.update("playlists", (data) => ({
    ...data,
    items: data.items.map((p) => {
      if (p.id !== id) return p;
      const items = typeof keyOrIndex === "number"
        ? p.items.filter((_, i) => i !== keyOrIndex)
        : p.items.filter((x) => trackKey(x) !== keyOrIndex);
      return { ...p, items, updatedAt: new Date().toISOString() };
    })
  }));
}

export function playlistCovers(playlist, max = 4) {
  return (playlist?.items || [])
    .filter((x) => x.thumb)
    .slice(0, max)
    .map((x) => x.thumb);
}

export function playlistDuration(playlist) {
  return (playlist?.items || []).reduce((sum, x) => sum + (Number(x.duration) || 0), 0);
}
