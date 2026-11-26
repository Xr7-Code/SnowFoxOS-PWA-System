// App-Registry: Reihenfolge, Navigation, Palette und Routing an einer Stelle.

import { mount as home } from "./home.js";
import { mount as music } from "./music.js";
import { mount as videos } from "./videos.js";
import { mount as library } from "./library.js";
import { mount as notes } from "./notes.js";
import { mount as tasks } from "./tasks.js";
import { mount as focus } from "./focus.js";
import { mount as learn } from "./learn.js";
import { mount as reader } from "./reader.js";
import { mount as tools } from "./tools.js";
import { mount as vault } from "./vault.js";
import { mount as settings } from "./settings.js";

export const APPS = [
  {
    id: "home",
    name: "Cockpit",
    desc: "Alles im Blick",
    subtitle: "Überblick",
    icon: "home",
    path: "/home",
    routes: ["/home", "/"],
    group: "Start",
    keywords: ["start", "übersicht", "dashboard", "cockpit"],
    mount: home
  },
  {
    id: "music",
    name: "Musik",
    desc: "Mixes, Radio & Suche",
    subtitle: (ctx) => (ctx?.params?.id ? "Playlist" : "Hören"),
    icon: "music",
    path: "/musik",
    routes: ["/musik", "/musik/playlist/:id"],
    group: "Medien",
    keywords: ["youtube music", "radio", "playlist", "mix", "hören", "songs"],
    mount: music
  },
  {
    id: "videos",
    name: "Videos",
    desc: "Kuratiert & Suche",
    subtitle: (ctx) => (ctx?.params?.id ? "Ansehen" : ctx?.path === "/videos/kanaele" ? "Kanäle" : "Entdecken"),
    icon: "videos",
    path: "/videos",
    routes: ["/videos", "/videos/kanaele", "/videos/watch/:id"],
    group: "Medien",
    keywords: ["youtube", "kuratiert", "kanäle", "lernen", "dokumentation", "video"],
    mount: videos
  },
  {
    id: "library",
    name: "Mediathek",
    desc: "Gespeichert & Verlauf",
    subtitle: "Sammlung",
    icon: "library",
    path: "/mediathek",
    routes: ["/mediathek"],
    group: "Medien",
    keywords: ["gespeichert", "verlauf", "dateien", "sammlung", "playlists"],
    mount: library
  },
  {
    id: "notes",
    name: "Notizen",
    desc: "Denken & Schreiben",
    subtitle: (ctx) => (ctx?.params?.id ? "Notiz" : "Schreiben"),
    icon: "notes",
    path: "/notizen",
    routes: ["/notizen", "/notizen/:id"],
    group: "Arbeit",
    keywords: ["notiz", "text", "markdown", "schreiben", "tagebuch", "gedanken"],
    mount: notes
  },
  {
    id: "tasks",
    name: "Aufgaben",
    desc: "Tun & Planen",
    subtitle: "Planen",
    icon: "tasks",
    path: "/aufgaben",
    routes: ["/aufgaben"],
    group: "Arbeit",
    keywords: ["todo", "aufgabe", "projekt", "plan", "erledigen"],
    mount: tasks
  },
  {
    id: "focus",
    name: "Fokus",
    desc: "Konzentration & Pausen",
    subtitle: "Timer",
    icon: "focus",
    path: "/fokus",
    routes: ["/fokus"],
    group: "Arbeit",
    keywords: ["pomodoro", "timer", "konzentration", "pause", "tiefe arbeit"],
    mount: focus
  },
  {
    id: "learn",
    name: "Wissen",
    desc: "Karteikarten & Wiederholen",
    subtitle: (ctx) => (ctx?.params?.id ? "Üben" : "Lernen"),
    icon: "learn",
    path: "/wissen",
    routes: ["/wissen", "/wissen/:id"],
    group: "Wissen",
    keywords: ["karteikarten", "lernen", "vokabeln", "wiederholen", "deck", "prüfung"],
    mount: learn
  },
  {
    id: "reader",
    name: "Reader",
    desc: "Artikel offline lesen",
    subtitle: (ctx) => (ctx?.params?.id ? "Lesen" : "Artikel"),
    icon: "reader",
    path: "/reader",
    routes: ["/reader", "/reader/:id"],
    group: "Wissen",
    keywords: ["lesen", "artikel", "offline", "text", "url", "später lesen"],
    mount: reader
  },
  {
    id: "tools",
    name: "Werkzeuge",
    desc: "Rechnen & Umwandeln",
    subtitle: "Helfer",
    icon: "tools",
    path: "/werkzeuge",
    routes: ["/werkzeuge"],
    group: "System",
    keywords: ["passwort", "einheiten", "prozent", "kontrast", "text", "rechner", "umrechnen"],
    mount: tools
  },
  {
    id: "vault",
    name: "Ablage",
    desc: "Dateien lokal speichern",
    subtitle: "Dateien",
    icon: "vault",
    path: "/ablage",
    routes: ["/ablage"],
    group: "System",
    keywords: ["dateien", "speicher", "upload", "download", "offline", "indexeddb"],
    mount: vault
  },
  {
    id: "settings",
    name: "Einstellungen",
    desc: "Design, Suche & Daten",
    subtitle: (ctx) => (ctx?.query?.section ? ctx.query.section : "System"),
    icon: "settings",
    path: "/einstellungen",
    routes: ["/einstellungen"],
    group: "System",
    keywords: ["einstellungen", "design", "theme", "backup", "export", "import", "api", "daten"],
    mount: settings
  }
];

export function getApp(id) {
  return APPS.find((app) => app.id === id) || null;
}
