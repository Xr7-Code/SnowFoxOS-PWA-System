// Fokus: Pomodoro-Timer mit globalem Weiterlaufen, Sitzungsprotokoll und Klangkulisse.

import { $, clamp, esc, fmtDateTime, todayKey, uid } from "../core/util.js";
import { icon } from "../core/icons.js";
import { Store, getSettings } from "../core/store.js";
import { pageHead, toast } from "../core/ui.js";

const NOTIFICATION_ICON = new URL("../../icons/icon-192.png", import.meta.url).href;

const listeners = new Set();
let engineStarted = false;
let engineTimer = null;
let audioCtx = null;
let noiseSource = null;
let noiseGain = null;
let noiseFilter = null;
let currentSound = "none";

const MODES = {
  focus: { label: "Fokus", short: "Tiefe Arbeit", icon: "focus" },
  short: { label: "Kurze Pause", short: "Durchatmen", icon: "coffee" },
  long: { label: "Lange Pause", short: "Abstand gewinnen", icon: "moon" }
};

function focusData() {
  return Store.get("focus");
}

function focusSettings() {
  return focusData().settings || {};
}

function modeMinutes(mode, settings = focusSettings()) {
  if (mode === "short") return clamp(Number(settings.shortMin) || 5, 1, 60);
  if (mode === "long") return clamp(Number(settings.longMin) || 15, 1, 120);
  return clamp(Number(settings.focusMin) || 25, 1, 180);
}

export function timerSnapshot() {
  const data = focusData();
  const settings = data.settings || {};
  const st = data.state || {};
  const mode = MODES[st.mode] ? st.mode : "focus";
  const total = modeMinutes(mode, settings) * 60;
  let remaining = Number(st.remaining);
  if (!Number.isFinite(remaining) || remaining < 0) remaining = total;
  if (st.running && st.endAt) remaining = Math.max(0, (Number(st.endAt) - Date.now()) / 1000);
  const progress = clamp(1 - remaining / total, 0, 1);
  return {
    data,
    settings,
    state: st,
    mode,
    total,
    remaining,
    progress,
    running: Boolean(st.running && st.endAt),
    taskId: st.taskId || "",
    round: Number(st.round) || 0
  };
}

function patchState(patch) {
  Store.update("focus", (data) => ({
    ...data,
    state: { ...(data.state || {}), ...patch }
  }));
  emit();
}

function emit() {
  const snap = timerSnapshot();
  listeners.forEach((fn) => { try { fn(snap); } catch (error) { console.error(error); } });
}

function notifyTimer(message) {
  const settings = getSettings();
  if (!settings.notifyOnTimer) return;
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  try {
    new Notification("SnowFox · Fokus", { body: message, icon: NOTIFICATION_ICON, tag: "snowfox-focus" });
  } catch { /* Benachrichtigung nicht verfügbar */ }
}

// ---------- Klangkulisse ----------
function stopSound() {
  try { noiseSource?.stop(); } catch { /* ignore */ }
  noiseSource = null;
  noiseGain = null;
  noiseFilter = null;
  currentSound = "none";
}

function buildNoiseBuffer(ctx, type) {
  const seconds = 4;
  const length = ctx.sampleRate * seconds;
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  if (type === "brown") {
    let last = 0;
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.2;
    }
  } else {
    for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

function startSound(type) {
  if (type === "none") { stopSound(); return; }
  if (currentSound === type && audioCtx?.state === "running") return;
  stopSound();
  try {
    audioCtx ||= new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === "suspended") audioCtx.resume();
    const buffer = buildNoiseBuffer(audioCtx, type);
    noiseSource = audioCtx.createBufferSource();
    noiseSource.buffer = buffer;
    noiseSource.loop = true;
    noiseFilter = audioCtx.createBiquadFilter();
    if (type === "rain") {
      noiseFilter.type = "lowpass";
      noiseFilter.frequency.value = 1600;
      noiseFilter.Q.value = 0.4;
    } else {
      noiseFilter.type = "lowpass";
      noiseFilter.frequency.value = 520;
      noiseFilter.Q.value = 0.2;
    }
    noiseGain = audioCtx.createGain();
    noiseGain.gain.value = clamp(Number(focusSettings().soundVolume) || 0.3, 0.01, 1) * 0.5;
    noiseSource.connect(noiseFilter).connect(noiseGain).connect(audioCtx.destination);
    noiseSource.start();
    currentSound = type;
  } catch {
    stopSound();
  }
}

