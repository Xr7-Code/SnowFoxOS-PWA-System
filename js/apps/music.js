// Musik: kuratierte Mixes, YouTube-Music-Suche, Radio, Playlists, lokale Audiodateien.

import { $, esc, fmtDate, fmtDuration, fmtTime, navigate, truncate, youtubeId, fmtBytes } from "../core/util.js";
import { icon } from "../core/icons.js";
import { Store } from "../core/store.js";
import { Player } from "../core/player.js";
import { fileUsage } from "../core/db.js";
import { searchYouTube, resolveYouTubeLink } from "../core/yt.js";
import { pageHead, sectionHead, emptyState, loadingRow, skeletonMedia, toast, openModal, closeModal, confirmDialog, providerBadge } from "../core/ui.js";
import { getPlaylist, getPlaylists, createPlaylist, updatePlaylist, deletePlaylist, addToPlaylist, removeFromPlaylist, playlistDuration } from "../core/playlists.js";
import { MOODS, MIXES, RADIO } from "../../data/music.js";
import { trackFromMix, trackFromRadio, trackFromSearch, isSavedTrack, saveTrack, addToPlaylistDialog, playlistCoverHtml, playlistCard, resultCard } from "./helpers.js";

function mixCard(mix, index) {
  const track = trackFromMix(mix);
  return `
    <div class="media-card">
      <div class="media-cover">
        <img src="https://i.ytimg.com/vi/${esc(mix.videoId)}/mqdefault.jpg" alt="" loading="lazy">
        ${mix.duration ? `<span class="duration">${fmtTime(mix.duration)}</span>` : ""}
        <button class="corner-btn ${isSavedTrack(track) ? "active" : ""}" data-save-mix="${index}" aria-label="Mix merken" title="Merken">${icon("bookmark", 13)}</button>
        <button class="play-badge" data-play-mix="${index}" aria-label="Mix abspielen">${icon("play", 13)}</button>
      </div>
      <button class="media-title clamp-2" data-play-mix="${index}" style="border:0;background:none;color:inherit;text-align:left;padding:0">${esc(mix.title)}</button>
      <div class="media-meta">${esc(mix.artist)} · ${esc(mix.mood)}</div>
      <div class="row wrap" style="gap:4px">
        <button class="btn btn-sm" data-play-mix="${index}">${icon("play", 12)} Abspielen</button>
        <button class="btn btn-sm" data-queue-mix="${index}" title="Zur Warteschlange">${icon("plus", 12)}</button>
        <button class="btn btn-sm" data-list-mix="${index}" title="Zu Playlist">${icon("list-music", 12)}</button>
        <a class="btn btn-sm" href="https://www.youtube.com/watch?v=${esc(mix.videoId)}" target="_blank" rel="noopener noreferrer" title="Auf YouTube öffnen">${icon("external-link", 12)}</a>
      </div>
    </div>
  `;
}

function discoverHtml(state) {
  const mood = state.moodFilter ? MOODS.find((m) => m.id === state.moodFilter) : null;
  let mixes = MIXES;
  if (mood) mixes = MIXES.filter((m) => m.mood.toLowerCase() === mood.name.toLowerCase());
  state.visibleMixes = mixes;

  return `
    <div class="section-head" style="margin-top:0">
      <h2 class="section-title">${icon("sparkles", 14)} Stimmungen</h2>
      ${mood ? `<button class="link-btn" data-clear-mood>Filter löschen</button>` : `<span class="tiny muted">Wähle einen Modus für den Moment</span>`}
    </div>
    <div class="mood-grid">
      ${MOODS.map((m) => `
        <button class="mood-card ${state.moodFilter === m.id ? "active" : ""}" data-mood-filter="${esc(m.id)}" style="${state.moodFilter === m.id ? "border-color:var(--accent);background:var(--accent-soft)" : ""}">
          <span class="mi">${icon(m.icon, 17)}</span>
          <span><b>${esc(m.name)}</b><span>${esc(m.desc)}</span></span>
        </button>
      `).join("")}
    </div>

    ${sectionHead(mood ? `Mixes für ${mood.name}` : "Kuratierte Mixes", `<span class="tiny muted">${mixes.length} ${mixes.length === 1 ? "Mix" : "Mixes"} · Wiedergabe über YouTube</span>`, "list-music")}
    ${mixes.length ? `<div class="media-grid">${mixes.map((mix, index) => mixCard(mix, index)).join("")}</div>` : emptyState({
      iconName: "music",
      title: "Für diese Stimmung ist noch kein Mix hinterlegt",
      text: "Du kannst trotzdem direkt auf YouTube Music suchen.",
      actionLabel: "Musik suchen",
      actionAttr: 'data-focus-search'
    })}
    ${state.localFiles.length ? `
      ${sectionHead("Lokale Musik", `<a class="link-btn" href="#/ablage">Verwalten</a>`, "hard-drive")}
      <div class="list">
        ${state.localFiles.slice(0, 5).map((file, index) => `
          <div class="list-row">
            <span class="file-icon">${icon("file-audio", 16)}</span>
            <span class="list-main">
              <span class="list-title">${esc(file.name)}</span>
              <span class="list-sub">${fmtBytes(file.size)} · ${fmtDate(file.createdAt)}</span>
            </span>
            <span class="list-side"><button class="icon-btn sm" data-play-local="${index}" aria-label="Abspielen">${icon("play", 14)}</button></span>
          </div>
        `).join("")}
      </div>
    ` : ""}
  `;
}

