// Videos: kuratierte Kanäle, handverlesene Videos, Live-Suche und Watch-Ansicht.

import { $, esc, fmtDate, fmtViews, fmtTime, navigate, truncate, youtubeId, copyText, relTime } from "../core/util.js";
import { icon } from "../core/icons.js";
import { Player } from "../core/player.js";
import { searchYouTube, resolveYouTubeLink } from "../core/yt.js";
import { pageHead, sectionHead, emptyState, loadingRow, skeletonMedia, toast, openModal, closeModal, providerBadge } from "../core/ui.js";
import { CURATED_VIDEOS } from "../../data/videos.js";
import { CHANNELS as CHANNEL_DATA, VIDEO_CATEGORIES } from "../../data/channels.js";
import { trackFromVideo, trackFromSearch, isSavedTrack, saveTrack, addToPlaylistDialog } from "./helpers.js";

const channelById = new Map(CHANNEL_DATA.map((c) => [c.ytId, c]));
const videoById = new Map(CURATED_VIDEOS.map((v) => [v.id, v]));

function curatedVideoCard(video, index, state) {
  const track = trackFromVideo(video, false);
  return `
    <div class="media-card">
      <div class="media-cover">
        <img src="https://i.ytimg.com/vi/${esc(video.id)}/mqdefault.jpg" alt="" loading="lazy">
        <span class="media-badge" style="position:absolute;top:8px;left:8px;background:var(--bg)">${esc(video.category)}</span>
        <button class="corner-btn ${isSavedTrack(track) ? "active" : ""}" data-save-curated="${index}" aria-label="Video merken" title="Merken">${icon("bookmark", 13)}</button>
        <button class="play-badge" data-open-video="${index}" aria-label="Video öffnen">${icon("play", 13)}</button>
      </div>
      <button class="media-title clamp-2" data-open-video="${index}" style="border:0;background:none;color:inherit;text-align:left;padding:0">${esc(video.title)}</button>
      <div class="media-meta">${esc(video.channel)}${video.published ? ` · ${relTime(video.published)}` : ""}${video.lang === "de" ? " · DE" : " · EN"}</div>
      <div class="row wrap" style="gap:4px">
        <button class="btn btn-sm" data-open-video="${index}">${icon("play", 12)} Ansehen</button>
        <button class="btn btn-sm" data-queue-curated="${index}" title="Zur Warteschlange">${icon("plus", 12)}</button>
        <button class="btn btn-sm" data-list-curated="${index}" title="Zu Playlist">${icon("list-music", 12)}</button>
        <a class="btn btn-sm" href="https://www.youtube.com/watch?v=${esc(video.id)}" target="_blank" rel="noopener noreferrer" title="Auf YouTube">${icon("external-link", 12)}</a>
      </div>
    </div>
  `;
}

function channelCard(channel, index, attr = "data-channel") {
  return `
    <button class="channel-card" ${attr}="${index}">
      <div class="channel-top">
        <span class="channel-mono">${esc(channel.name.slice(0, 2).toUpperCase())}</span>
        <span class="grow">
          <span class="channel-name">${esc(channel.name)}</span>
          <span class="channel-cat">${esc(channel.category)} · ${channel.lang === "de" ? "Deutsch" : "Englisch"}</span>
        </span>
        ${icon("chevron-right", 15)}
      </div>
      <p class="channel-desc">${esc(channel.desc)}</p>
      <div class="channel-foot">
        <span class="badge">${esc(channel.handle || "YouTube")}</span>
        <span class="tiny muted">${CURATED_VIDEOS.filter((v) => v.channelId === channel.ytId).length} kuratiert</span>
      </div>
    </button>
  `;
}

