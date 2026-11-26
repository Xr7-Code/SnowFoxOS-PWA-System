// Einheitlicher Player für YouTube (offizieller IFrame-Player), Radio-Streams,
// lokale Audiodateien und lokale Videos.

import { $, clamp, esc, fmtTime, thumbFor, uid } from "./util.js";
import { icon } from "./icons.js";
import { Store, getSettings } from "./store.js";
import { getObjectUrl, getFileBlob } from "./db.js";
import { addToPlaylist, createPlaylist, getPlaylists, trackKey } from "./playlists.js";
import { toast, openModal, closeModal } from "./ui.js";
import { downloadFile } from "./util.js";

const state = {
  queue: [],
  index: -1,
  current: null,
  playing: false,
  loading: false,
  loaded: false,
  time: 0,
  duration: 0,
  volume: 0.8,
  muted: false,
  repeat: "off",
  shuffle: false,
  error: ""
};

let audio = null;
let video = null;
let ytPlayer = null;
let ytReady = false;
let ytPromise = null;
let pendingYouTube = null;
let objectUrl = null;
let bar = null;
let overlay = null;
let tickTimer = null;
let lastPersist = 0;
let draggingSeek = false;
let listeners = new Set();
let mediaSessionBound = false;
let initialized = false;

const $bar = (sel) => bar?.querySelector(sel);
const $overlay = (sel) => overlay?.querySelector(sel);

function cleanTrack(track) {
  if (!track) return null;
  const copy = { ...track };
  delete copy._url;
  delete copy._blobUrl;
  delete copy.loaded;
  return copy;
}

function normalizeTrack(track) {
  if (!track) throw new Error("Kein Track übergeben.");
  const t = { ...track };
  if (!t.type) t.type = t.videoId ? "youtube" : t.url ? "radio" : "audio";
  if (t.type === "youtube") {
    if (!t.videoId) throw new Error("YouTube-Track ohne Video-ID.");
    t.audioOnly = t.audioOnly !== false;
    t.thumb ||= thumbFor(t.videoId);
    t.artist ||= t.channel || "YouTube";
    t.duration = Number(t.duration) || 0;
  } else if (t.type === "radio") {
    if (!t.url) throw new Error("Radio-Track ohne Stream-URL.");
    t.live = true;
    t.artist ||= "Live-Radio";
    t.duration = 0;
  } else if (t.type === "audio" || t.type === "video") {
    if (!t.fileId) throw new Error("Lokaler Track ohne Datei-ID.");
    t.artist ||= "Lokale Datei";
    t.duration = Number(t.duration) || 0;
  } else {
    throw new Error(`Unbekannter Track-Typ: ${t.type}`);
  }
  t.title ||= "Unbenannt";
  return t;
}

function trackSub(track) {
  if (!track) return "";
  if (track.type === "youtube") return track.artist || track.channel || "YouTube";
  if (track.type === "radio") return track.artist || track.category || "Live-Radio";
  return track.artist || (track.type === "video" ? "Lokales Video" : "Lokale Audiodatei");
}

function trackTypeLabel(track) {
  if (!track) return "";
  if (track.type === "youtube") return track.audioOnly ? "YouTube Music" : "YouTube Video";
  if (track.type === "radio") return "Live-Radio";
  if (track.type === "video") return "Lokales Video";
  return "Lokale Audiodatei";
}

function fallbackIcon(track) {
  if (!track) return "music";
  if (track.type === "radio") return "radio";
  if (track.type === "video") return "file-video";
  if (track.type === "audio") return "file-audio";
  return "music";
}

function notify() {
  listeners.forEach((fn) => { try { fn(getState()); } catch (error) { console.error(error); } });
}

function updateMediaSession() {
  if (!("mediaSession" in navigator)) return;
  const track = state.current;
  if (!track) {
    navigator.mediaSession.metadata = null;
    return;
  }
  const artwork = track.thumb
    ? [{ src: track.thumb, sizes: "320x180", type: "image/jpeg" }]
    : [{ src: new URL("icons/icon-512.png", location.href).href, sizes: "512x512", type: "image/png" }];
  try {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: track.title,
      artist: trackSub(track),
      album: "SnowFox",
      artwork
    });
  } catch { /* MediaMetadata nicht verfügbar */ }
  if (!mediaSessionBound) {
    mediaSessionBound = true;
    const safe = (action, handler) => {
      try { navigator.mediaSession.setActionHandler(action, handler); } catch { /* nicht unterstützt */ }
    };
    safe("play", () => Player.resume());
    safe("pause", () => Player.pause());
    safe("previoustrack", () => Player.prev());
    safe("nexttrack", () => Player.next());
    safe("seekbackward", () => Player.seek(Math.max(0, state.time - 10)));
    safe("seekforward", () => Player.seek(state.time + 10));
    safe("seekto", (details) => { if (Number.isFinite(details.seekTime)) Player.seek(details.seekTime); });
  }
}

function updateMediaPlayback() {
  if (!("mediaSession" in navigator)) return;
  try { navigator.mediaSession.playbackState = state.playing ? "playing" : "paused"; } catch { /* ignore */ }
}

function persistQueue(extra = {}) {
  if (!getSettings().rememberQueue) return;
  const data = {
    queue: state.queue.map(cleanTrack),
    index: state.index,
    time: state.time,
    repeat: state.repeat,
    shuffle: state.shuffle,
    volume: state.volume,
    ...extra
  };
  Store.savePlayer(data);
}

function persistTime() {
  lastPersist = Date.now();
  Store.savePlayer({ time: state.time });
}

