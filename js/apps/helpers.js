// Gemeinsame Bausteine für die Apps.

import { Store } from "../core/store.js";
import { Player } from "../core/player.js";
import { getPlaylists, createPlaylist, addToPlaylist, playlistCovers, trackKey } from "../core/playlists.js";
import { openModal, closeModal, toast } from "../core/ui.js";
import { icon } from "../core/icons.js";
import { esc, fmtTime, thumbFor, uid, navigate } from "../core/util.js";

export function trackFromMix(mix) {
  return {
    type: "youtube",
    videoId: mix.videoId,
    title: mix.title,
    artist: mix.artist || mix.subtitle || "Mix",
    thumb: thumbFor(mix.videoId),
    duration: mix.duration || 0,
    audioOnly: true
  };
}

export function trackFromVideo(video, audioOnly = false) {
  return {
    type: "youtube",
    videoId: video.id || video.videoId,
    title: video.title,
    artist: video.channel || video.artist || "YouTube",
    thumb: thumbFor(video.id || video.videoId),
    duration: video.duration || 0,
    audioOnly
  };
}

export function trackFromRadio(station) {
  return {
    type: "radio",
    id: station.id,
    title: station.name,
    artist: station.category ? `${station.category} · ${station.desc}` : station.desc,
    url: station.url,
    homepage: station.homepage,
    category: station.category,
    live: true,
    thumb: ""
  };
}

export function trackFromSearch(item, audioOnly = true) {
  return {
    type: "youtube",
    videoId: item.videoId,
    title: item.title,
    artist: item.channel || "YouTube",
    thumb: item.thumb || thumbFor(item.videoId),
    duration: item.duration || 0,
    audioOnly
  };
}

export function isSavedTrack(track) {
  const key = trackKey(track);
  return (Store.get("library").saved || []).some((x) => trackKey(x.track) === key);
}

export function saveTrack(track) {
  if (!track) return false;
  const key = trackKey(track);
  const library = Store.get("library");
  if ((library.saved || []).some((x) => trackKey(x.track) === key)) {
    toast("Ist bereits in der Mediathek.", "info");
    return false;
  }
  const kind = track.type === "youtube" ? (track.audioOnly === false ? "video" : "music") : track.type === "radio" ? "radio" : "local";
  Store.update("library", (data) => ({
    ...data,
    saved: [{
      id: uid("save"),
      kind,
      track: { ...track },
      savedAt: new Date().toISOString()
    }, ...(data.saved || [])]
  }));
  toast(`»${track.title}« gespeichert.`, "success");
  return true;
}

export function addToPlaylistDialog(track) {
  if (!track) return;
  const playlists = getPlaylists();
  const body = `
    <div class="col" style="gap:8px">
      ${playlists.length ? playlists.map((p) => `
        <button class="list-row" data-pl="${esc(p.id)}" style="border:1px solid var(--line);border-radius:8px">
          <span class="app-icon">${icon("list-music", 16)}</span>
          <span class="list-main">
            <span class="list-title">${esc(p.name)}</span>
            <span class="list-sub">${p.items.length} Titel</span>
          </span>
          <span class="list-side">${icon("plus", 14)}</span>
        </button>
      `).join("") : `<p class="muted small">Noch keine Playlist vorhanden. Lege unten die erste an.</p>`}
      <div class="divider"></div>
      <div class="field" style="margin:0">
        <label for="pl-new-name">Neue Playlist</label>
        <div class="input-group">
          <input class="input" id="pl-new-name" maxlength="60" placeholder="Name der Playlist">
          <button class="btn btn-primary" id="pl-create">${icon("plus", 14)} Anlegen</button>
        </div>
      </div>
    </div>
  `;
  const dialog = openModal({ title: "Zu Playlist hinzufügen", subtitle: track.title, body });
  if (!dialog) return;
  const handler = (event) => {
    const plBtn = event.target.closest("[data-pl]");
    if (plBtn) {
      const ok = addToPlaylist(plBtn.dataset.pl, track);
      toast(ok ? "Zur Playlist hinzugefügt." : "Ist bereits in dieser Playlist.", ok ? "success" : "info");
      if (ok) closeModal();
      return;
    }
    if (event.target.closest("#pl-create")) {
      try {
        const pl = createPlaylist(dialog.querySelector("#pl-new-name").value);
        addToPlaylist(pl.id, track);
        toast("Playlist angelegt und Titel hinzugefügt.", "success");
        closeModal();
      } catch (error) {
        toast(error.message, "warn");
      }
    }
  };
  dialog.addEventListener("click", handler);
  dialog.addEventListener("close", () => dialog.removeEventListener("click", handler), { once: true });
}