function filtersHtml(state) {
  return `
    <div class="row wrap mb-12" style="gap:8px">
      <div class="chips">${VIDEO_CATEGORIES.map((cat) => `<button class="chip ${state.category === cat ? "active" : ""}" data-cat="${esc(cat)}">${esc(cat)}</button>`).join("")}</div>
      <div class="chips" style="margin-left:auto">
        ${[["all", "Alle Sprachen"], ["de", "Deutsch"], ["en", "English"]].map(([id, label]) => `<button class="chip ${state.lang === id ? "active" : ""}" data-lang="${id}">${label}</button>`).join("")}
      </div>
    </div>
  `;
}

function searchResultsHtml(state) {
  if (!state.query) return "";
  const local = state.filtered.slice(0, 12);
  return `
    ${sectionHead("In der Kuratierung", `<span class="tiny muted">${local.length} Treffer</span>`, "search")}
    ${local.length ? `<div class="media-grid">${local.map((v, i) => curatedVideoCard(v, i, state)).join("")}</div>` : `<p class="muted small">Keine kuratierten Treffer. Die Live-Suche unten sucht im ganzen Katalog.</p>`}
    ${sectionHead("Live auf YouTube", state.searchLoading ? `<span class="spinner" style="width:14px;height:14px"></span>` : (state.provider ? providerBadge(state.provider, true) : ""), "youtube")}
    ${state.searchLoading ? `${loadingRow("YouTube wird durchsucht …")}${skeletonMedia(6)}` : ""}
    ${!state.searchLoading && state.searchError ? `
      <div class="empty" style="min-height:160px">
        <div class="empty-icon">${icon("wifi-off", 22)}</div>
        <h3>Live-Suche nicht erreichbar</h3>
        <p>${esc(truncate(state.searchError, 220))}</p>
        <button class="btn" data-retry-video-search>${icon("refresh-cw", 13)} Erneut versuchen</button>
      </div>
    ` : ""}
    ${!state.searchLoading && state.results?.length ? `
      <div class="media-grid">${state.results.map((item, index) => resultCardVideo(item, index)).join("")}</div>
      <p class="tiny muted mt-12">Wiedergabe über den offiziellen YouTube-Player. Kein Download.</p>
    ` : ""}
    ${!state.searchLoading && state.results && !state.results.length && !state.searchError ? emptyState({ iconName: "search", title: "Keine Live-Treffer", text: "Versuche einen anderen Suchbegriff." }) : ""}
  `;
}

function resultCardVideo(item, index) {
  return `
    <div class="media-card">
      <div class="media-cover">
        <img src="${esc(item.thumb)}" alt="" loading="lazy">
        ${item.duration ? `<span class="duration">${fmtTime(item.duration)}</span>` : ""}
        <button class="corner-btn ${isSavedTrack(trackFromSearch(item, false)) ? "active" : ""}" data-save-remote="${index}" aria-label="Merken">${icon("bookmark", 13)}</button>
        <button class="play-badge" data-open-remote="${index}" aria-label="Video öffnen">${icon("play", 13)}</button>
      </div>
      <button class="media-title clamp-2" data-open-remote="${index}" style="border:0;background:none;color:inherit;text-align:left;padding:0">${esc(item.title)}</button>
      <div class="media-meta">${esc(item.channel)}${item.duration ? ` · ${fmtTime(item.duration)}` : ""}</div>
      <div class="row wrap" style="gap:4px">
        <button class="btn btn-sm" data-open-remote="${index}">${icon("play", 12)} Ansehen</button>
        <button class="btn btn-sm" data-queue-remote="${index}" title="Zur Warteschlange">${icon("plus", 12)}</button>
        <button class="btn btn-sm" data-list-remote="${index}" title="Zu Playlist">${icon("list-music", 12)}</button>
      </div>
    </div>
  `;
}