function recordHistory(track) {
  const item = { ...cleanTrack(track), playedAt: new Date().toISOString() };
  Store.update("library", (data) => {
    const key = trackKey(track);
    const history = (data.history || []).filter((x) => trackKey(x) !== key);
    return { ...data, history: [item, ...history].slice(0, 60) };
  });
}

// ---------- YouTube ----------
function ensureYouTube() {
  if (window.YT?.Player) return Promise.resolve();
  if (ytPromise) return ytPromise;
  ytPromise = new Promise((resolve, reject) => {
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      try { previous?.(); } catch { /* ignore */ }
      resolve();
    };
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.async = true;
    script.onerror = () => reject(new Error("Die YouTube-API konnte nicht geladen werden. Bist du online?"));
    document.head.append(script);
    setTimeout(() => reject(new Error("Die YouTube-API antwortet nicht.")), 15000);
  });
  return ytPromise;
}

function createYouTubePlayer(track, autoplay) {
  const host = document.getElementById("yt-frame");
  if (!host) throw new Error("YouTube-Bühne fehlt.");
  const vars = {
    autoplay: autoplay ? 1 : 0,
    controls: 0,
    disablekb: 1,
    rel: 0,
    playsinline: 1,
    modestbranding: 1,
    enablejsapi: 1,
    fs: 0
  };
  if (location.origin.startsWith("http")) vars.origin = location.origin;
  ytPlayer = new YT.Player(host, {
    width: "100%",
    height: "100%",
    videoId: track.videoId,
    playerVars: vars,
    events: {
      onReady: () => {
        ytReady = true;
        try { ytPlayer.setVolume(Math.round(state.volume * 100)); } catch { /* ignore */ }
        if (pendingYouTube) {
          const pending = pendingYouTube;
          pendingYouTube = null;
          if (pending.videoId !== track.videoId) {
            try { ytPlayer.loadVideoById(pending.videoId); } catch { /* ignore */ }
          }
          if (pending.autoplay) {
            try { ytPlayer.playVideo(); } catch { /* ignore */ }
          }
        }
      },
      onStateChange: (event) => {
        if (state.current?.type !== "youtube") return;
        const YTState = window.YT?.PlayerState || {};
        if (event.data === YTState.PLAYING || event.data === 1) {
          state.playing = true;
          state.loading = false;
          state.error = "";
          renderControls();
          updateMediaPlayback();
        } else if (event.data === YTState.PAUSED || event.data === 2) {
          state.playing = false;
          renderControls();
          updateMediaPlayback();
          persistQueue();
        } else if (event.data === YTState.ENDED || event.data === 0) {
          handleEnded();
        } else if (event.data === YTState.BUFFERING || event.data === 3) {
          state.loading = true;
          renderControls();
        }
      },
      onError: (event) => {
        const messages = {
          2: "Ungültige Video-ID.",
          5: "Dieses Video kann im Player nicht abgespielt werden.",
          100: "Das Video ist nicht mehr verfügbar.",
          101: "Dieses Video erlaubt kein Einbetten.",
          150: "Dieses Video erlaubt kein Einbetten."
        };
        fail(messages[event.data] || "YouTube konnte dieses Video nicht abspielen.", state.current);
      }
    }
  });
  state.loaded = true;
}

async function loadYouTube(track, autoplay) {
  state.loaded = false;
  await ensureYouTube();
  if (!ytPlayer) {
    pendingYouTube = { videoId: track.videoId, autoplay };
    createYouTubePlayer(track, autoplay);
  } else {
    ytReady = true;
    try { ytPlayer.loadVideoById({ videoId: track.videoId, startSeconds: Number(track.start) || 0 }); } catch (error) {
      throw new Error(`YouTube: ${error.message}`);
    }
    state.loaded = true;
    if (!autoplay) {
      setTimeout(() => { try { ytPlayer.pauseVideo(); } catch { /* ignore */ } }, 250);
    }
  }
  state.duration = track.duration || 0;
}

// ---------- Lokale Medien / Radio ----------
function releaseObjectUrl() {
  if (objectUrl) {
    URL.revokeObjectURL(objectUrl);
    objectUrl = null;
  }
}

async function loadRadio(track, autoplay) {
  state.loaded = true;
  state.duration = 0;
  audio.src = track.url;
  audio.load();
  if (autoplay) {
    try { await audio.play(); } catch (error) {
      throw new Error(`Stream konnte nicht gestartet werden: ${error.message}`);
    }
  }
}

async function loadLocal(track, autoplay) {
  releaseObjectUrl();
  objectUrl = await getObjectUrl(track.fileId);
  state.loaded = true;
  if (track.type === "video") {
    video.src = objectUrl;
    video.load();
    if (autoplay) {
      try { await video.play(); } catch (error) { throw new Error(`Video konnte nicht abgespielt werden: ${error.message}`); }
    }
  } else {
    audio.src = objectUrl;
    audio.load();
    if (autoplay) {
      try { await audio.play(); } catch (error) { throw new Error(`Audiodatei konnte nicht abgespielt werden: ${error.message}`); }
    }
  }
}

// ---------- Wiedergabe-Steuerung ----------
function stopSources() {
  try { ytPlayer?.pauseVideo?.(); } catch { /* ignore */ }
  try { audio?.pause(); } catch { /* ignore */ }
  try { video?.pause(); } catch { /* ignore */ }
  releaseObjectUrl();
}

