// Cockpit: der zentrale Einstieg in das SnowFox-Ökosystem.

import { $, esc, fmtDate, fmtTime, greeting, fmtBytes, navigate, clamp } from "../core/util.js";
import { icon } from "../core/icons.js";
import { Store, getSettings } from "../core/store.js";
import { Player } from "../core/player.js";
import { fileUsage } from "../core/db.js";
import { exportBackup, backupAgeText } from "../core/backup.js";
import { openCommandPalette } from "../core/palette.js";
import { toast } from "../core/ui.js";
import { MOODS, MIXES } from "../../data/music.js";
import { TIPS } from "../../data/tips.js";
import { trackFromMix } from "./helpers.js";

function nowTrack() {
  return Player.current();
}

function focusSnapshot() {
  const data = Store.get("focus");
  const st = data.state || {};
  const settings = data.settings || {};
  const total = Math.max(1, ({ focus: settings.focusMin || 25, short: settings.shortMin || 5, long: settings.longMin || 15 }[st.mode] || 25) * 60);
  let remaining = Number(st.remaining) || total;
  if (st.running && st.endAt) remaining = Math.max(0, (Number(st.endAt) - Date.now()) / 1000);
  return { data, st, total, remaining, running: Boolean(st.running) };
}

function nextTasks() {
  const tasks = (Store.get("tasks").tasks || []).filter((t) => !t.done);
  return tasks.sort((a, b) => {
    const ad = a.due ? new Date(a.due).getTime() : Infinity;
    const bd = b.due ? new Date(b.due).getTime() : Infinity;
    if (ad !== bd) return ad - bd;
    return (b.priority || 0) - (a.priority || 0);
  }).slice(0, 4);
}

function tipIndex() {
  const settings = getSettings();
  const seen = settings.seenTips || [];
  const candidates = TIPS.map((_, i) => i).filter((i) => !seen.includes(i));
  const pool = candidates.length ? candidates : TIPS.map((_, i) => i);
  return pool[Math.floor(Math.random() * pool.length)];
}

function nowHtml() {
  const track = nowTrack();
  if (!track) {
    return `
      <div class="now-empty">
        <div class="big-icon">${icon("music", 34)}</div>
        <h3>Der Raum ist still.</h3>
        <p>Starte einen kuratierten Mix oder suche direkt auf YouTube Music. Die Wiedergabe läuft im offiziellen Player.</p>
        <div class="row wrap" style="gap:6px">
          <button class="btn btn-primary" data-random-mix>${icon("play", 14)} Überraschungs-Mix</button>
          <a class="btn" href="#/musik">${icon("music", 14)} Musik öffnen</a>
        </div>
      </div>
    `;
  }
  return `
    <div class="now-art">${track.thumb ? `<img src="${esc(track.thumb)}" alt="">` : icon(track.type === "radio" ? "radio" : "music", 28)}</div>
    <div class="now-info">
      <div class="media-meta" style="margin-bottom:5px">${esc(track.type === "youtube" ? (track.audioOnly ? "YouTube Music" : "YouTube Video") : track.type === "radio" ? "Live-Radio" : "Lokale Datei")}</div>
      <h3 class="clamp-2">${esc(track.title)}</h3>
      <p>${esc(track.artist || track.channel || "")}</p>
      <div class="now-actions">
        <button class="btn btn-sm" data-now-toggle>${icon(Player.getState().playing ? "pause" : "play", 13)} ${Player.getState().playing ? "Pause" : "Weiter"}</button>
        <button class="btn btn-sm" data-open-player>${icon("maximize-2", 13)} Player</button>
        <a class="btn btn-sm" href="#/mediathek">${icon("library", 13)} Mediathek</a>
      </div>
    </div>
  `;
}

