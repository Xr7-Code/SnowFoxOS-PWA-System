// Mediathek: Gespeichertes, Verlauf, Playlists, lokale Dateien und Statistik.

import { $, esc, fmtBytes, fmtDate, fmtTime, relTime } from "../core/util.js";
import { icon } from "../core/icons.js";
import { Store } from "../core/store.js";
import { Player } from "../core/player.js";
import { fileUsage } from "../core/db.js";
import { exportBackup, backupAgeText } from "../core/backup.js";
import { pageHead, sectionHead, emptyState, loadingRow, toast, confirmDialog } from "../core/ui.js";
import { getPlaylists, playlistDuration } from "../core/playlists.js";
import { playlistCard } from "./helpers.js";

function trackOf(item) {
  return item?.track || item;
}

function savedCard(item, index) {
  const track = trackOf(item);
  const kindLabel = item.kind === "music" ? "Musik" : item.kind === "video" ? "Video" : item.kind === "radio" ? "Radio" : "Lokal";
  return `
    <div class="media-card">
      <div class="media-cover">
        ${track.thumb ? `<img src="${esc(track.thumb)}" alt="" loading="lazy">` : `<div style="width:100%;height:100%;display:grid;place-items:center;color:var(--accent-text)">${icon(track.type === "radio" ? "radio" : "music", 28)}</div>`}
        ${track.duration ? `<span class="duration">${fmtTime(track.duration)}</span>` : ""}
        <span class="media-badge" style="position:absolute;top:8px;left:8px;background:var(--bg)">${kindLabel}</span>
        <button class="corner-btn" data-remove-saved="${index}" aria-label="Aus Mediathek entfernen" title="Entfernen">${icon("x", 13)}</button>
        <button class="play-badge" data-play-saved="${index}" aria-label="Abspielen">${icon("play", 13)}</button>
      </div>
      <button class="media-title clamp-2" data-play-saved="${index}" style="border:0;background:none;color:inherit;text-align:left;padding:0">${esc(track.title)}</button>
      <div class="media-meta">${esc(track.artist || track.channel || "")} · ${fmtDate(item.savedAt)}</div>
      <div class="row wrap" style="gap:4px">
        <button class="btn btn-sm" data-play-saved="${index}">${icon("play", 12)} Abspielen</button>
        <button class="btn btn-sm" data-queue-saved="${index}" title="Zur Warteschlange">${icon("plus", 12)}</button>
      </div>
    </div>
  `;
}

function savedList(state) {
  const items = state.saved.filter((x) => state.savedFilter === "Alle" || x.kind === state.savedFilter);
  return `
    <div class="row wrap mb-16" style="gap:8px">
      <div class="chips">${["Alle", "Musik", "Video", "Radio", "Lokal"].map((kind) => `<button class="chip ${state.savedFilter === kind ? "active" : ""}" data-saved-filter="${kind}">${kind}</button>`).join("")}</div>
      <span class="tiny muted" style="margin-left:auto">${items.length} gespeichert</span>
    </div>
    ${items.length ? `<div class="media-grid">${items.map((item, index) => savedCard(item, index)).join("")}</div>` : emptyState({
      iconName: "bookmark",
      title: "Noch nichts gespeichert",
      text: "Merke dir Videos, Mixes oder Radiosender mit dem Lesezeichen-Symbol. Sie erscheinen hier.",
      actionLabel: "Musik entdecken",
      actionAttr: 'data-go="/musik"'
    })}
  `;
}