async function loadIndex(index, autoplay = true) {
  if (index < 0 || index >= state.queue.length) return;
  stopSources();
  state.index = index;
  state.current = normalizeTrack(state.queue[index]);
  state.queue[index] = state.current;
  state.time = Number(state.current.start) || 0;
  state.duration = Number(state.current.duration) || 0;
  state.playing = false;
  state.loading = false;
  state.loaded = false;
  state.error = "";
  render();
  persistQueue();
  updateMediaSession();

  try {
    if (state.current.type === "youtube") await loadYouTube(state.current, autoplay);
    else if (state.current.type === "radio") await loadRadio(state.current, autoplay);
    else await loadLocal(state.current, autoplay);
    recordHistory(state.current);
    render();
    if (autoplay) {
      state.playing = true;
      updateMediaPlayback();
      renderControls();
    }
  } catch (error) {
    fail(error?.message || "Wiedergabe fehlgeschlagen.", state.current);
  }
}

function fail(message, track) {
  state.playing = false;
  state.loading = false;
  state.error = message;
  renderControls();
  notify();
  const action = track?.type === "youtube" && track.videoId
    ? { label: "Auf YouTube öffnen", onClick: () => window.open(`https://www.youtube.com/watch?v=${track.videoId}`, "_blank", "noopener") }
    : null;
  toast(message, "error", { action });
}

function handleEnded() {
  const track = state.current;
  if (!track) return;
  if (state.repeat === "one") {
    if (track.type === "youtube") {
      try { ytPlayer.seekTo(0, true); ytPlayer.playVideo(); } catch { /* ignore */ }
    } else {
      const el = track.type === "video" ? video : audio;
      try { el.currentTime = 0; el.play(); } catch { /* ignore */ }
    }
    state.time = 0;
    updateProgress();
    return;
  }
  const shouldContinue = state.repeat === "all" || state.index < state.queue.length - 1;
  if (getSettings().autoplayNext !== false && shouldContinue) {
    Player.next(false);
  } else {
    state.playing = false;
    state.time = state.duration;
    renderControls();
    updateProgress();
    updateMediaPlayback();
  }
}

function nextIndex(manual) {
  if (!state.queue.length) return -1;
  if (state.shuffle && state.queue.length > 1) {
    let idx = state.index;
    while (idx === state.index) idx = Math.floor(Math.random() * state.queue.length);
    return idx;
  }
  if (state.index + 1 < state.queue.length) return state.index + 1;
  if (state.repeat === "all" || manual) return 0;
  return -1;
}

// ---------- Rendering ----------
function updatePlayButtons() {
  const glyph = icon(state.playing ? "pause" : "play", 16);
  bar?.querySelectorAll('[data-pb="toggle"]').forEach((el) => { el.innerHTML = glyph; });
  overlay?.querySelectorAll('[data-np="toggle"]').forEach((el) => { el.innerHTML = glyph; });
  const label = state.playing ? "Pause" : "Abspielen";
  bar?.querySelectorAll('[data-pb="toggle"]').forEach((el) => el.setAttribute("aria-label", label));
  overlay?.querySelectorAll('[data-np="toggle"]').forEach((el) => el.setAttribute("aria-label", label));
}

function renderControls() {
  updatePlayButtons();
  updateMediaPlayback();
  const repeatBtn = $overlay('[data-np="repeat"]');
  if (repeatBtn) {
    repeatBtn.classList.toggle("on", state.repeat !== "off");
    repeatBtn.title = state.repeat === "one" ? "Wiederholen: ein Titel" : state.repeat === "all" ? "Wiederholen: alle" : "Wiederholen: aus";
    repeatBtn.innerHTML = icon("repeat", 18);
  }
  const shuffleBtn = $overlay('[data-np="shuffle"]');
  if (shuffleBtn) shuffleBtn.classList.toggle("on", state.shuffle);
  const muteGlyph = state.muted || state.volume === 0 ? icon("volume-x", 17) : icon("volume-2", 17);
  bar?.querySelectorAll('[data-pb="mute"]').forEach((el) => { el.innerHTML = muteGlyph; });
  overlay?.querySelectorAll('[data-np="mute"]').forEach((el) => { el.innerHTML = muteGlyph; });
  const live = state.current?.type === "radio";
  $overlay("#np-live")?.classList.toggle("hidden", !live);
  $bar("#pb-live")?.classList.toggle("hidden", !live);
  const seek = $overlay("#np-seek");
  if (seek) seek.disabled = !state.duration || live || !state.current;
}

function updateProgress() {
  const live = state.current?.type === "radio";
  const duration = live ? 0 : (state.duration || 0);
  const time = live ? 0 : clamp(state.time || 0, 0, duration || 0);
  const percent = duration > 0 ? (time / duration) * 100 : 0;
  bar?.style.setProperty("--progress", `${percent}%`);
  const cur = live ? "LIVE" : fmtTime(time);
  const dur = live ? "LIVE" : (duration ? fmtTime(duration) : "--:--");
  if ($bar("#pb-cur")) $bar("#pb-cur").textContent = cur;
  if ($bar("#pb-dur")) $bar("#pb-dur").textContent = dur;
  if ($bar("#pb-progress")) $bar("#pb-progress").style.width = `${percent}%`;
  if ($overlay("#np-cur")) $overlay("#np-cur").textContent = cur;
  if ($overlay("#np-dur")) $overlay("#np-dur").textContent = dur;
  const seek = $overlay("#np-seek");
  if (seek && !draggingSeek) {
    seek.max = String(duration || 100);
    seek.value = String(time || 0);
  }
  const progress = $overlay("#np-progress");
  if (progress) progress.style.width = `${percent}%`;
}