function focusHtml() {
  const { st, total, remaining, running } = focusSnapshot();
  const minutes = Math.floor(remaining / 60);
  const seconds = Math.floor(remaining % 60);
  const mode = { focus: "Fokus", short: "Kurze Pause", long: "Lange Pause" }[st.mode] || "Fokus";
  const pct = clamp(100 - (remaining / total) * 100, 0, 100);
  return `
    <div class="focus-widget">
      <div class="row-between">
        <div class="focus-widget-time">${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}</div>
        <span class="badge ${running ? "ok" : ""}">${running ? "läuft" : "bereit"}</span>
      </div>
      <div class="focus-widget-state">${esc(mode)} · Runde ${(st.round || 0) + 1}</div>
      <div class="focus-widget-bar"><span style="width:${pct}%"></span></div>
      <div class="widget-actions">
        <a class="btn btn-sm ${running ? "" : "btn-primary"}" href="#/fokus${running ? "" : "?start=1"}">${icon(running ? "timer" : "play", 13)} ${running ? "Timer öffnen" : "Fokus starten"}</a>
        <a class="btn btn-sm" href="#/aufgaben">${icon("tasks", 13)} Aufgaben</a>
      </div>
    </div>
  `;
}

function tasksHtml() {
  const tasks = nextTasks();
  if (!tasks.length) {
    return `<div class="empty" style="min-height:160px;border:0;padding:20px 0">
      <div class="empty-icon">${icon("check", 20)}</div>
      <h3>Alles erledigt</h3>
      <p>Keine offenen Aufgaben. Zeit für etwas Neues.</p>
      <a class="btn btn-sm" href="#/aufgaben?new=1">${icon("plus", 13)} Aufgabe anlegen</a>
    </div>`;
  }
  return `<div class="task-mini">${tasks.map((t) => {
    const overdue = t.due && new Date(t.due).getTime() < Date.now() && !t.done;
    return `
      <div class="task-mini-row">
        <input type="checkbox" data-task-toggle="${esc(t.id)}" aria-label="${esc(t.title)} erledigen">
        <span class="t">${esc(t.title)}</span>
        ${t.due ? `<span class="d ${overdue ? "overdue" : ""}">${overdue ? "überfällig" : fmtDate(t.due)}</span>` : ""}
      </div>
    `;
  }).join("")}</div>`;
}

function moodsHtml() {
  return `<div class="mood-mini">${MOODS.slice(0, 5).map((mood) => `
    <button data-mood="${esc(mood.id)}">
      <span class="mi">${icon(mood.icon, 14)}</span>
      <span class="mm"><b>${esc(mood.name)}</b><span>${esc(mood.desc)}</span></span>
      ${icon("play", 13)}
    </button>
  `).join("")}</div>`;
}

function storageHtml(files) {
  const total = Store.totalSize();
  const pct = clamp((total / (5 * 1024 * 1024)) * 100, 0.4, 100);
  const stats = Store.get("stats");
  const modules = Object.entries(Store.sizes()).sort((a, b) => b[1] - a[1]).slice(0, 3);
  return `
    <div class="storage-card">
      <div class="row-between">
        <span class="card-label">Lokaler Speicher</span>
        <span class="mono small muted">${fmtBytes(total)}</span>
      </div>
      <div class="bar"><span style="width:${pct}%"></span></div>
      <div class="storage-legend">
        <span>localStorage</span>
        <span>${fmtBytes(files.bytes)} Dateien</span>
      </div>
      <div class="divider"></div>
      <div class="system-line"><span>Backup</span><span>${esc(backupAgeText(stats.lastBackup))}</span></div>
      <div class="system-line"><span>Dateien in der Ablage</span><span>${files.count}</span></div>
      <div class="system-line system-line-stack"><span>Größte Module</span><span>${modules.map(([n, b]) => `${n} ${fmtBytes(b)}`).join(" · ")}</span></div>
      <div class="widget-actions" style="margin-top:12px">
        <button class="btn btn-sm" data-backup-now>${icon("download", 13)} Backup</button>
        <a class="btn btn-sm" href="#/einstellungen?section=daten">${icon("database", 13)} Daten</a>
      </div>
    </div>
  `;
}

