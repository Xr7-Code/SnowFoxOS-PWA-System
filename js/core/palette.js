// Befehlspalette: Apps, Aktionen und lokale Inhalte an einem Ort.

import { $, esc, fmtDate, navigate, isYouTubeUrl } from "./util.js";
import { icon } from "./icons.js";
import { Store } from "./store.js";
import { toast } from "./ui.js";
import { cycleTheme } from "./theme.js";
import { Player } from "./player.js";
import { getPlaylists } from "./playlists.js";
import { MIXES } from "../../data/music.js";
import { exportBackup } from "./backup.js";

let apps = [];
let root = null;
let palette = null;
let input = null;
let resultsEl = null;
let items = [];
let active = 0;
let open = false;

function appCommands() {
  return apps.map((app) => ({
    id: `app:${app.id}`,
    title: app.name,
    sub: app.desc || app.subtitle || "",
    icon: app.icon,
    group: "Apps",
    keywords: `${app.name} ${app.desc || ""} ${(app.keywords || []).join(" ")}`,
    run: () => navigate(app.path)
  }));
}

function actionCommands() {
  return [
    {
      id: "action:new-note",
      title: "Neue Notiz",
      sub: "Leeren Editor öffnen",
      icon: "plus",
      group: "Aktionen",
      keywords: "notiz text schreiben neu",
      run: () => navigate("/notizen?new=1")
    },
    {
      id: "action:new-task",
      title: "Neue Aufgabe",
      sub: "Schnell etwas erfassen",
      icon: "plus",
      group: "Aktionen",
      keywords: "aufgabe todo task neu",
      run: () => navigate("/aufgaben?new=1")
    },
    {
      id: "action:focus",
      title: "Fokus starten",
      sub: "25 Minuten tiefe Arbeit",
      icon: "focus",
      group: "Aktionen",
      keywords: "pomodoro timer konzentration start",
      run: () => navigate("/fokus?start=1")
    },
    {
      id: "action:reader",
      title: "Artikel im Reader öffnen",
      sub: "URL einfügen und offline lesen",
      icon: "reader",
      group: "Aktionen",
      keywords: "lesen artikel url speichern",
      run: () => navigate("/reader?focus=url")
    },
    {
      id: "action:play-pause",
      title: Player.getState().playing ? "Wiedergabe pausieren" : "Wiedergabe fortsetzen",
      sub: Player.current()?.title || "Aktueller Titel",
      icon: Player.getState().playing ? "pause" : "play",
      group: "Player",
      keywords: "pause play musik player",
      run: () => Player.toggle()
    },
    {
      id: "action:player",
      title: "Großen Player öffnen",
      sub: Player.current()?.title || "Noch nichts ausgewählt",
      icon: "maximize-2",
      group: "Player",
      keywords: "player öffnen overlay",
      run: () => Player.openOverlay()
    },
    {
      id: "action:next",
      title: "Nächster Titel",
      sub: "Warteschlange weiterschalten",
      icon: "skip-forward",
      group: "Player",
      keywords: "weiter next skip",
      run: () => Player.next()
    },
    {
      id: "action:random-mix",
      title: "Überraschungs-Mix",
      sub: "Zufälliger kuratierter Mix",
      icon: "shuffle",
      group: "Player",
      keywords: "zufall mix musik",
      run: () => {
        const mix = MIXES[Math.floor(Math.random() * MIXES.length)];
        Player.play({
          type: "youtube",
          videoId: mix.videoId,
          title: mix.title,
          artist: mix.artist,
          thumb: `https://i.ytimg.com/vi/${mix.videoId}/mqdefault.jpg`,
          duration: mix.duration,
          audioOnly: true
        }, MIXES.map((m) => ({
          type: "youtube",
          videoId: m.videoId,
          title: m.title,
          artist: m.artist,
          thumb: `https://i.ytimg.com/vi/${m.videoId}/mqdefault.jpg`,
          duration: m.duration,
          audioOnly: true
        })));
      }
    },
    {
      id: "action:theme",
      title: "Design wechseln",
      sub: "Nightfox, Dayfox oder automatisch",
      icon: "sun-moon",
      group: "System",
      keywords: "theme design dunkel hell nightfox dayfox",
      run: () => {
        const next = cycleTheme();
        toast(`Design: ${next === "auto" ? "Automatisch" : next === "night" ? "Nightfox" : "Dayfox"}`, "success", { duration: 2200 });
      }
    },
    {
      id: "action:backup",
      title: "Backup exportieren",
      sub: "Alle lokalen Daten als JSON sichern",
      icon: "download",
      group: "System",
      keywords: "backup export daten sichern json",
      run: () => {
        exportBackup();
        toast("Backup wurde erstellt.", "success");
      }
    },
    {
      id: "action:settings-data",
      title: "Daten & Backup",
      sub: "Import, Export und Speicher",
      icon: "database",
      group: "System",
      keywords: "einstellungen daten backup speicher",
      run: () => navigate("/einstellungen?section=daten")
    }
  ];
}