function renderQueue() {
  const queueEl = $overlay("#np-queue");
  if (!queueEl) return;
  if (!state.queue.length) {
    queueEl.innerHTML = `<div class="np-queue-empty">Die Warteschlange ist leer.<br>Starte einen Mix oder eine Playlist.</div>`;
    return;
  }
  queueEl.innerHTML = state.queue.map((track, index) => {
    const active = index === state.index;
    const thumb = track.thumb
      ? `<img src="${esc(track.thumb)}" alt="" loading="lazy" onerror="this.style.display='none'">`
      : `<div class="q-thumb">${icon(fallbackIcon(track), 15)}</div>`;
    return `
      <div class="np-queue-row ${active ? "active" : ""}" data-qi="${index}" role="button" tabindex="0" aria-label="${esc(track.title)} abspielen">
        ${thumb}
        <div class="q-main">
          <div class="q-title">${esc(track.title)}</div>
          <div class="q-sub">${esc(trackSub(track))}${track.duration ? ` · ${fmtTime(track.duration)}` : ""}</div>
        </div>
        <button class="icon-btn sm q-del" data-remove="${index}" aria-label="Aus Warteschlange entfernen">${icon("x", 12)}</button>
      </div>
    `;
  }).join("");
}

function render() {
  const track = state.current;
  const hasTrack = Boolean(track);
  bar?.classList.toggle("hidden", !hasTrack);
  document.body.classList.toggle("has-player", hasTrack);
  if (!hasTrack) {
    overlay?.classList.remove("open");
    document.body.classList.remove("player-open");
    return;
  }

  const art = track.thumb
    ? `<img src="${esc(track.thumb)}" alt="" onerror="this.remove()">`
    : icon(fallbackIcon(track), 20);
  if ($bar("#pb-art")) $bar("#pb-art").innerHTML = art;
  if ($bar("#pb-title")) $bar("#pb-title").textContent = track.title;
  if ($bar("#pb-sub")) $bar("#pb-sub").textContent = trackSub(track);

  const mode = track.type === "video" ? "localvideo" : (track.type === "youtube" && track.audioOnly === false ? "video" : "audio");
  overlay?.classList.remove("mode-audio", "mode-video", "mode-localvideo");
  overlay?.classList.add(`mode-${mode}`);
  if (overlay) overlay.dataset.type = track.type;

  const artEl = $overlay("#np-artwork");
  if (artEl) {
    artEl.innerHTML = track.thumb
      ? `<img src="${esc(track.thumb)}" alt="" onerror="this.style.display='none'; this.nextElementSibling.style.display='grid'">
         <div class="np-art-fallback" style="display:none">${icon(fallbackIcon(track), 96)}</div>`
      : `<div class="np-art-fallback">${icon(fallbackIcon(track), 96)}</div>`;
  }
  if ($overlay("#np-title")) $overlay("#np-title").textContent = track.title;
  if ($overlay("#np-sub")) $overlay("#np-sub").textContent = `${trackSub(track)} · ${trackTypeLabel(track)}`;
  if ($overlay("#np-type")) $overlay("#np-type").textContent = trackTypeLabel(track);

  const videoBtn = $overlay('[data-np="video"]');
  if (videoBtn) {
    const show = track.type === "youtube";
    videoBtn.classList.toggle("hidden", !show);
    videoBtn.innerHTML = `${icon(track.audioOnly === false ? "minimize-2" : "maximize-2", 14)} ${track.audioOnly === false ? "Nur Ton" : "Video"}`;
  }
  const sourceBtn = $overlay('[data-np="source"]');
  if (sourceBtn) sourceBtn.classList.toggle("hidden", !(track.type === "youtube" || track.type === "radio" || track.type === "audio" || track.type === "video"));

  renderQueue();
  renderControls();
  updateProgress();
  updateMediaSession();
  notify();
}

// ---------- Öffentliche API ----------
function getState() {
  return {
    ...state,
    queue: [...state.queue],
    current: state.current ? { ...state.current } : null,
    hasTrack: Boolean(state.current)
  };
}

function playTrack(input, queue = null) {
  const track = normalizeTrack(input);
  if (Array.isArray(queue) && queue.length) {
    const normalized = queue.map(normalizeTrack);
    const index = Math.max(0, normalized.findIndex((x) => trackKey(x) === trackKey(track)));
    state.queue = normalized;
    return loadIndex(index, true);
  }
  const key = trackKey(track);
  const existing = state.queue.findIndex((x) => trackKey(x) === key);
  if (existing >= 0) {
    state.index = existing;
    state.current = normalizeTrack(state.queue[existing]);
    if (state.loaded && state.current.type === track.type) {
      return Player.resume();
    }
    return loadIndex(existing, true);
  }
  state.queue = [track];
  return loadIndex(0, true);
}

function playQueue(tracks, startIndex = 0, options = {}) {
  const normalized = (tracks || []).map(normalizeTrack).filter(Boolean);
  if (!normalized.length) {
    toast("Diese Liste enthält keine abspielbaren Titel.", "warn");
    return;
  }
  let index = clamp(Number(startIndex) || 0, 0, normalized.length - 1);
  if (options.shuffle) {
    const first = normalized[index];
    const rest = normalized.filter((_, i) => i !== index);
    for (let i = rest.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [rest[i], rest[j]] = [rest[j], rest[i]];
    }
    normalized.splice(0, normalized.length, first, ...rest);
    index = 0;
    state.shuffle = true;
  } else if (options.shuffle === false) {
    state.shuffle = false;
  }
  state.queue = normalized;
  renderControls();
  return loadIndex(index, true);
}