function recentHtml() {
  const stats = Store.get("stats");
  const notes = (Store.get("notes").items || []).slice().sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || ""))).slice(0, 2);
  const reader = (Store.get("reader").items || []).slice(0, 2);
  const history = (Store.get("library").history || []).slice(0, 3);
  const entries = [];
  history.forEach((t) => entries.push({
    icon: t.type === "radio" ? "radio" : t.type === "video" ? "film" : "music",
    label: t.title,
    sub: "Zuletzt gehört",
    href: t.type === "youtube" ? (t.audioOnly ? "#/musik" : "#/videos") : "#/mediathek"
  }));
  notes.forEach((n) => entries.push({ icon: "notes", label: n.title || "Notiz", sub: "Notiz", href: `#/notizen/${n.id}` }));
  reader.forEach((a) => entries.push({ icon: "reader", label: a.title, sub: "Reader", href: `#/reader/${a.id}` }));
  const recentApps = (stats.recent || []).filter((x) => x.app).slice(0, 2);
  recentApps.forEach((x) => entries.push({ icon: "app", label: x.title || x.app, sub: "Zuletzt geöffnet", href: x.route || "#/home" }));
  if (!entries.length) {
    return `<p class="muted small">Sobald du Notizen, Artikel oder Musik öffnest, erscheinen sie hier. Alles bleibt lokal.</p>`;
  }
  return `<div class="recent-strip">${entries.slice(0, 7).map((e) => `
    <a class="recent-chip" href="${esc(e.href)}">${icon(e.icon === "app" ? "sparkles" : e.icon, 13)} <span class="truncate" style="max-width:220px">${esc(e.label)}</span><span class="tiny muted">${esc(e.sub)}</span></a>
  `).join("")}</div>`;
}

function appsHtml(apps) {
  return `<div class="app-grid">${apps.map((app) => `
    <a class="app-tile" href="#${esc(app.path)}">
      <span class="app-icon">${icon(app.icon, 19)}</span>
      <span>
        <span class="name">${esc(app.name)}</span>
        <span class="desc">${esc(app.desc || "")}</span>
      </span>
    </a>
  `).join("")}</div>`;
}