function localCommands(query) {
  const q = query.toLowerCase();
  if (!q) return [];
  const out = [];
  const notes = (Store.get("notes").items || []).filter((n) =>
    `${n.title} ${n.body} ${(n.tags || []).join(" ")}`.toLowerCase().includes(q)
  ).slice(0, 4);
  notes.forEach((note) => out.push({
    id: `note:${note.id}`,
    title: note.title || "Ohne Titel",
    sub: `Notiz · ${fmtDate(note.updatedAt || note.createdAt)}`,
    icon: "notes",
    group: "Notizen",
    run: () => navigate(`/notizen/${note.id}`)
  }));

  const playlists = getPlaylists().filter((p) => `${p.name} ${p.desc}`.toLowerCase().includes(q)).slice(0, 3);
  playlists.forEach((p) => out.push({
    id: `playlist:${p.id}`,
    title: p.name,
    sub: `Playlist · ${p.items.length} Titel`,
    icon: "list-music",
    group: "Playlists",
    run: () => navigate(`/musik/playlist/${p.id}`)
  }));

  const tasks = (Store.get("tasks").tasks || []).filter((t) => t.title.toLowerCase().includes(q)).slice(0, 3);
  tasks.forEach((t) => out.push({
    id: `task:${t.id}`,
    title: t.title,
    sub: `Aufgabe${t.done ? " · erledigt" : ""}`,
    icon: "tasks",
    group: "Aufgaben",
    run: () => navigate(`/aufgaben?q=${encodeURIComponent(t.title)}`)
  }));

  if (isYouTubeUrl(query)) {
    out.unshift({
      id: "yt-link",
      title: "YouTube-Link abspielen",
      sub: query,
      icon: "youtube",
      group: "Direkt",
      run: () => navigate(`/videos/watch/${query}`)
    });
  } else if (/^https?:\/\//i.test(query)) {
    out.unshift({
      id: "reader-link",
      title: "Im Reader öffnen",
      sub: query,
      icon: "reader",
      group: "Direkt",
      run: () => navigate(`/reader?url=${encodeURIComponent(query)}`)
    });
  }

  return out;
}

function searchCommands(query) {
  const q = query.trim();
  const all = [...appCommands(), ...actionCommands()];
  if (!q) {
    return [...all.filter((x) => x.group === "Apps"), ...actionCommands()];
  }
  const lq = q.toLowerCase();
  const matched = all.filter((x) => `${x.title} ${x.sub} ${x.keywords}`.toLowerCase().includes(lq));
  const dynamic = [
    {
      id: "search:music",
      title: `Musik suchen: »${q}«`,
      sub: "YouTube Music über den Player",
      icon: "music",
      group: "Suchen",
      run: () => navigate(`/musik?q=${encodeURIComponent(q)}`)
    },
    {
      id: "search:videos",
      title: `Videos suchen: »${q}«`,
      sub: "Kuratierte Kanäle und YouTube",
      icon: "videos",
      group: "Suchen",
      run: () => navigate(`/videos?q=${encodeURIComponent(q)}`)
    },
    {
      id: "search:web",
      title: `Im Reader laden: »${q}«`,
      sub: "Wenn es eine URL ist, wird der Artikel geladen",
      icon: "globe",
      group: "Suchen",
      run: () => navigate(`/reader?url=${encodeURIComponent(q)}`)
    }
  ];
  return [...localCommands(q), ...matched, ...dynamic];
}

function groupItems(list) {
  const groups = [];
  for (const item of list) {
    let group = groups.find((g) => g.name === item.group);
    if (!group) { group = { name: item.group, items: [] }; groups.push(group); }
    group.items.push(item);
  }
  return groups;
}