function historyList(state) {
  if (!state.history.length) {
    return emptyState({ iconName: "clock", title: "Kein Verlauf", text: "Sobald du etwas abspielst, erscheint es hier – nur auf diesem Gerät." });
  }
  return `
    <div class="list">
      ${state.history.map((track, index) => `
        <div class="list-row">
          ${track.thumb ? `<img class="list-thumb" src="${esc(track.thumb)}" alt="" loading="lazy">` : `<span class="list-thumb square" style="display:grid;place-items:center;color:var(--accent-text)">${icon(track.type === "radio" ? "radio" : "music", 15)}</span>`}
          <span class="list-main">
            <span class="list-title">${esc(track.title)}</span>
            <span class="list-sub">${esc(track.artist || "")} · ${relTime(track.playedAt)}</span>
          </span>
          <span class="list-side">
            <button class="icon-btn sm" data-play-history="${index}" aria-label="Abspielen">${icon("play", 14)}</button>
            <button class="icon-btn sm" data-remove-history="${index}" aria-label="Aus Verlauf entfernen">${icon("x", 13)}</button>
          </span>
        </div>
      `).join("")}
    </div>
    <div class="row mt-16"><button class="btn btn-sm btn-danger" data-clear-history>${icon("trash-2", 13)} Verlauf leeren</button></div>
  `;
}

function overview(state) {
  const focusMin = (Store.get("focus").sessions || []).filter((s) => s.mode === "focus").reduce((sum, s) => sum + (Number(s.minutes) || 0), 0);
  const tasks = Store.get("tasks").tasks || [];
  const doneTasks = tasks.filter((t) => t.done).length;
  const notes = Store.get("notes").items || [];
  const articles = Store.get("reader").items || [];
  const stats = Store.get("stats");
  return `
    <div class="library-stats">
      <div class="library-stat"><strong>${state.saved.length}</strong><span>Gespeichert</span></div>
      <div class="library-stat"><strong>${state.playlists.length}</strong><span>Playlists</span></div>
      <div class="library-stat"><strong>${state.history.length}</strong><span>Im Verlauf</span></div>
      <div class="library-stat"><strong>${notes.length}</strong><span>Notizen</span></div>
      <div class="library-stat"><strong>${doneTasks}</strong><span>Aufgaben erledigt</span></div>
      <div class="library-stat"><strong>${Math.round(focusMin)}</strong><span>Fokus-Minuten</span></div>
      <div class="library-stat"><strong>${articles.length}</strong><span>Artikel</span></div>
      <div class="library-stat"><strong>${state.files.length}</strong><span>Dateien</span></div>
    </div>

    ${sectionHead("Weiterhören", state.history.length ? `<a class="link-btn" href="#/mediathek?tab=verlauf">Alles</a>` : "", "clock")}
    ${state.history.length ? `<div class="list">${state.history.slice(0, 4).map((track, index) => `
      <div class="list-row">
        ${track.thumb ? `<img class="list-thumb" src="${esc(track.thumb)}" alt="" loading="lazy">` : `<span class="list-thumb square" style="display:grid;place-items:center;color:var(--accent-text)">${icon("music", 15)}</span>`}
        <span class="list-main"><span class="list-title">${esc(track.title)}</span><span class="list-sub">${esc(track.artist || "")}</span></span>
        <span class="list-side"><button class="icon-btn sm" data-play-history="${index}" aria-label="Abspielen">${icon("play", 14)}</button></span>
      </div>
    `).join("")}</div>` : `<p class="muted small">Noch nichts gehört.</p>`}

    ${sectionHead("Zuletzt gespeichert", state.saved.length ? `<a class="link-btn" href="#/mediathek?tab=gespeichert">Alles</a>` : "", "bookmark")}
    ${state.saved.length ? `<div class="media-grid">${state.saved.slice(0, 4).map((item, index) => savedCard(item, index)).join("")}</div>` : `<p class="muted small">Noch nichts gespeichert.</p>`}

    ${sectionHead("Playlists", `<a class="link-btn" href="#/mediathek?tab=playlists">Verwalten</a>`, "list-music")}
    ${state.playlists.length ? `<div class="playlist-grid">${state.playlists.slice(0, 4).map((p) => playlistCard({ ...p, duration: playlistDuration(p) })).join("")}</div>` : `<p class="muted small">Noch keine Playlists. <a href="#/musik">Jetzt eine anlegen.</a></p>`}

    ${sectionHead("Sicherung", "", "database")}
    <div class="card">
      <div class="row-between wrap" style="gap:12px">
        <div>
          <div class="card-title">Deine Daten bleiben bei dir</div>
          <p class="small muted" style="margin-top:4px">Backup ${esc(backupAgeText(stats.lastBackup))} · ${fmtBytes(Store.totalSize())} in localStorage · ${fmtBytes(state.files.reduce((s, f) => s + (f.size || 0), 0))} in Dateien</p>
        </div>
        <div class="row wrap" style="gap:6px">
          <button class="btn btn-primary" data-backup-now>${icon("download", 14)} Backup erstellen</button>
          <a class="btn" href="#/einstellungen?section=daten">${icon("settings", 14)} Daten verwalten</a>
        </div>
      </div>
    </div>
  `;
}