function videosBody(state) {
  const filtered = state.filtered.slice(0, state.limit);
  return `
    ${filtersHtml(state)}
    ${state.query ? searchResultsHtml(state) : ""}
    ${sectionHead(state.query ? "Kuratierte Videos" : "Handverlesen", `<span class="tiny muted">${state.filtered.length} Videos · ${state.category}</span>`, "film")}
    ${filtered.length ? `<div class="media-grid">${filtered.map((v, i) => curatedVideoCard(v, i, state)).join("")}</div>` : emptyState({
      iconName: "filter",
      title: "Keine Videos für diese Auswahl",
      text: "Ändere Kategorie, Sprache oder Suchbegriff.",
      actionLabel: "Filter zurücksetzen",
      actionAttr: "data-reset-video-filters"
    })}
    ${state.filtered.length > state.limit ? `<div class="row mt-16" style="justify-content:center"><button class="btn" data-more-videos>${icon("chevron-down", 13)} Mehr laden (${state.filtered.length - state.limit})</button></div>` : ""}
    ${!state.query ? `
      ${sectionHead("Kanäle, die bleiben", `<a class="link-btn" href="#/videos/kanaele">Alle ${CHANNEL_DATA.length} Kanäle</a>`, "users")}
      <div class="channel-grid">${CHANNEL_DATA.slice(0, 6).map((c, i) => channelCard(c, i, "data-channel-preview")).join("")}</div>
    ` : ""}
  `;
}

function videosShell(state) {
  return `
    ${pageHead({
      kicker: "Sehen",
      title: "Videos",
      desc: "Wissenschaft, Technik, Geschichte, Design und Handwerk – ohne Algorithmus-Rauschen. Suche bei Bedarf live auf YouTube.",
      actions: `<a class="btn" href="#/videos/kanaele">${icon("users", 14)} Kanäle</a><button class="btn" data-random-video>${icon("shuffle", 14)} Zufall</button><button class="btn" data-paste-video>${icon("link", 14)} Link</button>`
    })}
    <form class="media-toolbar" id="video-search-form">
      <div class="search-box">
        ${icon("search", 15)}
        <input class="input" id="video-q" name="q" placeholder="Themen, Kanäle oder YouTube-Link …" value="${esc(state.query)}" autocomplete="off" spellcheck="false">
        ${state.query ? `<button type="button" class="icon-btn sm clear-search" data-clear-video-search aria-label="Suche löschen">${icon("x", 13)}</button>` : ""}
      </div>
      <button class="btn" type="submit">${icon("search", 13)} Suchen</button>
      <span id="video-provider">${state.provider ? providerBadge(state.provider, true) : ""}</span>
      <span class="tiny muted" style="margin-left:auto">${icon("info", 12)} offizieller YouTube-Player</span>
    </form>
    <div id="videos-body">${videosBody(state)}</div>
  `;
}

function channelsShell(state) {
  return `
    ${pageHead({
      kicker: "Kuratierung",
      title: "Kanäle",
      desc: "Kein Brainrot, keine Reizüberflutung: eine handverlesene Liste von Kanälen, die Inhalte mit Substanz machen.",
      actions: `<a class="btn" href="#/videos">${icon("arrow-left", 14)} Videos</a>`
    })}
    <form class="media-toolbar" id="channel-search-form">
      <div class="search-box">
        ${icon("search", 15)}
        <input class="input" id="channel-q" name="q" placeholder="Kanal, Thema oder Kategorie …" value="${esc(state.channelQuery)}" autocomplete="off" spellcheck="false">
        ${state.channelQuery ? `<button type="button" class="icon-btn sm clear-search" data-clear-channel-search aria-label="Suche löschen">${icon("x", 13)}</button>` : ""}
      </div>
      <button class="btn" type="submit">${icon("search", 13)} Filtern</button>
    </form>
    <div class="row wrap mb-12" style="gap:8px">
      <div class="chips">${VIDEO_CATEGORIES.map((cat) => `<button class="chip ${state.channelCat === cat ? "active" : ""}" data-channel-cat="${esc(cat)}">${esc(cat)}</button>`).join("")}</div>
      <div class="chips" style="margin-left:auto">
        ${[["all", "Alle"], ["de", "Deutsch"], ["en", "English"]].map(([id, label]) => `<button class="chip ${state.channelLang === id ? "active" : ""}" data-channel-lang="${id}">${label}</button>`).join("")}
      </div>
    </div>
    <div id="channels-body"></div>
  `;
}