function resume() {
  if (!state.current) {
    if (state.queue.length) return loadIndex(Math.max(0, state.index), true);
    return;
  }
  if (!state.loaded) return loadIndex(state.index, true);
  try {
    if (state.current.type === "youtube") ytPlayer?.playVideo?.();
    else if (state.current.type === "video") video.play();
    else audio.play();
    state.playing = true;
    state.loading = false;
    renderControls();
    updateMediaPlayback();
  } catch (error) {
    fail(error?.message || "Wiedergabe konnte nicht fortgesetzt werden.", state.current);
  }
}

function pause() {
  try {
    if (state.current?.type === "youtube") ytPlayer?.pauseVideo?.();
    else if (state.current?.type === "video") video.pause();
    else if (state.current) audio.pause();
  } catch { /* ignore */ }
  state.playing = false;
  renderControls();
  updateMediaPlayback();
  persistQueue();
}

function toggle() {
  if (!state.current) {
    if (state.queue.length) loadIndex(Math.max(0, state.index), true);
    return;
  }
  if (state.playing) pause();
  else resume();
}

function next(manual = true) {
  const idx = nextIndex(manual);
  if (idx >= 0) loadIndex(idx, true);
}

function prev() {
  if (state.time > 3) {
    Player.seek(0);
    return;
  }
  if (!state.queue.length) return;
  let idx = state.index - 1;
  if (idx < 0) idx = state.repeat === "all" || state.queue.length > 1 ? state.queue.length - 1 : 0;
  loadIndex(idx, true);
}

function seek(seconds) {
  const target = clamp(Number(seconds) || 0, 0, state.duration || 0);
  if (!state.current || state.current.type === "radio") return;
  if (state.current.type === "youtube") {
    try { ytPlayer?.seekTo?.(target, true); } catch { /* ignore */ }
  } else if (state.current.type === "video") {
    try { video.currentTime = target; } catch { /* ignore */ }
  } else {
    try { audio.currentTime = target; } catch { /* ignore */ }
  }
  state.time = target;
  updateProgress();
}

function setVolume(value, save = true) {
  const v = clamp(Number(value) || 0, 0, 1);
  state.volume = v;
  state.muted = v === 0;
  if (audio) { audio.volume = v; audio.muted = state.muted; }
  if (video) { video.volume = v; video.muted = state.muted; }
  try { ytPlayer?.setVolume?.(Math.round(v * 100)); } catch { /* ignore */ }
  bar?.querySelectorAll('input[type="range"]').forEach((el) => { el.value = String(Math.round(v * 100)); });
  overlay?.querySelectorAll('input[type="range"][data-vol]').forEach((el) => { el.value = String(Math.round(v * 100)); });
  renderControls();
  if (save) {
    Store.patch("settings", { volume: v });
    Store.savePlayer({ volume: v });
  }
}

function toggleMute() {
  if (state.volume === 0) {
    setVolume(0.7);
    return;
  }
  state.muted = !state.muted;
  if (audio) audio.muted = state.muted;
  if (video) video.muted = state.muted;
  try {
    if (state.muted) ytPlayer?.mute?.();
    else ytPlayer?.unMute?.();
  } catch { /* ignore */ }
  renderControls();
}

function cycleRepeat() {
  state.repeat = state.repeat === "off" ? "all" : state.repeat === "all" ? "one" : "off";
  persistQueue();
  renderControls();
  const labels = { off: "Wiederholen aus", all: "Wiederholen: alle", one: "Wiederholen: ein Titel" };
  toast(labels[state.repeat], "info", { duration: 1800 });
}

function toggleShuffle() {
  state.shuffle = !state.shuffle;
  persistQueue();
  renderControls();
  toast(state.shuffle ? "Zufallswiedergabe an" : "Zufallswiedergabe aus", "info", { duration: 1800 });
}

function addToQueue(input) {
  const track = normalizeTrack(input);
  if (!state.current) return playTrack(track);
  state.queue.push(track);
  renderQueue();
  persistQueue();
  toast(`»${track.title}« zur Warteschlange hinzugefügt.`, "success", { duration: 2600 });
}

function playNext(input) {
  const track = normalizeTrack(input);
  if (!state.current) return playTrack(track);
  state.queue.splice(state.index + 1, 0, track);
  renderQueue();
  persistQueue();
  toast(`»${track.title}« wird als Nächstes gespielt.`, "success", { duration: 2600 });
}

function removeFromQueue(index) {
  if (index < 0 || index >= state.queue.length) return;
  const wasCurrent = index === state.index;
  state.queue.splice(index, 1);
  if (!state.queue.length) {
    clearQueue();
    return;
  }
  if (wasCurrent) {
    state.index = Math.min(index, state.queue.length - 1);
    loadIndex(state.index, state.playing);
  } else if (index < state.index) {
    state.index -= 1;
  }
  renderQueue();
  persistQueue();
}

function clearQueue() {
  stopSources();
  state.queue = [];
  state.index = -1;
  state.current = null;
  state.playing = false;
  state.loaded = false;
  state.time = 0;
  state.duration = 0;
  render();
  persistQueue();
  updateMediaSession();
  notify();
}

function toggleVideoVisible() {
  if (state.current?.type !== "youtube") return;
  state.current.audioOnly = state.current.audioOnly === false;
  if (state.queue[state.index]) state.queue[state.index].audioOnly = state.current.audioOnly;
  render();
  persistQueue();
  if (state.current.audioOnly === false) openOverlay();
}