function localFiles(state) {
  if (state.filesLoading) return loadingRow("Dateien werden gelesen …");
  if (!state.files.length) {
    return emptyState({
      iconName: "hard-drive",
      title: "Keine lokalen Dateien",
      text: "Bilder, Audios, Videos und Dokumente lassen sich in der Ablage speichern und offline öffnen.",
      actionLabel: "Zur Ablage",
      actionAttr: 'data-go="/ablage"'
    });
  }
  return `
    ${sectionHead("Dateien in der Ablage", `<a class="link-btn" href="#/ablage">Verwalten</a>`, "hard-drive")}
    <div class="list">
      ${state.files.map((file, index) => `
        <div class="list-row">
          <span class="file-icon">${icon(file.kind === "video" ? "file-video" : file.kind === "audio" ? "file-audio" : file.kind === "image" ? "image" : "file", 16)}</span>
          <span class="list-main">
            <span class="list-title">${esc(file.name)}</span>
            <span class="list-sub">${fmtBytes(file.size)} · ${fmtDate(file.createdAt)}</span>
          </span>
          <span class="list-side">
            ${file.kind === "audio" || file.kind === "video" ? `<button class="icon-btn sm" data-play-file="${index}" aria-label="Abspielen">${icon("play", 14)}</button>` : ""}
            <a class="icon-btn sm" href="#/ablage" aria-label="In Ablage öffnen">${icon("folder-open", 14)}</a>
          </span>
        </div>
      `).join("")}
    </div>
  `;
}