function syncSound() {
  const snap = timerSnapshot();
  const sound = snap.settings.sound || "none";
  if (snap.running && snap.mode === "focus" && sound !== "none") startSound(sound);
  else stopSound();
}

function setSoundVolume(value) {
  if (noiseGain) noiseGain.gain.value = clamp(Number(value) || 0.3, 0.01, 1) * 0.5;
}

// ---------- Timer-Steuerung ----------
function startTimer() {
  const snap = timerSnapshot();
  if (snap.running) return;
  let remaining = snap.remaining;
  if (remaining <= 0.5) remaining = snap.total;
  patchState({ running: true, endAt: Date.now() + remaining * 1000, remaining });
  syncSound();
  emit();
}

function pauseTimer() {
  const snap = timerSnapshot();
  if (!snap.running) return;
  const remaining = Math.max(0, (Number(snap.state.endAt) - Date.now()) / 1000);
  patchState({ running: false, endAt: null, remaining });
  stopSound();
  emit();
}

function resetTimer() {
  const snap = timerSnapshot();
  patchState({ running: false, endAt: null, remaining: snap.total });
  stopSound();
  emit();
}

function switchMode(mode, { autoStart = false } = {}) {
  if (!MODES[mode]) return;
  const settings = focusSettings();
  const total = modeMinutes(mode, settings) * 60;
  patchState({ mode, running: false, endAt: null, remaining: total });
  stopSound();
  if (autoStart) startTimer();
  emit();
}

function recordSession(snap, completed = true) {
  const task = (Store.get("tasks").tasks || []).find((t) => t.id === snap.taskId);
  const minutes = Math.max(1, Math.round(snap.total / 60));
  const session = {
    id: uid("focus"),
    mode: snap.mode,
    minutes,
    completed,
    taskId: snap.taskId || "",
    taskTitle: task?.title || "",
    endedAt: new Date().toISOString()
  };
  Store.update("focus", (data) => ({
    ...data,
    sessions: [session, ...(data.sessions || [])].slice(0, 120)
  }));
  if (snap.mode === "focus") {
    Store.bumpDaily("focusMin", minutes);
    Store.recordRecent({ type: "focus", id: session.id, title: `${minutes} Min. Fokus`, route: "#/fokus" });
  }
  return session;
}

function completeTimer() {
  const snap = timerSnapshot();
  if (!snap.running) return;
  recordSession(snap, true);
  const settings = focusSettings();
  const round = snap.mode === "focus" ? snap.round + 1 : snap.round;
  const nextMode = snap.mode === "focus"
    ? (round % Math.max(1, Number(settings.longEvery) || 4) === 0 ? "long" : "short")
    : "focus";
  const total = modeMinutes(nextMode, settings) * 60;
  patchState({ mode: nextMode, running: false, endAt: null, remaining: total, round });
  stopSound();
  const message = snap.mode === "focus"
    ? `Fokusblock beendet. ${MODES[nextMode].label} ist bereit.`
    : `Pause vorbei. Der nächste Fokusblock wartet.`;
  toast(message, "success", { duration: 7000 });
  notifyTimer(message);
  if (settings.autoStart) {
    setTimeout(() => {
      const fresh = timerSnapshot();
      if (!fresh.running) startTimer();
    }, 1200);
  }
  emit();
}

export function initFocusEngine() {
  if (engineStarted) return;
  engineStarted = true;
  engineTimer = setInterval(() => {
    const snap = timerSnapshot();
    if (snap.running && snap.remaining <= 0.2) {
      completeTimer();
      return;
    }
    if (snap.running) emit();
  }, 1000);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    const snap = timerSnapshot();
    if (snap.running && snap.remaining <= 0.2) completeTimer();
    else emit();
  });
  window.addEventListener("beforeunload", stopSound);
}