function openSource() {
  const track = state.current;
  if (!track) return;
  if (track.type === "youtube") {
    window.open(`https://www.youtube.com/watch?v=${track.videoId}`, "_blank", "noopener");
  } else if (track.type === "radio") {
    window.open(track.homepage || track.url, "_blank", "noopener");
  } else {
    downloadTrack();
  }
}

async function downloadTrack() {
  const track = state.current;
  if (!track || (track.type !== "audio" && track.type !== "video")) return;
  try {
    const blob = await getFileBlob(track.fileId);
    if (!blob) throw new Error("Datei nicht gefunden.");
    downloadFile(track.title || "snowfox-datei", blob, track.mime || blob.type);
  } catch (error) {
    toast(`Download fehlgeschlagen: ${error.message}`, "error");
  }
}

function saveCurrent() {
  const track = state.current;
  if (!track) return;
  const key = trackKey(track);
  const library = Store.get("library");
  if ((library.saved || []).some((x) => trackKey(x.track) === key)) {
    toast("Dieser Titel ist bereits in der Mediathek.", "info");
    return;
  }
  const kind = track.type === "youtube" ? (track.audioOnly === false ? "video" : "music") : track.type === "radio" ? "radio" : "local";
  const item = {
    id: uid("save"),
    kind,
    track: cleanTrack(track),
    savedAt: new Date().toISOString()
  };
  Store.update("library", (data) => ({ ...data, saved: [item, ...(data.saved || [])] }));
  toast(`»${track.title}« in der Mediathek gespeichert.`, "success");
}