function channelsBody(state) {
  const channels = state.visibleChannels;
  return `
    <div class="row-between mb-12">
      <span class="section-title">${icon("users", 14)} ${channels.length} Kanäle</span>
      <span class="tiny muted">${state.channelCat} · ${state.channelLang === "all" ? "alle Sprachen" : state.channelLang === "de" ? "Deutsch" : "Englisch"}</span>
    </div>
    ${channels.length ? `<div class="channel-grid">${channels.map((c, i) => channelCard(c, i)).join("")}</div>` : emptyState({ iconName: "search", title: "Kein Kanal gefunden", text: "Ändere den Filter oder suche nach einem anderen Thema." })}
  `;
}

function watchPage(state) {
  const video = state.video;
  const current = Player.current();
  const isCurrent = current?.type === "youtube" && current.videoId === video.id;
  const playing = isCurrent && Player.getState().playing;
  const channel = channelById.get(video.channelId);
  const related = state.related;
  return `
    <div class="reading-head">
      <a class="btn btn-sm" href="#/videos">${icon("arrow-left", 13)} Videos</a>
      <span class="tiny muted">${esc(video.category || "YouTube")}</span>
    </div>
    <div class="watch-layout">
      <div>
        <div class="watch-stage" style="position:relative">
          <img src="https://i.ytimg.com/vi/${esc(video.id)}/hqdefault.jpg" alt="" style="width:100%;height:100%;object-fit:cover">
          <button class="watch-poster-btn" data-watch-play aria-label="${playing ? "Player öffnen" : "Video abspielen"}">
            <span class="watch-poster-play">${icon(playing ? "pause" : "play", 26)}</span>
            <span>${playing ? "Player öffnen" : isCurrent ? "Weiter abspielen" : "Im Player abspielen"}</span>
          </button>
        </div>
        <div class="watch-meta">
          <h1>${esc(video.title)}</h1>
          <div class="wm-sub">${esc(video.channel)}${video.published ? ` · ${fmtDate(video.published)}` : ""}${video.views ? ` · ${fmtViews(video.views)}` : ""}${video.lang ? ` · ${video.lang === "de" ? "Deutsch" : "Englisch"}` : ""}</div>
          <div class="wm-actions">
            <button class="btn btn-primary" data-watch-play>${icon(playing ? "pause" : "play", 14)} ${playing ? "Player öffnen" : "Abspielen"}</button>
            <button class="btn" data-watch-queue>${icon("plus", 14)} Warteschlange</button>
            <button class="btn" data-watch-save>${icon("bookmark", 14)} Merken</button>
            <button class="btn" data-watch-list>${icon("list-music", 14)} Playlist</button>
            <button class="btn" data-watch-copy>${icon("copy", 14)} Link</button>
            <a class="btn" href="https://www.youtube.com/watch?v=${esc(video.id)}" target="_blank" rel="noopener noreferrer">${icon("external-link", 14)} YouTube</a>
          </div>
          <p class="wm-desc">${esc(video.description || `Ein kuratiertes Video von ${video.channel}. SnowFox öffnet die Wiedergabe im offiziellen YouTube-Player – ohne Download und ohne Extraktion.`)}</p>
          ${channel ? `<div class="card card-flat mt-16" style="display:flex;gap:12px;align-items:flex-start">
            <span class="channel-mono">${esc(channel.name.slice(0, 2).toUpperCase())}</span>
            <div class="grow">
              <div class="card-title">${esc(channel.name)}</div>
              <p class="small muted" style="margin-top:3px">${esc(channel.desc)}</p>
            </div>
            <a class="btn btn-sm" href="https://www.youtube.com/${esc(channel.handle || "")}" target="_blank" rel="noopener noreferrer">${icon("external-link", 12)} Kanal</a>
          </div>` : ""}
        </div>
      </div>
      <aside>
        ${sectionHead("Weiter schauen", "", "film")}
        <div class="col" style="gap:8px">
          ${related.length ? related.map((v, i) => `
            <button class="list-row" data-related="${i}" style="border:1px solid var(--line);border-radius:8px;padding:7px">
              <img class="list-thumb" src="https://i.ytimg.com/vi/${esc(v.id)}/mqdefault.jpg" alt="" loading="lazy">
              <span class="list-main">
                <span class="list-title" style="white-space:normal;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical">${esc(v.title)}</span>
                <span class="list-sub">${esc(v.channel)}</span>
              </span>
            </button>
          `).join("") : `<p class="muted small">Keine weiteren Videos gefunden.</p>`}
        </div>
      </aside>
    </div>
  `;
}