export function subscribeTimer(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// ---------- Ansicht ----------
function formatClock(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

function todaySessions(sessions) {
  return (sessions || []).filter((s) => todayKey(new Date(s.endedAt)) === todayKey());
}

function streak(sessions) {
  const days = new Set((sessions || []).filter((s) => s.mode === "focus").map((s) => todayKey(new Date(s.endedAt))));
  let count = 0;
  const cursor = new Date();
  for (let i = 0; i < 366; i += 1) {
    const key = todayKey(cursor);
    if (days.has(key)) count += 1;
    else if (i > 0) break;
    cursor.setDate(cursor.getDate() - 1);
  }
  return count;
}

function ringHtml(snap) {
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - snap.progress);
  return `
    <div class="focus-ring">
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <circle class="ring-bg" cx="60" cy="60" r="${radius}"></circle>
        <circle class="ring-fg" id="focus-ring-fg" cx="60" cy="60" r="${radius}" stroke-dasharray="${circumference.toFixed(2)}" stroke-dashoffset="${offset.toFixed(2)}"></circle>
      </svg>
      <div class="focus-time">
        <strong id="focus-time">${formatClock(snap.remaining)}</strong>
        <span id="focus-mode-label">${MODES[snap.mode].short} · Runde ${snap.round + 1}</span>
      </div>
    </div>
  `;
}

function mainCard(snap) {
  const tasks = (Store.get("tasks").tasks || []).filter((t) => !t.done);
  const task = tasks.find((t) => t.id === snap.taskId);
  const settings = snap.settings;
  const notification = ("Notification" in window) ? Notification.permission : "unsupported";
  return `
    <section class="card focus-main-card">
      <div class="focus-modes tabs">
        ${Object.entries(MODES).map(([id, mode]) => `<button class="tab ${snap.mode === id ? "active accent" : ""}" data-mode="${id}">${esc(mode.label)}</button>`).join("")}
      </div>
      ${ringHtml(snap)}
      <div class="focus-controls">
        <button class="btn btn-sm" data-focus-reset title="Zurücksetzen" aria-label="Zurücksetzen">${icon("rotate-ccw", 15)}</button>
        <button class="btn ${snap.running ? "" : "btn-primary"} btn-lg" data-focus-toggle>${icon(snap.running ? "pause" : "play", 17)} ${snap.running ? "Pause" : "Start"}</button>
        <button class="btn btn-sm" data-focus-skip title="Nächste Phase" aria-label="Nächste Phase">${icon("skip-forward", 15)}</button>
      </div>
      <div class="focus-task">
        <span class="tiny muted" style="flex:none">${icon("list-checks", 12)}</span>
        <select class="select input-sm" id="focus-task-select" aria-label="Aufgabe für diesen Fokusblock">
          <option value="">Ohne Aufgabe</option>
          ${tasks.map((t) => `<option value="${esc(t.id)}" ${t.id === snap.taskId ? "selected" : ""}>${esc(t.title)}</option>`).join("")}
        </select>
        ${task ? `<a class="icon-btn sm" href="#/aufgaben?q=${encodeURIComponent(task.title)}" aria-label="Aufgabe öffnen" title="Aufgabe öffnen">${icon("arrow-up-right", 13)}</a>` : ""}
      </div>
      <div class="focus-sound">
        <span class="tiny muted" style="flex:none">${icon("headphones", 12)}</span>
        <div class="sound-grid grow" style="margin:0">
          ${[["none", "Stille", "volume-x"], ["brown", "Braunes Rauschen", "waves"], ["rain", "Regen", "cloud-rain"]].map(([id, label, ic]) => `
            <button class="sound-btn ${(settings.sound || "none") === id ? "active" : ""}" data-sound="${id}">${icon(ic, 14)} ${label}</button>
          `).join("")}
        </div>
      </div>
      <p class="tiny muted" style="margin-top:12px;text-align:center">
        ${notification === "granted" ? "Benachrichtigungen sind erlaubt." : notification === "denied" ? "Benachrichtigungen sind im Browser blockiert." : "Tipp: Erlaube Benachrichtigungen, damit du das Ende auch in anderen Tabs bemerkst."}
      </p>
    </section>
  `;
}

function statsCard(snap) {
  const sessions = snap.data.sessions || [];
  const today = todaySessions(sessions).filter((s) => s.mode === "focus");
  const minutes = today.reduce((sum, s) => sum + (Number(s.minutes) || 0), 0);
  const allMinutes = sessions.filter((s) => s.mode === "focus").reduce((sum, s) => sum + (Number(s.minutes) || 0), 0);
  return `
    <section class="card">
      <div class="card-head"><span class="card-label">Fortschritt</span><span class="badge">${streak(sessions)} Tage Serie</span></div>
      <div class="focus-stats">
        <div class="focus-stat"><strong>${minutes}</strong><span>Minuten heute</span></div>
        <div class="focus-stat"><strong>${today.length}</strong><span>Blöcke heute</span></div>
        <div class="focus-stat"><strong>${Math.round(allMinutes / 60)}</strong><span>Stunden gesamt</span></div>
        <div class="focus-stat"><strong>${sessions.filter((s) => s.mode === "focus").length}</strong><span>Fokusblöcke</span></div>
      </div>
    </section>
  `;
}

function sessionsCard(snap) {
  const sessions = (snap.data.sessions || []).slice(0, 10);
  return `
    <section class="card">
      <div class="card-head"><span class="card-label">Sitzungen</span><span class="tiny muted">${(snap.data.sessions || []).length} gesamt</span></div>
      ${sessions.length ? `<div class="session-list">${sessions.map((s) => `
        <div class="list-row" style="min-height:42px;padding:6px 2px">
          <span class="file-icon" style="width:28px;height:28px">${icon(MODES[s.mode]?.icon || "timer", 13)}</span>
          <span class="list-main">
            <span class="list-title" style="font-size:12px">${esc(s.taskTitle || MODES[s.mode]?.label || "Fokus")}</span>
            <span class="list-sub">${s.minutes} Min. · ${fmtDateTime(s.endedAt)}</span>
          </span>
        </div>
      `).join("")}</div>` : `<p class="muted small">Noch keine Sitzung. Der erste Block wartet.</p>`}
    </section>
  `;
}

function settingsCard(snap) {
  const s = snap.settings;
  const settings = getSettings();
  return `
    <section class="card focus-settings">
      <div class="card-head"><span class="card-label">Einstellungen</span><a class="link-btn" href="#/einstellungen">Global</a></div>
      <div class="two-col" style="gap:8px">
        <div class="field" style="margin:0"><label for="focus-min">Fokus (Min.)</label><input class="input input-sm" type="number" min="1" max="180" id="focus-min" value="${esc(s.focusMin || 25)}"></div>
        <div class="field" style="margin:0"><label for="short-min">Kurze Pause</label><input class="input input-sm" type="number" min="1" max="60" id="short-min" value="${esc(s.shortMin || 5)}"></div>
        <div class="field" style="margin:0"><label for="long-min">Lange Pause</label><input class="input input-sm" type="number" min="1" max="120" id="long-min" value="${esc(s.longMin || 15)}"></div>
        <div class="field" style="margin:0"><label for="long-every">Lange Pause alle</label><input class="input input-sm" type="number" min="2" max="12" id="long-every" value="${esc(s.longEvery || 4)}"></div>
      </div>
      <div class="divider"></div>
      <label class="checkbox small" style="margin-bottom:10px"><input type="checkbox" id="focus-autostart" ${s.autoStart ? "checked" : ""}> Nächste Phase automatisch starten</label>
      <label class="checkbox small" style="margin-bottom:10px"><input type="checkbox" id="focus-notify" ${settings.notifyOnTimer ? "checked" : ""}> Benachrichtigung am Ende</label>
      <div class="field" style="margin:0">
        <label for="sound-volume">Klanglautstärke</label>
        <input type="range" id="sound-volume" min="0" max="100" value="${Math.round((Number(s.soundVolume) || 0.3) * 100)}" aria-label="Klanglautstärke">
      </div>
    </section>
  `;
}

function renderShell(view, snap) {
  view.innerHTML = `
    ${pageHead({
      kicker: "Konzentration",
      title: "Fokus",
      desc: "Arbeite in klaren Blöcken. Der Timer läuft weiter, wenn du den Raum wechselst – und erinnert dich, wenn es Zeit für eine Pause ist.",
      actions: `<a class="btn" href="#/aufgaben">${icon("list-checks", 14)} Aufgaben</a><button class="btn ${snap.running ? "" : "btn-primary"}" data-focus-toggle>${icon(snap.running ? "pause" : "play", 14)} ${snap.running ? "Pause" : "Start"}</button>`
    })}
    <div class="focus-layout">
      <div class="col" style="gap:var(--gap)" id="focus-main">${mainCard(snap)}</div>
      <aside class="focus-side" id="focus-side">
        ${statsCard(snap)}
        ${sessionsCard(snap)}
        ${settingsCard(snap)}
      </aside>
    </div>
  `;
}

function updateLive(view, snap) {
  const time = $("#focus-time", view);
  if (time) time.textContent = formatClock(snap.remaining);
  const label = $("#focus-mode-label", view);
  if (label) label.textContent = `${MODES[snap.mode].short} · Runde ${snap.round + 1}`;
  const ring = $("#focus-ring-fg", view);
  if (ring) {
    const circumference = 2 * Math.PI * 52;
    ring.setAttribute("stroke-dashoffset", (circumference * (1 - snap.progress)).toFixed(2));
  }
}

export async function mount(view, ctx) {
  let snap = timerSnapshot();
  let lastRunning = snap.running;
  let lastMode = snap.mode;

  renderShell(view, snap);

  const rerender = () => {
    const fresh = timerSnapshot();
    renderShell(view, fresh);
    lastRunning = fresh.running;
    lastMode = fresh.mode;
  };

  const unsubscribe = subscribeTimer((fresh) => {
    if (!view.isConnected) return;
    if (fresh.running !== lastRunning || fresh.mode !== lastMode) {
      rerender();
    } else {
      updateLive(view, fresh);
    }
  });

  if (ctx.query.start === "1") {
    if (!snap.running) startTimer();
  }
  if (ctx.query.task) {
    const task = (Store.get("tasks").tasks || []).find((t) => t.id === ctx.query.task);
    if (task) patchState({ taskId: task.id });
  }

  view.addEventListener("click", (event) => {
    if (event.target.closest("[data-focus-toggle]")) {
      const current = timerSnapshot();
      if (current.running) pauseTimer();
      else startTimer();
      return;
    }
    if (event.target.closest("[data-focus-reset]")) {
      resetTimer();
      toast("Timer zurückgesetzt.", "info", { duration: 1600 });
      return;
    }
    if (event.target.closest("[data-focus-skip]")) {
      const current = timerSnapshot();
      const next = current.mode === "focus" ? "short" : "focus";
      switchMode(next);
      return;
    }
    const mode = event.target.closest("[data-mode]")?.dataset.mode;
    if (mode) { switchMode(mode); return; }
    const sound = event.target.closest("[data-sound]")?.dataset.sound;
    if (sound) {
      Store.update("focus", (data) => ({ ...data, settings: { ...data.settings, sound } }));
      if (timerSnapshot().running) startSound(sound);
      rerender();
    }
  });

  view.addEventListener("change", (event) => {
    if (event.target.id === "focus-task-select") {
      patchState({ taskId: event.target.value });
      return;
    }
    const numeric = {
      "focus-min": ["focusMin", 1, 180],
      "short-min": ["shortMin", 1, 60],
      "long-min": ["longMin", 1, 120],
      "long-every": ["longEvery", 2, 12]
    }[event.target.id];
    if (numeric) {
      const [key, min, max] = numeric;
      const value = clamp(Number(event.target.value) || min, min, max);
      Store.update("focus", (data) => ({ ...data, settings: { ...data.settings, [key]: value } }));
      const current = timerSnapshot();
      if (!current.running) {
        const total = modeMinutes(current.mode) * 60;
        patchState({ remaining: total });
      }
      rerender();
      return;
    }
    if (event.target.id === "focus-autostart") {
      Store.update("focus", (data) => ({ ...data, settings: { ...data.settings, autoStart: event.target.checked } }));
      return;
    }
    if (event.target.id === "focus-notify") {
      const enabled = event.target.checked;
      Store.patch("settings", { notifyOnTimer: enabled });
      if (enabled && "Notification" in window && Notification.permission === "default") {
        Notification.requestPermission().then((permission) => {
          toast(permission === "granted" ? "Benachrichtigungen erlaubt." : "Benachrichtigungen nicht erlaubt.", permission === "granted" ? "success" : "info");
          rerender();
        });
      }
    }
  });

  view.addEventListener("input", (event) => {
    if (event.target.id !== "sound-volume") return;
    const value = clamp(Number(event.target.value) / 100, 0.01, 1);
    Store.update("focus", (data) => ({ ...data, settings: { ...data.settings, soundVolume: value } }));
    setSoundVolume(value);
  });

  view.addEventListener("keydown", (event) => {
    if (event.code !== "Space") return;
    const tag = event.target.tagName;
    if (["INPUT", "TEXTAREA", "SELECT", "BUTTON"].includes(tag)) return;
    event.preventDefault();
    if (timerSnapshot().running) pauseTimer();
    else startTimer();
  });

  return () => {
    unsubscribe();
    // Klang läuft absichtlich weiter, wenn der Fokusblock weiterläuft.
    if (!timerSnapshot().running) stopSound();
  };
}

export { startTimer, pauseTimer, resetTimer, switchMode };