function addToPlaylistDialog() {
  const track = state.current;
  if (!track) return;
  const playlists = getPlaylists();
  const body = `
    <div class="col" style="gap:10px">
      ${playlists.length ? playlists.map((p) => `
        <button class="list-row" data-pl="${esc(p.id)}" style="border:1px solid var(--line);border-radius:8px">
          <span class="app-icon">${icon("list-music", 17)}</span>
          <span class="list-main">
            <span class="list-title">${esc(p.name)}</span>
            <span class="list-sub">${p.items.length} Titel</span>
          </span>
          <span class="list-side">${icon("plus", 14)}</span>
        </button>
      `).join("") : `<p class="muted small">Du hast noch keine Playlist. Lege unten die erste an.</p>`}
      <div class="divider"></div>
      <div class="field" style="margin:0">
        <label for="new-pl-name">Neue Playlist</label>
        <div class="input-group">
          <input class="input" id="new-pl-name" placeholder="z. B. Späte Stunden" maxlength="60">
          <button class="btn btn-primary" id="create-pl">${icon("plus", 14)} Anlegen</button>
        </div>
      </div>
    </div>
  `;
  const dialog = openModal({ title: "Zu Playlist hinzufügen", subtitle: track.title, body });
  if (!dialog) return;
  const handler = (event) => {
    const plBtn = event.target.closest("[data-pl]");
    if (plBtn) {
      const ok = addToPlaylist(plBtn.dataset.pl, cleanTrack(track));
      toast(ok ? "Zur Playlist hinzugefügt." : "Ist bereits in dieser Playlist.", ok ? "success" : "info");
      if (ok) closeModal();
      return;
    }
    if (event.target.closest("#create-pl")) {
      const input = dialog.querySelector("#new-pl-name");
      try {
        const pl = createPlaylist(input.value);
        addToPlaylist(pl.id, cleanTrack(track));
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

function openOverlay() {
  if (!state.current) return;
  overlay.classList.add("open");
  overlay.setAttribute("aria-hidden", "false");
  document.body.classList.add("player-open");
  setTimeout(() => $overlay('[data-np="close"]')?.focus(), 80);
}

function closeOverlay() {
  overlay?.classList.remove("open");
  overlay?.setAttribute("aria-hidden", "true");
  document.body.classList.remove("player-open");
  $bar('[data-pb="expand"]')?.focus?.();
}

// ---------- DOM ----------
function buildDOM() {
  if (document.getElementById("player-root")) return;
  const root = document.createElement("div");
  root.id = "player-root";
  root.innerHTML = `
    <div class="player-bar hidden" id="player-bar" role="region" aria-label="Player">
      <button class="pb-art" id="pb-art" data-pb="overlay" aria-label="Player öffnen"></button>
      <div class="pb-meta">
        <div class="pb-title" id="pb-title">Nichts läuft</div>
        <div class="pb-sub" id="pb-sub"></div>
      </div>
      <div class="pb-controls">
        <button class="icon-btn pb-prev" data-pb="prev" aria-label="Vorheriger Titel" title="Vorheriger Titel">${icon("skip-back", 17)}</button>
        <button class="pb-play" data-pb="toggle" aria-label="Abspielen">${icon("play", 16)}</button>
        <button class="icon-btn" data-pb="next" aria-label="Nächster Titel" title="Nächster Titel">${icon("skip-forward", 17)}</button>
      </div>
      <div class="pb-center">
        <div class="pb-timeline">
          <span class="pb-time" id="pb-cur">0:00</span>
          <div class="pb-track"><span id="pb-progress"></span></div>
          <span class="pb-time" id="pb-dur">--:--</span>
        </div>
        <div class="pb-buttons">
          <button class="icon-btn sm" data-pb="repeat" aria-label="Wiederholen" title="Wiederholen">${icon("repeat", 13)}</button>
          <button class="icon-btn sm" data-pb="shuffle" aria-label="Zufall" title="Zufall">${icon("shuffle", 13)}</button>
        </div>
      </div>
      <div class="pb-right">
        <span class="pb-live hidden" id="pb-live">LIVE</span>
        <button class="icon-btn sm" data-pb="mute" aria-label="Stummschalten" title="Stummschalten">${icon("volume-2", 15)}</button>
        <div class="pb-volume"><input type="range" min="0" max="100" value="80" aria-label="Lautstärke"></div>
        <button class="icon-btn" data-pb="expand" aria-label="Großer Player" title="Großer Player">${icon("maximize-2", 16)}</button>
      </div>
    </div>

    <div class="player-overlay" id="player-overlay" aria-hidden="true" aria-label="Großer Player">
      <div class="np-head">
        <button class="icon-btn" data-np="close" aria-label="Player schließen" title="Schließen">${icon("chevron-down", 19)}</button>
        <span class="np-label">Jetzt läuft</span>
        <span class="np-title" id="np-type">Player</span>
        <div class="right">
          <div class="np-vol-wrap">
            <button class="icon-btn sm" data-np="mute" aria-label="Stummschalten">${icon("volume-2", 16)}</button>
            <input type="range" min="0" max="100" value="80" data-vol aria-label="Lautstärke">
          </div>
          <button class="icon-btn" data-np="source" aria-label="Quelle öffnen" title="Quelle öffnen">${icon("external-link", 17)}</button>
          <button class="icon-btn" data-np="close" aria-label="Player schließen">${icon("x", 18)}</button>
        </div>
      </div>
      <div class="np-body">
        <div class="np-main">
          <div class="np-stage-wrap">
            <div class="np-stage">
              <div id="yt-frame"></div>
              <video id="sf-video" playsinline controls></video>
            </div>
          </div>
          <div class="np-artwork" id="np-artwork"></div>
          <div class="np-meta">
            <div class="np-track-title" id="np-title">Nichts läuft</div>
            <div class="np-track-sub" id="np-sub"></div>
          </div>
          <div class="np-controls">
            <div class="np-timeline">
              <span class="np-time" id="np-cur">0:00</span>
              <input type="range" id="np-seek" min="0" max="100" value="0" aria-label="Position">
              <span class="np-time" id="np-dur">--:--</span>
            </div>
            <div class="np-buttons">
              <button class="np-btn" data-np="shuffle" aria-label="Zufallswiedergabe" title="Zufall">${icon("shuffle", 18)}</button>
              <button class="np-btn" data-np="prev" aria-label="Vorheriger Titel">${icon("skip-back", 19)}</button>
              <button class="np-btn np-play" data-np="toggle" aria-label="Abspielen">${icon("play", 22)}</button>
              <button class="np-btn" data-np="next" aria-label="Nächster Titel">${icon("skip-forward", 19)}</button>
              <button class="np-btn" data-np="repeat" aria-label="Wiederholen" title="Wiederholen">${icon("repeat", 18)}</button>
            </div>
          </div>
          <div class="np-actions">
            <button class="btn btn-sm" data-np="save">${icon("bookmark", 14)} Merken</button>
            <button class="btn btn-sm" data-np="playlist">${icon("list-music", 14)} Playlist</button>
            <button class="btn btn-sm" data-np="video">${icon("maximize-2", 14)} Video</button>
            <span class="np-live hidden" id="np-live">LIVE</span>
          </div>
        </div>
        <aside class="np-side">
          <div class="np-side-head">
            <h3>Warteschlange</h3>
            <button class="link-btn" data-np="clear">Leeren</button>
          </div>
          <div class="np-queue" id="np-queue"></div>
        </aside>
      </div>
    </div>

    <audio id="sf-audio" preload="none"></audio>
  `;
  document.body.append(root);

  bar = document.getElementById("player-bar");
  overlay = document.getElementById("player-overlay");
  audio = document.getElementById("sf-audio");
  video = document.getElementById("sf-video");

  bar.addEventListener("click", (event) => {
    const action = event.target.closest("[data-pb]")?.dataset.pb;
    if (!action) return;
    handleAction(action);
  });

  overlay.addEventListener("click", (event) => {
    const remove = event.target.closest("[data-remove]");
    if (remove) {
      event.stopPropagation();
      removeFromQueue(Number(remove.dataset.remove));
      return;
    }
    const row = event.target.closest("[data-qi]");
    if (row) {
      loadIndex(Number(row.dataset.qi), true);
      return;
    }
    const action = event.target.closest("[data-np]")?.dataset.np;
    if (action) handleAction(action);
  });

  overlay.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const row = event.target.closest("[data-qi]");
    if (row) {
      event.preventDefault();
      loadIndex(Number(row.dataset.qi), true);
    }
  });

  overlay.querySelector("#np-seek")?.addEventListener("input", (event) => {
    draggingSeek = true;
    const value = Number(event.target.value);
    if ($overlay("#np-cur")) $overlay("#np-cur").textContent = fmtTime(value);
    if ($overlay("#np-progress") && state.duration) $overlay("#np-progress").style.width = `${(value / state.duration) * 100}%`;
  });
  overlay.querySelector("#np-seek")?.addEventListener("change", (event) => {
    draggingSeek = false;
    seek(Number(event.target.value));
  });

  bar.querySelectorAll('input[type="range"]').forEach((input) => {
    input.addEventListener("input", () => setVolume(Number(input.value) / 100, false));
    input.addEventListener("change", () => setVolume(Number(input.value) / 100, true));
  });
  overlay.querySelectorAll('input[data-vol]').forEach((input) => {
    input.addEventListener("input", () => setVolume(Number(input.value) / 100, false));
    input.addEventListener("change", () => setVolume(Number(input.value) / 100, true));
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && overlay.classList.contains("open")) {
      closeOverlay();
      return;
    }
    if (event.code === "Space" && overlay.classList.contains("open")) {
      const tag = event.target.tagName;
      if (["INPUT", "TEXTAREA", "BUTTON", "SELECT"].includes(tag)) return;
      event.preventDefault();
      toggle();
    }
  });

  // Medienereignisse
  audio.addEventListener("timeupdate", () => {
    if (state.current?.type !== "radio" && state.current?.type !== "audio") return;
    state.time = audio.currentTime || 0;
    updateProgress();
  });
  audio.addEventListener("loadedmetadata", () => {
    if (state.current?.type !== "audio") return;
    if (Number.isFinite(audio.duration) && audio.duration > 0) {
      state.duration = audio.duration;
      if (state.queue[state.index]) state.queue[state.index].duration = audio.duration;
      updateProgress();
    }
  });
  audio.addEventListener("play", () => {
    if (!state.current || state.current.type === "video") return;
    state.playing = true;
    state.loading = false;
    renderControls();
    updateMediaPlayback();
  });
  audio.addEventListener("pause", () => {
    if (!state.current || state.current.type === "video") return;
    if (state.current.type === "radio" || state.current.type === "audio") {
      state.playing = false;
      renderControls();
      updateMediaPlayback();
    }
  });
  audio.addEventListener("waiting", () => { state.loading = true; renderControls(); });
  audio.addEventListener("playing", () => { state.loading = false; renderControls(); });
  audio.addEventListener("ended", handleEnded);
  audio.addEventListener("error", () => {
    if (!state.current || state.current.type === "video") return;
    if (audio.src) fail("Der Stream oder die Audiodatei konnte nicht geladen werden.", state.current);
  });

  video.addEventListener("timeupdate", () => {
    if (state.current?.type !== "video") return;
    state.time = video.currentTime || 0;
    updateProgress();
  });
  video.addEventListener("loadedmetadata", () => {
    if (state.current?.type !== "video") return;
    if (Number.isFinite(video.duration) && video.duration > 0) {
      state.duration = video.duration;
      if (state.queue[state.index]) state.queue[state.index].duration = video.duration;
      updateProgress();
    }
  });
  video.addEventListener("play", () => {
    if (state.current?.type !== "video") return;
    state.playing = true;
    renderControls();
    updateMediaPlayback();
  });
  video.addEventListener("pause", () => {
    if (state.current?.type !== "video") return;
    state.playing = false;
    renderControls();
    updateMediaPlayback();
  });
  video.addEventListener("ended", handleEnded);
  video.addEventListener("error", () => {
    if (state.current?.type === "video" && video.src) fail("Das lokale Video konnte nicht abgespielt werden.", state.current);
  });

  tickTimer = setInterval(() => {
    if (!state.current || !state.playing) return;
    if (state.current.type === "youtube" && ytReady) {
      try {
        const t = ytPlayer.getCurrentTime?.();
        const d = ytPlayer.getDuration?.();
        if (Number.isFinite(t)) state.time = t;
        if (Number.isFinite(d) && d > 0) state.duration = d;
        updateProgress();
      } catch { /* ignore */ }
    }
    if (Date.now() - lastPersist > 10000) persistTime();
  }, 500);

  window.addEventListener("beforeunload", () => persistQueue());
}

function handleAction(action) {
  switch (action) {
    case "toggle": toggle(); break;
    case "prev": prev(); break;
    case "next": next(); break;
    case "repeat": cycleRepeat(); break;
    case "shuffle": toggleShuffle(); break;
    case "mute": toggleMute(); break;
    case "overlay":
    case "expand": openOverlay(); break;
    case "close": closeOverlay(); break;
    case "save": saveCurrent(); break;
    case "playlist": addToPlaylistDialog(); break;
    case "video": toggleVideoVisible(); break;
    case "source": openSource(); break;
    case "clear": clearQueue(); break;
    default: break;
  }
}

export function initPlayer() {
  if (initialized) return Player;
  initialized = true;
  buildDOM();

  const saved = Store.get("player");
  const settings = getSettings();
  state.volume = clamp(Number(saved.volume ?? settings.volume ?? 0.8), 0, 1);
  state.repeat = saved.repeat || "off";
  state.shuffle = Boolean(saved.shuffle);

  if (settings.rememberQueue && Array.isArray(saved.queue) && saved.queue.length) {
    try {
      state.queue = saved.queue.map(normalizeTrack).filter(Boolean);
      state.index = clamp(Number(saved.index) || 0, 0, state.queue.length - 1);
      state.current = normalizeTrack(state.queue[state.index]);
      state.time = Number(saved.time) || 0;
      state.duration = Number(state.current.duration) || 0;
      state.playing = false;
      state.loaded = false;
      render();
    } catch (error) {
      console.warn("[SnowFox] Gespeicherte Warteschlange konnte nicht geladen werden", error);
    }
  }

  setVolume(state.volume, false);
  render();
  if (!state.current) {
    bar.classList.add("hidden");
    document.body.classList.remove("has-player");
  }
  return Player;
}

export const Player = {
  play: playTrack,
  playQueue,
  toggle,
  resume,
  pause,
  next,
  prev,
  seek,
  setVolume,
  toggleMute,
  cycleRepeat,
  toggleShuffle,
  addToQueue,
  playNext,
  removeFromQueue,
  clearQueue,
  openOverlay,
  closeOverlay,
  saveCurrent,
  toggleVideoVisible,
  openSource,
  current: () => state.current ? { ...state.current } : null,
  getState,
  subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  destroy() {
    clearInterval(tickTimer);
    listeners.clear();
  }
};