function searchHtml(state) {
  if (state.searchLoading) {
    return `${sectionHead(`Suche nach »${state.query}«`, "", "search")}${loadingRow("YouTube Music wird durchsucht …")}${skeletonMedia(6)}`;
  }
  if (state.searchError) {
    const local = MIXES.filter((m) => `${m.title} ${m.artist} ${m.mood}`.toLowerCase().includes(state.query.toLowerCase()));
    return `
      ${sectionHead(`Suche nach »${state.query}«`, `<button class="link-btn" data-clear-search>Suche schließen</button>`, "search")}
      <div class="empty" style="min-height:180px">
        <div class="empty-icon">${icon("wifi-off", 22)}</div>
        <h3>Die Live-Suche ist gerade nicht erreichbar</h3>
        <p>${esc(truncate(state.searchError, 240))}</p>
        <div class="row wrap" style="gap:6px">
          <button class="btn" data-retry-search>${icon("refresh-cw", 13)} Erneut versuchen</button>
          <a class="btn" href="#/einstellungen?section=suche">${icon("settings", 13)} Suchquellen</a>
        </div>
      </div>
      ${local.length ? `
        ${sectionHead("Treffer aus dem kuratierten Katalog", "", "list-music")}
        <div class="media-grid">${local.map((mix, index) => mixCard(mix, index)).join("")}</div>
      ` : `<p class="muted small mt-16">Tipp: Die kuratierten Mixes und das Radio funktionieren auch ohne Live-Suche.</p>`}
    `;
  }
  if (!state.results) return "";
  if (!state.results.length) {
    return `${sectionHead(`Suche nach »${state.query}«`, `<button class="link-btn" data-clear-search>Suche schließen</button>`, "search")}
      ${emptyState({ iconName: "search", title: "Keine Treffer", text: "Versuche einen anderen Begriff, einen Künstler oder eine YouTube-URL." })}`;
  }
  return `
    ${sectionHead(`Suche nach »${state.query}«`, `<span class="row" style="gap:6px">${providerBadge(state.provider, true)}<button class="link-btn" data-clear-search>Suche schließen</button></span>`, "search")}
    <div class="media-grid">
      ${state.results.map((item, index) => resultCard(item, index, { saved: isSavedTrack(trackFromSearch(item)) })).join("")}
    </div>
    <p class="tiny muted mt-16">Wiedergabe über den offiziellen YouTube-Player. Kein Download, keine Extraktion von Streams.</p>
  `;
}

function playlistsHtml() {
  const playlists = getPlaylists().map((p) => ({ ...p, duration: playlistDuration(p) }));
  return `
    ${sectionHead("Deine Playlists", `<button class="btn btn-sm" data-create-playlist>${icon("plus", 13)} Neue Playlist</button>`, "list-music")}
    ${playlists.length ? `<div class="playlist-grid">${playlists.map((p) => playlistCard(p)).join("")}</div>` : emptyState({
      iconName: "list-music",
      title: "Noch keine eigene Playlist",
      text: "Sammle Mixes, Songs und Videos ohne Konto – alles bleibt in diesem Browser.",
      actionLabel: "Erste Playlist anlegen",
      actionAttr: "data-create-playlist"
    })}
  `;
}