function heroHtml(tip, apps = []) {
  const settings = getSettings();
  const welcome = !settings.onboarded ? `
    <div class="card card-accent mb-16" style="display:flex;align-items:flex-start;gap:14px;flex-wrap:wrap">
      <span class="app-icon lg">${icon("snowflake", 22)}</span>
      <div class="grow">
        <div class="card-title">Willkommen bei SnowFox.</div>
        <p class="small muted" style="margin-top:4px;max-width:70ch">Ein ruhiges Zuhause für Musik, Notizen, Lesen, Lernen und konzentriertes Arbeiten. Kein Konto, kein Server, keine Werbung. Alles bleibt in deinem Browser.</p>
      </div>
      <div class="row wrap" style="gap:6px">
        <button class="btn btn-primary btn-sm" data-dismiss-welcome>${icon("check", 13)} Verstanden</button>
        <a class="btn btn-sm" href="#/einstellungen?section=daten">${icon("database", 13)} Backup einrichten</a>
      </div>
    </div>` : "";
  return `
    ${welcome}
    <section class="hero">
      <div class="hero-top">
        <div>
          <div class="hero-date">${esc(fmtDate(new Date(), true))}</div>
          <h1>${greeting()}<span class="dot">.</span></h1>
          <p class="hero-sub">Dein Ökosystem für Hören, Lesen, Denken und Tun. Wähle einen Raum – der Rest bleibt im Hintergrund.</p>
        </div>
        <div class="hero-clock" id="hero-clock">${fmtTime(new Date())}</div>
      </div>
      <button class="hero-search" data-open-palette>
        ${icon("search", 16)}
        <span>App, Aktion oder Inhalt suchen …</span>
        <kbd>Strg K</kbd>
      </button>
      <div class="quick-row">
        <button class="chip" data-quick="random">${icon("shuffle", 12)} Überraschungs-Mix</button>
        <button class="chip" data-quick="focus">${icon("timer", 12)} Fokus starten</button>
        <button class="chip" data-quick="note">${icon("plus", 12)} Neue Notiz</button>
        <a class="chip" href="#/reader?focus=url">${icon("reader", 12)} Artikel lesen</a>
        <a class="chip" href="#/werkzeuge">${icon("wrench", 12)} Werkzeuge</a>
      </div>
    </section>

    <div class="bento">
      <section class="card now-card span-7">
        <div class="card-head">
          <span class="card-label">Jetzt läuft</span>
          <span class="row" style="gap:4px">
            <a class="link-btn" href="#/mediathek">Verlauf</a>
          </span>
        </div>
        <div class="now-body" id="now-body">${nowHtml()}</div>
      </section>

      <section class="card span-5">
        <div class="card-head">
          <span class="card-label">Fokus</span>
          <a class="link-btn" href="#/fokus">Öffnen</a>
        </div>
        <div id="focus-widget">${focusHtml()}</div>
      </section>

      <section class="card span-4">
        <div class="card-head">
          <span class="card-label">Aufgaben</span>
          <a class="link-btn" href="#/aufgaben">Alle</a>
        </div>
        <div id="tasks-mini">${tasksHtml()}</div>
      </section>

      <section class="card span-4">
        <div class="card-head">
          <span class="card-label">Stimmungen</span>
          <a class="link-btn" href="#/musik">Musik</a>
        </div>
        ${moodsHtml()}
      </section>

      <section class="card span-4" id="storage-card">
        <div class="card-head">
          <span class="card-label">System</span>
          <span class="badge">lokal</span>
        </div>
        ${storageHtml({ count: 0, bytes: 0 })}
      </section>

      <section class="card span-12">
        <div class="card-head">
          <span class="card-label">Zuletzt</span>
          <span class="tiny muted">nur auf diesem Gerät</span>
        </div>
        <div id="recent-strip">${recentHtml()}</div>
      </section>

      <section class="span-12">
        <div class="section-head">
          <h2 class="section-title">${icon("layout-grid", 14)} Alle Räume</h2>
          <span class="tiny muted">${apps.length} Apps · ein Ökosystem</span>
        </div>
        ${appsHtml(apps.filter((app) => app.id !== "home"))}
      </section>

      <section class="card span-12" style="display:flex;gap:12px;align-items:flex-start">
        <span class="app-icon">${icon("sparkles", 18)}</span>
        <div class="grow">
          <div class="card-label">Tipp</div>
          <p class="small" style="margin-top:4px;line-height:1.6" id="tip-text">${esc(tip)}</p>
        </div>
        <button class="btn btn-sm" data-tip-next>${icon("refresh-cw", 12)} Nächster Tipp</button>
      </section>
    </div>
  `;
}

function playRandomMix() {
  const start = Math.floor(Math.random() * MIXES.length);
  const queue = MIXES.map(trackFromMix);
  Player.playQueue(queue, start);
}

function playMood(moodId) {
  const mood = MOODS.find((m) => m.id === moodId);
  if (!mood) return;
  const mixes = MIXES.filter((m) => m.mood.toLowerCase() === mood.name.toLowerCase());
  if (mixes.length) {
    Player.playQueue(mixes.map(trackFromMix), 0);
    toast(`Stimmung: ${mood.name}`, "success", { duration: 1800 });
  } else {
    navigate(`/musik?mood=${encodeURIComponent(mood.id)}`);
  }
}