export async function mount(view, ctx) {
  const state = {
    tab: ctx.query.tab || "ueberblick",
    savedFilter: "Alle",
    saved: Store.get("library").saved || [],
    history: Store.get("library").history || [],
    playlists: getPlaylists(),
    files: [],
    filesLoading: true
  };
  let alive = true;

  const refresh = () => {
    const library = Store.get("library");
    state.saved = library.saved || [];
    state.history = library.history || [];
    state.playlists = getPlaylists();
  };

  const bodyHtml = () => {
    if (state.tab === "gespeichert") return savedList(state);
    if (state.tab === "verlauf") return historyList(state);
    if (state.tab === "playlists") {
      return `
        ${sectionHead("Deine Playlists", `<a class="btn btn-sm" href="#/musik">${icon("plus", 13)} In Musik anlegen</a>`, "list-music")}
        ${state.playlists.length ? `<div class="playlist-grid">${state.playlists.map((p) => playlistCard({ ...p, duration: playlistDuration(p) })).join("")}</div>` : emptyState({
          iconName: "list-music",
          title: "Noch keine Playlist",
          text: "Playlists sammeln Musik und Videos – ohne Konto.",
          actionLabel: "Musik öffnen",
          actionAttr: 'data-go="/musik"'
        })}
      `;
    }
    if (state.tab === "lokal") return localFiles(state);
    return overview(state);
  };

  const render = () => {
    refresh();
    view.innerHTML = `
      ${pageHead({
        kicker: "Sammlung",
        title: "Mediathek",
        desc: "Gespeicherte Videos, Musik, Playlists, Verlauf und lokale Dateien an einem Ort. Nichts davon verlässt dieses Gerät.",
        actions: `<button class="btn" data-backup-now>${icon("download", 14)} Backup</button><a class="btn" href="#/ablage">${icon("vault", 14)} Ablage</a>`
      })}
      <div class="tabs" role="tablist">
        ${[["ueberblick", "Überblick"], ["gespeichert", `Gespeichert (${state.saved.length})`], ["verlauf", `Verlauf (${state.history.length})`], ["playlists", `Playlists (${state.playlists.length})`], ["lokal", "Lokal"]].map(([id, label]) => `
          <button class="tab ${state.tab === id ? "active" : ""}" data-lib-tab="${id}" role="tab" aria-selected="${state.tab === id}">${esc(label)}</button>
        `).join("")}
      </div>
      <div id="library-body" class="mt-16">${bodyHtml()}</div>
    `;
  };

  const renderBody = () => {
    const body = $("#library-body", view);
    if (body) body.innerHTML = bodyHtml();
  };

  const loadFiles = async () => {
    try {
      const usage = await fileUsage();
      if (!alive) return;
      state.files = usage.files;
    } catch {
      state.files = [];
    }
    state.filesLoading = false;
    renderBody();
  };

  const playSaved = (index) => {
    const items = state.saved.filter((x) => state.savedFilter === "Alle" || x.kind === state.savedFilter);
    const item = items[index];
    if (!item) return;
    Player.play(item.track);
  };

  const playHistory = (index) => {
    const track = state.history[index];
    if (track) Player.play(track);
  };

  const playFile = (index) => {
    const file = state.files[index];
    if (!file) return;
    Player.play({
      type: file.kind === "video" ? "video" : "audio",
      fileId: file.id,
      title: file.name.replace(/\.[a-z0-9]{2,5}$/i, ""),
      artist: "Lokale Datei",
      duration: 0
    });
  };

  render();
  loadFiles();

  view.addEventListener("click", async (event) => {
    const tab = event.target.closest("[data-lib-tab]")?.dataset.libTab;
    if (tab) { state.tab = tab; render(); if (state.tab === "lokal") loadFiles(); return; }

    if (event.target.closest("[data-backup-now]")) {
      exportBackup();
      toast("Backup wurde erstellt.", "success");
      render();
      return;
    }
    const filter = event.target.closest("[data-saved-filter]")?.dataset.savedFilter;
    if (filter) { state.savedFilter = filter; renderBody(); return; }

    const savedPlay = event.target.closest("[data-play-saved]");
    if (savedPlay) { playSaved(Number(savedPlay.dataset.playSaved)); return; }
    const savedQueue = event.target.closest("[data-queue-saved]");
    if (savedQueue) {
      const items = state.saved.filter((x) => state.savedFilter === "Alle" || x.kind === state.savedFilter);
      const item = items[Number(savedQueue.dataset.queueSaved)];
      if (item) Player.addToQueue(item.track);
      return;
    }
    const savedRemove = event.target.closest("[data-remove-saved]");
    if (savedRemove) {
      const items = state.saved.filter((x) => state.savedFilter === "Alle" || x.kind === state.savedFilter);
      const item = items[Number(savedRemove.dataset.removeSaved)];
      if (!item) return;
      Store.update("library", (data) => ({ ...data, saved: data.saved.filter((x) => x.id !== item.id) }));
      toast("Aus der Mediathek entfernt.", "info");
      render();
      return;
    }

    const historyPlay = event.target.closest("[data-play-history]");
    if (historyPlay) { playHistory(Number(historyPlay.dataset.playHistory)); return; }
    const historyRemove = event.target.closest("[data-remove-history]");
    if (historyRemove) {
      const index = Number(historyRemove.dataset.removeHistory);
      Store.update("library", (data) => ({ ...data, history: data.history.filter((_, i) => i !== index) }));
      render();
      return;
    }
    if (event.target.closest("[data-clear-history]")) {
      const ok = await confirmDialog({ title: "Verlauf leeren?", message: "Der Hörverlauf wird entfernt. Gespeicherte Titel bleiben erhalten.", confirmText: "Leeren", danger: true });
      if (ok) {
        Store.update("library", (data) => ({ ...data, history: [] }));
        toast("Verlauf geleert.", "success");
        render();
      }
      return;
    }

    const filePlay = event.target.closest("[data-play-file]");
    if (filePlay) { playFile(Number(filePlay.dataset.playFile)); return; }
  });

  return () => { alive = false; };
}