function radioHtml(state) {
  const cats = ["Alle", ...new Set(RADIO.map((r) => r.category))];
  const stations = state.radioCat === "Alle" ? RADIO : RADIO.filter((r) => r.category === state.radioCat);
  state.visibleRadio = stations;
  return `
    ${sectionHead("Live-Radio", `<span class="tiny muted">${RADIO.length} Sender · öffentliche Streams</span>`, "radio")}
    <div class="chips mb-16">${cats.map((c) => `<button class="chip ${state.radioCat === c ? "active" : ""}" data-radio-cat="${esc(c)}">${esc(c)}</button>`).join("")}</div>
    <div class="radio-grid">
      ${stations.map((station, index) => `
        <div class="radio-card">
          <div class="channel-top">
            <span class="channel-mono">${icon("radio", 19)}</span>
            <div class="grow">
              <div class="channel-name">${esc(station.name)}</div>
              <div class="channel-cat">${esc(station.category)} · LIVE</div>
            </div>
            <button class="icon-btn accent" data-radio-play="${index}" aria-label="${esc(station.name)} abspielen" title="Abspielen">${icon("play", 16)}</button>
          </div>
          <p class="channel-desc">${esc(station.desc)}</p>
          <div class="channel-foot">
            <span class="badge ok">Stream</span>
            <a class="link-btn" href="${esc(station.homepage)}" target="_blank" rel="noopener noreferrer">Sender öffnen</a>
          </div>
        </div>
      `).join("")}
    </div>
    <p class="tiny muted mt-16">Radio läuft direkt aus dem Netz. Die Sender bestimmen ihr Programm; SnowFox zeigt keine Titelmetadaten an.</p>
  `;
}

function localHtml(state) {
  if (state.localLoading) return loadingRow("Lokale Dateien werden gelesen …");
  if (!state.localFiles.length) {
    return emptyState({
      iconName: "hard-drive",
      title: "Keine lokale Musik",
      text: "Füge Audiodateien in der Ablage hinzu. Sie werden in IndexedDB gespeichert und funktionieren offline.",
      actionLabel: "Zur Ablage",
      actionAttr: 'data-go="/ablage"'
    });
  }
  return `
    ${sectionHead("Lokale Audiodateien", `<span class="tiny muted">${state.localFiles.length} Dateien</span>`, "hard-drive")}
    <div class="list">
      ${state.localFiles.map((file, index) => `
        <div class="list-row">
          <span class="file-icon">${icon("file-audio", 16)}</span>
          <span class="list-main">
            <span class="list-title">${esc(file.name)}</span>
            <span class="list-sub">${fmtBytes(file.size)} · ${fmtDate(file.createdAt)}</span>
          </span>
          <span class="list-side">
            <button class="icon-btn sm" data-play-local="${index}" aria-label="Abspielen">${icon("play", 14)}</button>
            <button class="icon-btn sm" data-queue-local="${index}" aria-label="Zur Warteschlange">${icon("plus", 14)}</button>
          </span>
        </div>
      `).join("")}
    </div>
    <div class="row mt-16"><a class="btn btn-sm" href="#/ablage">${icon("plus", 13)} Dateien hinzufügen</a></div>
  `;
}