function render(query = "") {
  items = searchCommands(query);
  active = Math.min(active, Math.max(0, items.length - 1));
  if (!items.length) {
    resultsEl.innerHTML = `<div class="np-queue-empty">Keine Treffer. Tippe weiter oder starte eine Suche.</div>`;
    return;
  }
  let index = -1;
  resultsEl.innerHTML = groupItems(items).map((group) => `
    <div class="palette-group-label">${esc(group.name)}</div>
    ${group.items.map((item) => {
      index += 1;
      return `
        <button class="palette-item ${index === active ? "active" : ""}" data-pi="${index}">
          <span class="p-icon">${icon(item.icon, 15)}</span>
          <span class="p-main">
            <span class="p-title">${esc(item.title)}</span>
            <span class="p-sub">${esc(item.sub || "")}</span>
          </span>
          <span class="p-enter">${icon("corner-down-left", 12)}</span>
        </button>
      `;
    }).join("")}
  `).join("");
  requestAnimationFrame(() => {
    resultsEl.querySelector(".palette-item.active")?.scrollIntoView({ block: "nearest" });
  });
}

function execute(index) {
  const item = items[index];
  if (!item) return;
  close();
  try {
    item.run();
  } catch (error) {
    toast(error?.message || "Aktion fehlgeschlagen.", "error");
  }
}

function openPalette(preset = "") {
  if (!root) return;
  open = true;
  palette.classList.add("open");
  palette.setAttribute("aria-hidden", "false");
  input.value = preset;
  active = 0;
  render(preset);
  setTimeout(() => {
    input.focus();
    input.select();
  }, 40);
}

function close() {
  if (!open) return;
  open = false;
  palette.classList.remove("open");
  palette.setAttribute("aria-hidden", "true");
  input.value = "";
}

export function initPalette(appList) {
  apps = appList;
  if (document.getElementById("palette-root")) return;
  root = document.createElement("div");
  root.id = "palette-root";
  root.innerHTML = `
    <div class="palette" id="palette" aria-hidden="true" role="dialog" aria-label="Befehlspalette">
      <div class="palette-box">
        <div class="palette-input-row">
          ${icon("search", 18)}
          <input class="palette-input" id="palette-input" placeholder="App, Aktion oder Inhalt suchen …" autocomplete="off" spellcheck="false">
          <kbd>Esc</kbd>
        </div>
        <div class="palette-results" id="palette-results"></div>
        <div class="palette-foot">
          <span><kbd>↑</kbd><kbd>↓</kbd> navigieren</span>
          <span><kbd>↵</kbd> öffnen</span>
          <span><kbd>Strg</kbd><kbd>K</kbd> schließen</span>
        </div>
      </div>
    </div>
  `;
  document.body.append(root);
  palette = document.getElementById("palette");
  input = document.getElementById("palette-input");
  resultsEl = document.getElementById("palette-results");

  input.addEventListener("input", () => {
    active = 0;
    render(input.value);
  });

  input.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      active = Math.min(items.length - 1, active + 1);
      render(input.value);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      active = Math.max(0, active - 1);
      render(input.value);
    } else if (event.key === "Enter") {
      event.preventDefault();
      execute(active);
    } else if (event.key === "Escape") {
      event.preventDefault();
      close();
    }
  });

  resultsEl.addEventListener("mousemove", (event) => {
    const btn = event.target.closest("[data-pi]");
    if (!btn) return;
    const idx = Number(btn.dataset.pi);
    if (idx !== active) {
      active = idx;
      resultsEl.querySelectorAll(".palette-item").forEach((el) => el.classList.toggle("active", Number(el.dataset.pi) === active));
    }
  });

  resultsEl.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-pi]");
    if (btn) execute(Number(btn.dataset.pi));
  });

  palette.addEventListener("click", (event) => {
    if (event.target === palette) close();
  });

  document.addEventListener("keydown", (event) => {
    const mod = event.ctrlKey || event.metaKey;
    if (mod && event.key.toLowerCase() === "k") {
      event.preventDefault();
      if (open) close();
      else openPalette();
    } else if (event.key === "Escape" && open) {
      close();
    }
  });

  document.addEventListener("snowfox:route", () => close());
  window.addEventListener("snowfox:open-palette", (event) => openPalette(event.detail?.query || ""));
}

export function openCommandPalette(query = "") {
  openPalette(query);
}