export async function mount(view, ctx) {
  const apps = ctx.apps || [];
  let tip = TIPS[tipIndex()];
  view.innerHTML = heroHtml(tip, apps);
  let files = { count: 0, bytes: 0 };
  const unsubs = [];

  const rerenderNow = () => {
    const el = $("#now-body", view);
    if (el) el.innerHTML = nowHtml();
  };
  const rerenderFocus = () => {
    const el = $("#focus-widget", view);
    if (el) el.innerHTML = focusHtml();
  };
  const rerenderTasks = () => {
    const el = $("#tasks-mini", view);
    if (el) el.innerHTML = tasksHtml();
  };
  const rerenderRecent = () => {
    const el = $("#recent-strip", view);
    if (el) el.innerHTML = recentHtml();
  };
  const rerenderStorage = () => {
    const el = $("#storage-card", view);
    if (el) {
      el.innerHTML = `<div class="card-head"><span class="card-label">System</span><span class="badge">lokal</span></div>${storageHtml(files)}`;
    }
  };

  unsubs.push(Player.subscribe(rerenderNow));
  unsubs.push(Store.on("tasks", rerenderTasks));
  unsubs.push(Store.on("focus", rerenderFocus));
  unsubs.push(Store.on("notes", rerenderRecent));
  unsubs.push(Store.on("reader", rerenderRecent));
  unsubs.push(Store.on("library", () => { rerenderRecent(); rerenderNow(); }));

  try {
    files = await fileUsage();
    rerenderStorage();
  } catch {
    // IndexedDB ist optional; die Karte bleibt bei null.
  }

  const clockTimer = setInterval(() => {
    const el = $("#hero-clock", view);
    if (el) el.textContent = fmtTime(new Date());
    if (focusSnapshot().running) rerenderFocus();
  }, 1000);

  view.addEventListener("click", (event) => {
    if (event.target.closest("[data-open-palette]")) {
      openCommandPalette();
      return;
    }
    const quick = event.target.closest("[data-quick]")?.dataset.quick;
    if (quick) {
      if (quick === "random") playRandomMix();
      else if (quick === "focus") navigate("/fokus?start=1");
      else if (quick === "note") navigate("/notizen?new=1");
      return;
    }
    if (event.target.closest("[data-random-mix]")) { playRandomMix(); return; }
    if (event.target.closest("[data-open-player]")) { Player.openOverlay(); return; }
    if (event.target.closest("[data-now-toggle]")) { Player.toggle(); return; }
    const taskBtn = event.target.closest("[data-task-toggle]");
    if (taskBtn) {
      const id = taskBtn.dataset.taskToggle;
      Store.update("tasks", (data) => ({
        ...data,
        tasks: data.tasks.map((t) => t.id === id ? { ...t, done: true, completedAt: new Date().toISOString() } : t)
      }));
      Store.bumpDaily("tasksDone");
      toast("Aufgabe erledigt.", "success", { duration: 1800 });
      rerenderTasks();
      return;
    }
    const moodBtn = event.target.closest("[data-mood]");
    if (moodBtn) { playMood(moodBtn.dataset.mood); return; }
    if (event.target.closest("[data-backup-now]")) {
      exportBackup();
      toast("Backup wurde erstellt.", "success");
      rerenderStorage();
      return;
    }
    if (event.target.closest("[data-tip-next]")) {
      tip = TIPS[(TIPS.indexOf(tip) + 1) % TIPS.length];
      const el = $("#tip-text", view);
      if (el) el.textContent = tip;
      const settings = getSettings();
      const idx = TIPS.indexOf(tip);
      Store.patch("settings", { seenTips: [...new Set([...(settings.seenTips || []), idx])].slice(-8) });
      return;
    }
    if (event.target.closest("[data-dismiss-welcome]")) {
      Store.patch("settings", { onboarded: true });
      event.target.closest(".card")?.remove();
    }
  });

  return () => {
    unsubs.forEach((fn) => { try { fn(); } catch { /* ignore */ } });
    clearInterval(clockTimer);
  };
}