function musicShell(state) {
  const actions = `
    <button class="btn" data-random-mix>${icon("shuffle", 14)} Zufallsmix</button>
    <button class="btn" data-paste-link>${icon("link", 14)} Link abspielen</button>
    <button class="btn btn-primary" data-create-playlist>${icon("plus", 14)} Neue Playlist</button>
  `;
  return `
    ${pageHead({
      kicker: "Hören",
      title: "Musik",
      desc: "Kuratierte Mixes, Live-Radio und YouTube Music an einem ruhigen Ort. Playlists brauchen kein Konto.",
      actions
    })}
    <form class="media-toolbar" id="music-search-form">
      <div class="search-box">
        ${icon("search", 15)}
        <input class="input" id="music-q" name="q" placeholder="Songs, Künstler, Mixes oder YouTube-Link …" value="${esc(state.query)}" autocomplete="off" spellcheck="false">
        ${state.query ? `<button type="button" class="icon-btn sm clear-search" data-clear-search aria-label="Suche löschen">${icon("x", 13)}</button>` : ""}
      </div>
      <button class="btn" type="submit">${icon("search", 13)} Suchen</button>
      <span id="provider-slot">${state.provider ? providerBadge(state.provider, true) : ""}</span>
      <span class="tiny muted" style="margin-left:auto">${icon("info", 12)} offizieller YouTube-Player</span>
    </form>
    <div class="tabs" role="tablist">
      ${[["discover", "Entdecken"], ["playlists", "Playlists"], ["radio", "Radio"], ["local", "Lokal"]].map(([id, label]) => `
        <button class="tab ${state.tab === id ? "active" : ""}" data-tab="${id}" role="tab" aria-selected="${state.tab === id}">${label}</button>
      `).join("")}
    </div>
    <div id="music-body" class="mt-16"></div>
  `;
}

function playlistPage(state) {
  const playlist = getPlaylist(state.playlistId);
  if (!playlist) {
    return `
      ${pageHead({ kicker: "Playlist", title: "Nicht gefunden", desc: "Diese Playlist existiert nicht mehr." })}
      ${emptyState({ iconName: "list-music", title: "Playlist fehlt", text: "Vielleicht wurde sie gelöscht.", actionLabel: "Zur Musik", actionAttr: 'data-go="/musik"' })}
    `;
  }
  const duration = playlistDuration(playlist);
  return `
    <div class="reading-head">
      <a class="btn btn-sm" href="#/musik">${icon("arrow-left", 13)} Musik</a>
      <span class="tiny muted">Playlist</span>
    </div>
    <div class="playlist-hero">
      <div class="cover">${playlistCoverHtml(playlist)}</div>
      <div class="grow">
        <div class="page-kicker">Eigene Sammlung</div>
        <h1>${esc(playlist.name)}</h1>
        <div class="ph-meta">${playlist.items.length} ${playlist.items.length === 1 ? "Titel" : "Titel"}${duration ? ` · ${fmtDuration(duration)}` : ""} · ${fmtDate(playlist.updatedAt || playlist.createdAt)}</div>
        ${playlist.desc ? `<p class="ph-desc">${esc(playlist.desc)}</p>` : ""}
        <div class="ph-actions">
          <button class="btn btn-primary" data-pl-play ${playlist.items.length ? "" : "disabled"}>${icon("play", 14)} Alle abspielen</button>
          <button class="btn" data-pl-shuffle ${playlist.items.length ? "" : "disabled"}>${icon("shuffle", 14)} Zufall</button>
          <button class="btn" data-pl-edit>${icon("pencil", 14)} Bearbeiten</button>
          <button class="btn" data-pl-add-current>${icon("plus", 14)} Aktuellen Titel</button>
          <button class="btn btn-danger" data-pl-delete>${icon("trash-2", 14)} Löschen</button>
        </div>
      </div>
    </div>
    ${playlist.items.length ? `
      <div class="list">
        ${playlist.items.map((track, index) => `
          <div class="list-row">
            ${track.thumb ? `<img class="list-thumb" src="${esc(track.thumb)}" alt="" loading="lazy">` : `<span class="list-thumb square" style="display:grid;place-items:center;color:var(--accent-text)">${icon(track.type === "radio" ? "radio" : "music", 16)}</span>`}
            <span class="list-main">
              <span class="list-title">${esc(track.title)}</span>
              <span class="list-sub">${esc(track.artist || "")}${track.duration ? ` · ${fmtTime(track.duration)}` : ""}</span>
            </span>
            <span class="list-side">
              <button class="icon-btn sm" data-pl-item="${index}" aria-label="Abspielen">${icon("play", 14)}</button>
              <button class="icon-btn sm" data-pl-up="${index}" aria-label="Nach oben" ${index === 0 ? "disabled" : ""}>${icon("chevron-up", 13)}</button>
              <button class="icon-btn sm" data-pl-down="${index}" aria-label="Nach unten" ${index === playlist.items.length - 1 ? "disabled" : ""}>${icon("chevron-down", 13)}</button>
              <button class="icon-btn sm" data-pl-remove="${index}" aria-label="Entfernen">${icon("x", 13)}</button>
            </span>
          </div>
        `).join("")}
      </div>
      <p class="tiny muted mt-16">Titel werden über YouTube, Radio-Streams oder lokal aus der Ablage abgespielt. Playlists enthalten nur Verweise.</p>
    ` : emptyState({
      iconName: "list-music",
      title: "Diese Playlist ist noch leer",
      text: "Füge Titel aus der Musik-Suche, den Mixes oder dem Radio hinzu.",
      actionLabel: "Musik entdecken",
      actionAttr: 'data-go="/musik"'
    })}
  `;
}