export async function mount(view, ctx) {
  const isChannels = ctx.path === "/videos/kanaele";
  const isWatch = Boolean(ctx.params.id);
  const state = {
    category: "Alle",
    lang: "all",
    query: ctx.query.q || "",
    limit: 24,
    results: null,
    searchLoading: false,
    searchError: "",
    provider: "",
    searchId: 0,
    filtered: [],
    visibleChannels: [],
    channelQuery: "",
    channelCat: "Alle",
    channelLang: "all",
    video: null,
    related: []
  };
  let alive = true;
  let unsubPlayer = null;

  const applyFilters = () => {
    let list = [...CURATED_VIDEOS];
    if (state.category !== "Alle") list = list.filter((v) => v.category === state.category);
    if (state.lang !== "all") list = list.filter((v) => v.lang === state.lang);
    if (state.query) {
      const q = state.query.toLowerCase();
      list = list.filter((v) => `${v.title} ${v.channel} ${v.category}`.toLowerCase().includes(q));
    }
    list.sort((a, b) => String(b.published).localeCompare(String(a.published)));
    state.filtered = list;
  };

  const applyChannelFilters = () => {
    let list = [...CHANNEL_DATA];
    if (state.channelCat !== "Alle") list = list.filter((c) => c.category === state.channelCat);
    if (state.channelLang !== "all") list = list.filter((c) => c.lang === state.channelLang);
    if (state.channelQuery) {
      const q = state.channelQuery.toLowerCase();
      list = list.filter((c) => `${c.name} ${c.desc} ${c.category} ${c.handle}`.toLowerCase().includes(q));
    }
    state.visibleChannels = list;
  };

  const renderVideosBody = () => {
    applyFilters();
    const body = $("#videos-body", view);
    if (body) body.innerHTML = videosBody(state);
    const provider = $("#video-provider", view);
    if (provider) provider.innerHTML = state.provider ? providerBadge(state.provider, true) : "";
  };

  const renderChannelsBody = () => {
    applyChannelFilters();
    const body = $("#channels-body", view);
    if (body) body.innerHTML = channelsBody(state);
  };

  const renderWatch = () => {
    view.innerHTML = watchPage(state);
  };

  const runSearch = async (query, force = false) => {
    const q = String(query || "").trim();
    if (!q) return;
    if (youtubeId(q)) {
      navigate(`/videos/watch/${encodeURIComponent(q)}`);
      return;
    }
    state.query = q;
    state.limit = 24;
    const input = $("#video-q", view);
    if (input && input.value !== q) input.value = q;
    state.searchLoading = true;
    state.searchError = "";
    state.results = null;
    state.provider = "";
    const requestId = ++state.searchId;
    renderVideosBody();
    try {
      const res = await searchYouTube(q, { music: false, limit: 24, force });
      if (!alive || requestId !== state.searchId) return;
      state.results = res.items;
      state.provider = res.provider;
      state.searchLoading = false;
      renderVideosBody();
    } catch (error) {
      if (!alive || requestId !== state.searchId) return;
      state.searchLoading = false;
      state.searchError = error?.message || "Unbekannter Fehler";
      state.results = null;
      renderVideosBody();
    }
  };

  const openVideo = (video, play = true) => {
    if (!video) return;
    const track = trackFromVideo(video, false);
    const current = Player.current();
    if (current?.type === "youtube" && current.videoId === video.id) {
      if (play) {
        Player.openOverlay();
        if (!Player.getState().playing) Player.resume();
      }
      return;
    }
    if (!play) { navigate(`/videos/watch/${video.id}`); return; }
    const queue = [track, ...state.related.filter((v) => v.id !== video.id).map((v) => trackFromVideo(v, false))];
    Player.playQueue(queue, 0);
    Player.openOverlay();
  };

  const openRemote = (index) => {
    const item = state.results?.[index];
    if (!item) return;
    navigate(`/videos/watch/${item.videoId}`);
  };

  const openChannelModal = (channel) => {
    if (!channel) return;
    const videos = CURATED_VIDEOS.filter((v) => v.channelId === channel.ytId);
    const body = `
      <div class="row" style="gap:12px;align-items:flex-start">
        <span class="channel-mono" style="width:52px;height:52px;font-size:18px">${esc(channel.name.slice(0, 2).toUpperCase())}</span>
        <div class="grow">
          <div class="card-title">${esc(channel.name)}</div>
          <div class="channel-cat">${esc(channel.category)} · ${channel.lang === "de" ? "Deutsch" : "Englisch"} · ${esc(channel.handle || "")}</div>
          <p class="small muted" style="margin-top:8px">${esc(channel.desc)}</p>
        </div>
      </div>
      <div class="divider"></div>
      ${videos.length ? `
        <div class="col" style="gap:6px">
          ${videos.map((v, i) => `
            <button class="list-row" data-channel-video="${i}" style="border:1px solid var(--line);border-radius:7px;padding:6px">
              <img class="list-thumb" src="https://i.ytimg.com/vi/${esc(v.id)}/mqdefault.jpg" alt="" loading="lazy">
              <span class="list-main"><span class="list-title">${esc(v.title)}</span><span class="list-sub">${fmtDate(v.published)}</span></span>
              <span class="list-side">${icon("play", 14)}</span>
            </button>
          `).join("")}
        </div>
      ` : `<p class="muted small">Für diesen Kanal sind noch keine kuratierten Videos hinterlegt.</p>`}
      <div class="row mt-16 wrap" style="gap:6px">
        <a class="btn" href="https://www.youtube.com/${esc(channel.handle || "")}" target="_blank" rel="noopener noreferrer">${icon("external-link", 13)} Auf YouTube</a>
        <button class="btn" data-channel-filter="${esc(channel.name)}">${icon("search", 13)} Im Katalog suchen</button>
      </div>
    `;
    const dialog = openModal({ title: channel.name, subtitle: "Kuratierter Kanal", body });
    if (!dialog) return;
    const handler = (event) => {
      const videoBtn = event.target.closest("[data-channel-video]");
      if (videoBtn) {
        const v = videos[Number(videoBtn.dataset.channelVideo)];
        if (v) {
          closeModal();
          navigate(`/videos/watch/${v.id}`);
        }
        return;
      }
      const filterBtn = event.target.closest("[data-channel-filter]");
      if (filterBtn) {
        closeModal();
        navigate(`/videos?q=${encodeURIComponent(filterBtn.dataset.channelFilter)}`);
      }
    };
    dialog.addEventListener("click", handler);
    dialog.addEventListener("close", () => dialog.removeEventListener("click", handler), { once: true });
  };

  const openPasteVideo = () => {
    const body = `
      <div class="field">
        <label for="video-url">YouTube-Link</label>
        <input class="input" id="video-url" placeholder="https://www.youtube.com/watch?v=…" autocomplete="off" spellcheck="false">
        <span class="help">Öffnet die Watch-Ansicht. Die Wiedergabe läuft im offiziellen Player.</span>
      </div>
    `;
    const dialog = openModal({
      title: "Video öffnen",
      body,
      footer: `<button class="btn" data-cancel>Abbrechen</button><button class="btn btn-primary" data-open>${icon("play", 14)} Öffnen</button>`
    });
    if (!dialog) return;
    const handler = (event) => {
      if (event.target.closest("[data-cancel]")) { dialog.close(); return; }
      if (!event.target.closest("[data-open]")) return;
      const value = dialog.querySelector("#video-url").value.trim();
      const id = youtubeId(value);
      if (!id) { toast("Bitte einen gültigen YouTube-Link einfügen.", "warn"); return; }
      closeModal();
      navigate(`/videos/watch/${id}`);
    };
    dialog.addEventListener("click", handler);
    dialog.addEventListener("close", () => dialog.removeEventListener("click", handler), { once: true });
  };

  // ---------- Watch-Daten ----------
  if (isWatch) {
    const raw = ctx.params.id;
    const id = youtubeId(raw) || raw;
    const curated = videoById.get(id);
    if (curated) {
      state.video = curated;
      state.related = CURATED_VIDEOS
        .filter((v) => v.id !== id && (v.category === curated.category || v.channelId === curated.channelId))
        .slice(0, 6);
    } else {
      state.video = {
        id,
        title: "YouTube-Video",
        channel: "YouTube",
        channelId: "",
        category: "YouTube",
        lang: "",
        published: "",
        views: 0,
        description: ""
      };
      state.related = [];
    }
    renderWatch();
    const unsubPlayer = Player.subscribe(() => {
      if (alive) renderWatch();
    });
    if (!curated) {
      resolveYouTubeLink(id).then((meta) => {
        if (!alive) return;
        state.video.title = meta.title;
        state.video.channel = meta.channel;
        state.video.description = "";
        renderWatch();
      }).catch(() => {});
    }
  } else if (isChannels) {
    view.innerHTML = channelsShell(state);
    renderChannelsBody();
  } else {
    view.innerHTML = videosShell(state);
    renderVideosBody();
    if (state.query) runSearch(state.query);
  }

  // ---------- Ereignisse ----------
  view.addEventListener("submit", (event) => {
    if (event.target.id === "video-search-form") {
      event.preventDefault();
      const q = $("#video-q", view)?.value.trim();
      if (q) runSearch(q);
      return;
    }
    if (event.target.id === "channel-search-form") {
      event.preventDefault();
      state.channelQuery = $("#channel-q", view)?.value.trim() || "";
      renderChannelsBody();
    }
  });

  view.addEventListener("click", async (event) => {
    // Filter
    const cat = event.target.closest("[data-cat]")?.dataset.cat;
    if (cat) { state.category = cat; state.limit = 24; renderVideosBody(); return; }
    const lang = event.target.closest("[data-lang]")?.dataset.lang;
    if (lang) { state.lang = lang; state.limit = 24; renderVideosBody(); return; }
    if (event.target.closest("[data-reset-video-filters]")) {
      state.category = "Alle"; state.lang = "all"; state.query = ""; state.limit = 24;
      const input = $("#video-q", view); if (input) input.value = "";
      renderVideosBody(); return;
    }
    if (event.target.closest("[data-more-videos]")) { state.limit += 24; renderVideosBody(); return; }
    if (event.target.closest("[data-clear-video-search]")) {
      state.query = ""; state.results = null; state.searchError = ""; state.provider = ""; state.searchId += 1;
      const input = $("#video-q", view); if (input) input.value = "";
      renderVideosBody(); return;
    }
    if (event.target.closest("[data-retry-video-search]")) { runSearch(state.query, true); return; }
    if (event.target.closest("[data-paste-video]")) { openPasteVideo(); return; }
    if (event.target.closest("[data-random-video]")) {
      const video = CURATED_VIDEOS[Math.floor(Math.random() * CURATED_VIDEOS.length)];
      if (video) navigate(`/videos/watch/${video.id}`);
      return;
    }

    // Kuratierte Karten
    const open = event.target.closest("[data-open-video]");
    if (open) {
      const video = state.filtered[Number(open.dataset.openVideo)];
      if (video) navigate(`/videos/watch/${video.id}`);
      return;
    }
    const queue = event.target.closest("[data-queue-curated]");
    if (queue) {
      const video = state.filtered[Number(queue.dataset.queueCurated)];
      if (video) Player.addToQueue(trackFromVideo(video, false));
      return;
    }
    const save = event.target.closest("[data-save-curated]");
    if (save) {
      const video = state.filtered[Number(save.dataset.saveCurated)];
      if (video && saveTrack(trackFromVideo(video, false))) {
        save.classList.add("active");
        save.innerHTML = icon("bookmark", 13);
      }
      return;
    }
    const list = event.target.closest("[data-list-curated]");
    if (list) {
      const video = state.filtered[Number(list.dataset.listCurated)];
      if (video) addToPlaylistDialog(trackFromVideo(video, false));
      return;
    }

    // Remote-Karten
    const openRemoteBtn = event.target.closest("[data-open-remote]");
    if (openRemoteBtn) { openRemote(Number(openRemoteBtn.dataset.openRemote)); return; }
    const queueRemote = event.target.closest("[data-queue-remote]");
    if (queueRemote) {
      const item = state.results?.[Number(queueRemote.dataset.queueRemote)];
      if (item) Player.addToQueue(trackFromSearch(item, false));
      return;
    }
    const saveRemote = event.target.closest("[data-save-remote]");
    if (saveRemote) {
      const item = state.results?.[Number(saveRemote.dataset.saveRemote)];
      if (item && saveTrack(trackFromSearch(item, false))) {
        saveRemote.classList.add("active");
        saveRemote.innerHTML = icon("bookmark", 13);
      }
      return;
    }
    const listRemote = event.target.closest("[data-list-remote]");
    if (listRemote) {
      const item = state.results?.[Number(listRemote.dataset.listRemote)];
      if (item) addToPlaylistDialog(trackFromSearch(item, false));
      return;
    }

    // Kanäle
    const channelIdx = event.target.closest("[data-channel]")?.dataset.channel;
    if (channelIdx != null) {
      openChannelModal(state.visibleChannels[Number(channelIdx)]);
      return;
    }
    const channelPreview = event.target.closest("[data-channel-preview]")?.dataset.channelPreview;
    if (channelPreview != null) {
      openChannelModal(CHANNEL_DATA[Number(channelPreview)]);
      return;
    }
    const channelCat = event.target.closest("[data-channel-cat]")?.dataset.channelCat;
    if (channelCat) { state.channelCat = channelCat; renderChannelsBody(); return; }
    const channelLang = event.target.closest("[data-channel-lang]")?.dataset.channelLang;
    if (channelLang) { state.channelLang = channelLang; renderChannelsBody(); return; }
    if (event.target.closest("[data-clear-channel-search]")) {
      state.channelQuery = "";
      const input = $("#channel-q", view); if (input) input.value = "";
      renderChannelsBody(); return;
    }

    // Watch-Seite
    if (event.target.closest("[data-watch-play]")) {
      openVideo(state.video, true);
      return;
    }
    if (event.target.closest("[data-watch-queue]")) {
      Player.addToQueue(trackFromVideo(state.video, false));
      return;
    }
    if (event.target.closest("[data-watch-save]")) {
      if (saveTrack(trackFromVideo(state.video, false))) toast("Video gemerkt.", "success");
      return;
    }
    if (event.target.closest("[data-watch-list]")) {
      addToPlaylistDialog(trackFromVideo(state.video, false));
      return;
    }
    if (event.target.closest("[data-watch-copy]")) {
      const ok = await copyText(`https://www.youtube.com/watch?v=${state.video.id}`);
      toast(ok ? "Link kopiert." : "Kopieren nicht möglich.", ok ? "success" : "warn");
      return;
    }
    const related = event.target.closest("[data-related]");
    if (related) {
      const video = state.related[Number(related.dataset.related)];
      if (video) navigate(`/videos/watch/${video.id}`);
    }
  });

  return () => {
    alive = false;
    if (isWatch) unsubPlayer?.();
  };
}