export function playlistCoverHtml(playlist, extraClass = "") {
  const covers = playlistCovers(playlist, 4);
  if (!covers.length) {
    return `<div class="playlist-cover ${extraClass}"><div class="pl-fallback">${icon("list-music", 32)}</div></div>`;
  }
  return `<div class="playlist-cover ${extraClass}">${covers.map((src) => `<img src="${esc(src)}" alt="" loading="lazy">`).join("")}</div>`;
}

export function playlistCard(playlist, href = `#/musik/playlist/${playlist.id}`) {
  return `
    <a class="playlist-card" href="${esc(href)}">
      ${playlistCoverHtml(playlist)}
      <div>
        <div class="pl-name">${esc(playlist.name)}</div>
        <div class="pl-meta">${playlist.items.length} Titel${playlist.duration ? ` · ${fmtTime(playlist.duration)}` : ""}</div>
      </div>
    </a>
  `;
}

export function resultCard(item, index, opts = {}) {
  const { saved = false, showChannel = true } = opts;
  return `
    <div class="media-card">
      <div class="media-cover">
        <img src="${esc(item.thumb || thumbFor(item.videoId))}" alt="" loading="lazy">
        ${item.duration ? `<span class="duration">${fmtTime(item.duration)}</span>` : ""}
        <button class="corner-btn ${saved ? "active" : ""}" data-save-result="${index}" aria-label="Merken" title="Merken">${icon("bookmark", 13)}</button>
        <button class="play-badge" data-play-result="${index}" aria-label="Abspielen">${icon("play", 13)}</button>
      </div>
      <button class="media-title clamp-2" data-play-result="${index}" style="border:0;background:none;color:inherit;text-align:left;padding:0">${esc(item.title)}</button>
      <div class="media-meta">${showChannel ? esc(item.channel || item.artist || "") : ""}${item.duration ? ` · ${fmtTime(item.duration)}` : ""}</div>
      <div class="row" style="gap:4px">
        <button class="btn btn-sm" data-play-result="${index}">${icon("play", 12)} Abspielen</button>
        <button class="btn btn-sm" data-queue-result="${index}" title="Zur Warteschlange">${icon("plus", 12)}</button>
        <button class="btn btn-sm" data-list-result="${index}" title="Zu Playlist">${icon("list-music", 12)}</button>
      </div>
    </div>
  `;
}

export function youtubeResultGrid(items) {
  return `<div class="media-grid">${items.map((item, index) => resultCard(item, index, { saved: isSavedTrack(trackFromSearch(item)) })).join("")}</div>`;
}

export function handleResultActions(view, items, { audioOnly = true, onPlay = null } = {}) {
  const play = (index, add = false) => {
    const item = items[index];
    if (!item) return;
    const track = trackFromSearch(item, audioOnly);
    if (add) {
      Player.addToQueue(track);
      return;
    }
    if (onPlay) onPlay(track, item);
    else Player.play(track);
  };
  view.addEventListener("click", (event) => {
    const playBtn = event.target.closest("[data-play-result]");
    if (playBtn) { play(Number(playBtn.dataset.playResult)); return; }
    const queueBtn = event.target.closest("[data-queue-result]");
    if (queueBtn) { play(Number(queueBtn.dataset.queueResult), true); return; }
    const saveBtn = event.target.closest("[data-save-result]");
    if (saveBtn) {
      const item = items[Number(saveBtn.dataset.saveResult)];
      if (item) {
        const ok = saveTrack(trackFromSearch(item, audioOnly));
        if (ok) { saveBtn.classList.add("active"); saveBtn.innerHTML = icon("bookmark", 13); }
      }
      return;
    }
    const listBtn = event.target.closest("[data-list-result]");
    if (listBtn) {
      const item = items[Number(listBtn.dataset.listResult)];
      if (item) addToPlaylistDialog(trackFromSearch(item, audioOnly));
    }
  });
}

export function goToPlaylist(playlistId) {
  navigate(`/musik/playlist/${playlistId}`);
}

export function statCard(label, value, sub = "") {
  return `
    <div class="library-stat">
      <strong>${esc(value)}</strong>
      <span>${esc(label)}</span>
      ${sub ? `<div class="small muted" style="margin-top:4px">${esc(sub)}</div>` : ""}
    </div>
  `;
}