export async function mount(view, ctx) {
  const state = {
    tab: "discover",
    query: ctx.query.q || "",
    results: null,
    searchLoading: false,
    searchError: "",
    provider: "",
    searchId: 0,
    moodFilter: ctx.query.mood || "",
    radioCat: "Alle",
    visibleMixes: MIXES,
    visibleRadio: RADIO,
    localFiles: [],
    localLoading: true,
    playlistId: ctx.params.id || ""
  };
  let alive = true;

  const loadLocal = async () => {
    try {
      const usage = await fileUsage();
      if (!alive) return;
      state.localFiles = usage.files.filter((f) => f.kind === "audio");
    } catch {
      state.localFiles = [];
    }
    state.localLoading = false;
    if (!state.playlistId) renderBody();
  };

  const renderBody = () => {
    const body = $("#music-body", view);
    if (!body) return;
    if (state.query) body.innerHTML = searchHtml(state);
    else if (state.tab === "playlists") body.innerHTML = playlistsHtml();
    else if (state.tab === "radio") body.innerHTML = radioHtml(state);
    else if (state.tab === "local") body.innerHTML = localHtml(state);
    else body.innerHTML = discoverHtml(state);
    const provider = $("#provider-slot", view);
    if (provider) provider.innerHTML = state.provider ? providerBadge(state.provider, true) : "";
  };

  const renderMusicPage = () => {
    view.innerHTML = musicShell(state);
    renderBody();
  };

  const renderPlaylistPage = () => {
    view.innerHTML = playlistPage(state);
  };

  const runSearch = async (query, force = false) => {
    const q = String(query || "").trim();
    if (!q) return;
    if (youtubeId(q)) {
      try {
        const meta = await resolveYouTubeLink(q);
        const track = {
          type: "youtube",
          videoId: meta.videoId,
          title: meta.title,
          artist: meta.channel,
          thumb: meta.thumb,
          duration: 0,
          audioOnly: true
        };
        Player.play(track);
        toast("YouTube-Link wird abgespielt.", "success");
      } catch (error) {
        toast(error.message, "error");
      }
      return;
    }
    state.query = q;
    const input = $("#music-q", view);
    if (input && input.value !== q) input.value = q;
    state.tab = "discover";
    view.querySelectorAll("[data-tab]").forEach((el) => {
      el.classList.toggle("active", el.dataset.tab === "discover");
      el.setAttribute("aria-selected", String(el.dataset.tab === "discover"));
    });
    state.searchLoading = true;
    state.searchError = "";
    state.results = null;
    state.provider = "";
    const requestId = ++state.searchId;
    renderBody();
    try {
      const res = await searchYouTube(q, { music: true, limit: 24, force });
      if (!alive || requestId !== state.searchId) return;
      state.results = res.items;
      state.provider = res.provider;
      state.searchLoading = false;
      renderBody();
    } catch (error) {
      if (!alive || requestId !== state.searchId) return;
      state.searchLoading = false;
      state.searchError = error?.message || "Unbekannter Fehler";
      state.results = null;
      renderBody();
    }
  };

  const openCreatePlaylist = () => {
    const body = `
      <div class="field"><label for="pl-name">Name</label><input class="input" id="pl-name" maxlength="60" placeholder="z. B. Nachtfahrt"></div>
      <div class="field"><label for="pl-desc">Beschreibung <span class="muted">(optional)</span></label><textarea class="textarea" id="pl-desc" rows="3" maxlength="240" placeholder="Wofür ist diese Sammlung?"></textarea></div>
    `;
    const dialog = openModal({
      title: "Neue Playlist",
      subtitle: "Ohne Konto, nur auf diesem Gerät.",
      body,
      footer: `<button class="btn" data-cancel>Abbrechen</button><button class="btn btn-primary" data-save>${icon("plus", 14)} Anlegen</button>`
    });
    if (!dialog) return;
    const handler = (event) => {
      if (event.target.closest("[data-cancel]")) { dialog.close(); return; }
      if (!event.target.closest("[data-save]")) return;
      try {
        const pl = createPlaylist(dialog.querySelector("#pl-name").value, dialog.querySelector("#pl-desc").value);
        closeModal();
        toast("Playlist angelegt.", "success");
        navigate(`/musik/playlist/${pl.id}`);
      } catch (error) {
        toast(error.message, "warn");
      }
    };
    dialog.addEventListener("click", handler);
    dialog.addEventListener("close", () => dialog.removeEventListener("click", handler), { once: true });
  };

  const openEditPlaylist = () => {
    const playlist = getPlaylist(state.playlistId);
    if (!playlist) return;
    const body = `
      <div class="field"><label for="pl-name">Name</label><input class="input" id="pl-name" maxlength="60" value="${esc(playlist.name)}"></div>
      <div class="field"><label for="pl-desc">Beschreibung</label><textarea class="textarea" id="pl-desc" rows="3" maxlength="240">${esc(playlist.desc || "")}</textarea></div>
    `;
    const dialog = openModal({
      title: "Playlist bearbeiten",
      body,
      footer: `<button class="btn" data-cancel>Abbrechen</button><button class="btn btn-primary" data-save>Speichern</button>`
    });
    if (!dialog) return;
    const handler = (event) => {
      if (event.target.closest("[data-cancel]")) { dialog.close(); return; }
      if (!event.target.closest("[data-save]")) return;
      const name = dialog.querySelector("#pl-name").value.trim();
      if (!name) { toast("Bitte einen Namen eingeben.", "warn"); return; }
      updatePlaylist(state.playlistId, { name, desc: dialog.querySelector("#pl-desc").value.trim() });
      closeModal();
      renderPlaylistPage();
      toast("Playlist gespeichert.", "success");
    };
    dialog.addEventListener("click", handler);
    dialog.addEventListener("close", () => dialog.removeEventListener("click", handler), { once: true });
  };

  const openPasteLink = () => {
    const body = `
      <div class="field">
        <label for="yt-url">YouTube-Link</label>
        <input class="input" id="yt-url" placeholder="https://www.youtube.com/watch?v=…" autocomplete="off" spellcheck="false">
        <span class="help">Einzelne Videos, Musikvideos oder lange Mixes. Die Wiedergabe läuft im offiziellen YouTube-Player.</span>
      </div>
    `;
    const dialog = openModal({
      title: "Link abspielen",
      body,
      footer: `<button class="btn" data-cancel>Abbrechen</button><button class="btn btn-primary" data-play>${icon("play", 14)} Abspielen</button>`
    });
    if (!dialog) return;
    const handler = async (event) => {
      if (event.target.closest("[data-cancel]")) { dialog.close(); return; }
      const btn = event.target.closest("[data-play]");
      if (!btn) return;
      const input = dialog.querySelector("#yt-url");
      const value = input.value.trim();
      if (!value) { toast("Bitte einen Link einfügen.", "warn"); return; }
      btn.disabled = true;
      btn.innerHTML = `<span class="spinner" style="width:14px;height:14px"></span> Lade …`;
      try {
        const meta = await resolveYouTubeLink(value);
        const track = {
          type: "youtube",
          videoId: meta.videoId,
          title: meta.title,
          artist: meta.channel,
          thumb: meta.thumb,
          duration: 0,
          audioOnly: true
        };
        Player.play(track);
        closeModal();
        toast("Wiedergabe gestartet.", "success");
      } catch (error) {
        toast(error.message, "error");
        btn.disabled = false;
        btn.innerHTML = `${icon("play", 14)} Abspielen`;
      }
    };
    dialog.addEventListener("click", handler);
    dialog.addEventListener("close", () => dialog.removeEventListener("click", handler), { once: true });
  };

  const playMix = (index, queue = false) => {
    const mix = state.visibleMixes[index];
    if (!mix) return;
    if (queue) {
      Player.addToQueue(trackFromMix(mix));
      return;
    }
    Player.playQueue(state.visibleMixes.map(trackFromMix), index);
  };

  const playRadio = (index) => {
    const station = state.visibleRadio[index];
    if (!station) return;
    Player.play(trackFromRadio(station));
  };

  const playLocal = (index, queue = false) => {
    const file = state.localFiles[index];
    if (!file) return;
    const track = {
      type: "audio",
      fileId: file.id,
      title: file.name.replace(/\.[a-z0-9]{2,5}$/i, ""),
      artist: "Lokale Datei",
      duration: 0
    };
    if (queue) Player.addToQueue(track);
    else Player.play(track);
  };

  // ---------- Ereignisse ----------
  view.addEventListener("submit", (event) => {
    if (event.target.id !== "music-search-form") return;
    event.preventDefault();
    const value = $("#music-q", view)?.value.trim();
    if (!value) return;
    runSearch(value);
  });

  view.addEventListener("click", async (event) => {
    const tab = event.target.closest("[data-tab]")?.dataset.tab;
    if (tab) {
      state.tab = tab;
      if (tab !== "discover") {
        state.query = "";
        state.results = null;
        state.searchError = "";
        state.provider = "";
        const input = $("#music-q", view);
        if (input) input.value = "";
      }
      view.querySelectorAll("[data-tab]").forEach((el) => {
        el.classList.toggle("active", el.dataset.tab === tab);
        el.setAttribute("aria-selected", String(el.dataset.tab === tab));
      });
      renderBody();
      return;
    }

    if (event.target.closest("[data-clear-search]")) {
      state.query = "";
      state.results = null;
      state.searchError = "";
      state.provider = "";
      state.searchId += 1;
      const input = $("#music-q", view);
      if (input) input.value = "";
      renderBody();
      return;
    }
    if (event.target.closest("[data-retry-search]")) { runSearch(state.query, true); return; }
    if (event.target.closest("[data-focus-search]")) {
      $("#music-q", view)?.focus();
      return;
    }
    if (event.target.closest("[data-create-playlist]")) { openCreatePlaylist(); return; }
    if (event.target.closest("[data-paste-link]")) { openPasteLink(); return; }
    if (event.target.closest("[data-random-mix]")) {
      const idx = Math.floor(Math.random() * MIXES.length);
      Player.playQueue(MIXES.map(trackFromMix), idx);
      return;
    }

    const mood = event.target.closest("[data-mood-filter]")?.dataset.moodFilter;
    if (mood) {
      state.moodFilter = state.moodFilter === mood ? "" : mood;
      renderBody();
      return;
    }
    if (event.target.closest("[data-clear-mood]")) { state.moodFilter = ""; renderBody(); return; }

    const playMixBtn = event.target.closest("[data-play-mix]");
    if (playMixBtn) { playMix(Number(playMixBtn.dataset.playMix)); return; }
    const queueMixBtn = event.target.closest("[data-queue-mix]");
    if (queueMixBtn) { playMix(Number(queueMixBtn.dataset.queueMix), true); return; }
    const saveMixBtn = event.target.closest("[data-save-mix]");
    if (saveMixBtn) {
      const mix = state.visibleMixes[Number(saveMixBtn.dataset.saveMix)];
      if (mix && saveTrack(trackFromMix(mix))) {
        saveMixBtn.classList.add("active");
        saveMixBtn.innerHTML = icon("bookmark", 13);
      }
      return;
    }
    const listMixBtn = event.target.closest("[data-list-mix]");
    if (listMixBtn) {
      const mix = state.visibleMixes[Number(listMixBtn.dataset.listMix)];
      if (mix) addToPlaylistDialog(trackFromMix(mix));
      return;
    }

    const resultPlay = event.target.closest("[data-play-result]");
    if (resultPlay) {
      const index = Number(resultPlay.dataset.playResult);
      const item = state.results?.[index];
      if (item) {
        const queue = state.results.map((x) => trackFromSearch(x, true));
        Player.playQueue(queue, index);
      }
      return;
    }
    const resultQueue = event.target.closest("[data-queue-result]");
    if (resultQueue) {
      const item = state.results?.[Number(resultQueue.dataset.queueResult)];
      if (item) Player.addToQueue(trackFromSearch(item, true));
      return;
    }
    const resultSave = event.target.closest("[data-save-result]");
    if (resultSave) {
      const item = state.results?.[Number(resultSave.dataset.saveResult)];
      if (item && saveTrack(trackFromSearch(item, true))) {
        resultSave.classList.add("active");
        resultSave.innerHTML = icon("bookmark", 13);
      }
      return;
    }
    const resultList = event.target.closest("[data-list-result]");
    if (resultList) {
      const item = state.results?.[Number(resultList.dataset.listResult)];
      if (item) addToPlaylistDialog(trackFromSearch(item, true));
      return;
    }

    const radioCat = event.target.closest("[data-radio-cat]")?.dataset.radioCat;
    if (radioCat) { state.radioCat = radioCat; renderBody(); return; }
    const radioPlay = event.target.closest("[data-radio-play]");
    if (radioPlay) { playRadio(Number(radioPlay.dataset.radioPlay)); return; }

    const localPlay = event.target.closest("[data-play-local]");
    if (localPlay) { playLocal(Number(localPlay.dataset.playLocal)); return; }
    const localQueue = event.target.closest("[data-queue-local]");
    if (localQueue) { playLocal(Number(localQueue.dataset.queueLocal), true); return; }

    // Playlist-Seite
    if (event.target.closest("[data-pl-play]")) {
      const pl = getPlaylist(state.playlistId);
      if (pl?.items.length) Player.playQueue(pl.items, 0);
      return;
    }
    if (event.target.closest("[data-pl-shuffle]")) {
      const pl = getPlaylist(state.playlistId);
      if (pl?.items.length) Player.playQueue(pl.items, 0, { shuffle: true });
      return;
    }
    if (event.target.closest("[data-pl-edit]")) { openEditPlaylist(); return; }
    if (event.target.closest("[data-pl-delete]")) {
      const pl = getPlaylist(state.playlistId);
      if (!pl) return;
      const ok = await confirmDialog({
        title: "Playlist löschen?",
        message: `»${pl.name}« wird entfernt. Die enthaltenen Titel und die Musik selbst bleiben unberührt.`,
        confirmText: "Löschen",
        danger: true
      });
      if (ok) {
        deletePlaylist(state.playlistId);
        toast("Playlist gelöscht.", "success");
        navigate("/musik");
      }
      return;
    }
    if (event.target.closest("[data-pl-add-current]")) {
      const current = Player.current();
      if (!current) { toast("Es läuft gerade kein Titel.", "info"); return; }
      const ok = addToPlaylist(state.playlistId, current);
      toast(ok ? "Aktueller Titel hinzugefügt." : "Titel ist bereits enthalten.", ok ? "success" : "info");
      renderPlaylistPage();
      return;
    }
    const plItem = event.target.closest("[data-pl-item]");
    if (plItem) {
      const pl = getPlaylist(state.playlistId);
      if (pl?.items.length) Player.playQueue(pl.items, Number(plItem.dataset.plItem));
      return;
    }
    const plRemove = event.target.closest("[data-pl-remove]");
    if (plRemove) {
      removeFromPlaylist(state.playlistId, Number(plRemove.dataset.plRemove));
      renderPlaylistPage();
      toast("Titel entfernt.", "info");
      return;
    }
    const plUp = event.target.closest("[data-pl-up]");
    const plDown = event.target.closest("[data-pl-down]");
    if (plUp || plDown) {
      const pl = getPlaylist(state.playlistId);
      if (!pl) return;
      const index = Number((plUp || plDown).dataset[plUp ? "plUp" : "plDown"]);
      const target = plUp ? index - 1 : index + 1;
      if (target < 0 || target >= pl.items.length) return;
      const items = [...pl.items];
      [items[index], items[target]] = [items[target], items[index]];
      updatePlaylist(state.playlistId, { items });
      renderPlaylistPage();
    }
  });

  // ---------- Start ----------
  if (state.playlistId) {
    renderPlaylistPage();
  } else {
    renderMusicPage();
    if (state.query) {
      runSearch(state.query);
    }
  }
  loadLocal();

  return () => {
    alive = false;
  };
}
