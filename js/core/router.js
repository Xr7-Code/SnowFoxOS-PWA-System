// Hash-Router. Jede App bekommt einen Container und einen Kontext.

import { $, esc, parseQuery } from "./util.js";
import { icon } from "./icons.js";
import { pageHead } from "./ui.js";
import { Store } from "./store.js";

let apps = [];
let entries = [];
let current = null;
let cleanup = null;
let lastAppId = null;

function compile(pattern) {
  return pattern.split("/").filter(Boolean).map((part) => part.startsWith(":") ? { param: part.slice(1) } : { literal: part });
}

function match(entry, parts) {
  if (entry.segments.length !== parts.length) return null;
  const params = {};
  for (let i = 0; i < parts.length; i += 1) {
    const seg = entry.segments[i];
    if (seg.literal != null && seg.literal !== parts[i]) return null;
    if (seg.param) params[seg.param] = decodeURIComponent(parts[i]);
  }
  return params;
}

function parseHash() {
  let raw = location.hash.replace(/^#/, "") || "/home";
  if (!raw.startsWith("/")) raw = `/${raw}`;
  const qIndex = raw.indexOf("?");
  const path = qIndex >= 0 ? raw.slice(0, qIndex) : raw;
  const query = qIndex >= 0 ? parseQuery(raw) : {};
  const parts = path.split("/").filter(Boolean);
  return { path: `/${parts.join("/")}`, parts, query };
}

function setCrumbs(app, ctx) {
  const appEl = $("#crumb-app");
  const subEl = $("#crumb-sub");
  if (appEl) appEl.textContent = app.name;
  if (subEl) {
    let sub = typeof app.subtitle === "function" ? app.subtitle(ctx) : app.subtitle;
    if (!sub && ctx?.params?.id) sub = "Details";
    subEl.textContent = sub || "";
  }
  document.title = `${app.name} · SnowFox`;
}

function setActiveNav(appId) {
  document.querySelectorAll("[data-app-link]").forEach((el) => {
    el.classList.toggle("active", el.dataset.appLink === appId);
    if (el.dataset.appLink === appId) el.setAttribute("aria-current", "page");
    else el.removeAttribute("aria-current");
  });
}

function notFound(path) {
  const view = $("#view");
  if (!view) return;
  view.innerHTML = `
    ${pageHead({
      kicker: "404",
      title: "Diese Route gibt es nicht",
      desc: `Unter <span class="mono">${esc(path)}</span> liegt kein Raum. Vielleicht wurde die Adresse vertauscht.`
    })}
    <div class="empty">
      <div class="empty-icon">${icon("compass", 22)}</div>
      <h3>Zurück ins Cockpit</h3>
      <p>Von dort erreichst du alle Bereiche des SnowFox-Ökosystems.</p>
      <a class="btn btn-primary" href="#/home">${icon("house", 15)} Zum Cockpit</a>
    </div>
  `;
  document.title = "Nicht gefunden · SnowFox";
  setActiveNav("");
}

async function route() {
  const view = $("#view");
  if (!view) return;
  const { path, parts, query } = parseHash();
  let found = null;
  let params = {};
  for (const entry of entries) {
    const m = match(entry, parts);
    if (m) { found = entry; params = m; break; }
  }

  if (typeof cleanup === "function") {
    try { cleanup(); } catch (error) { console.error("[SnowFox] Cleanup fehlgeschlagen", error); }
    cleanup = null;
  }

  if (!found) {
    current = { app: null, ctx: { path, query, params } };
    lastAppId = null;
    notFound(path);
    window.scrollTo({ top: 0, behavior: "auto" });
    document.dispatchEvent(new CustomEvent("snowfox:route", { detail: current }));
    return;
  }

  const app = found.app;
  const ctx = {
    path,
    route: found.pattern,
    params,
    query,
    app,
    apps,
    view
  };

  current = { app, ctx };
  setCrumbs(app, ctx);
  setActiveNav(app.id);
  if (lastAppId !== app.id) {
    Store.recordLaunch(app.id);
    lastAppId = app.id;
  }

  view.innerHTML = "";
  try {
    const result = await app.mount(view, ctx);
    if (typeof result === "function") cleanup = result;
  } catch (error) {
    console.error(`[SnowFox] App »${app.id}« konnte nicht gerendert werden`, error);
    view.innerHTML = `
      ${pageHead({ kicker: "Fehler", title: app.name, desc: "Dieser Bereich konnte nicht geladen werden." })}
      <div class="empty">
        <div class="empty-icon">${icon("triangle-alert", 22)}</div>
        <h3>Etwas ist schiefgelaufen</h3>
        <p class="mono small">${esc(error?.message || String(error))}</p>
        <button class="btn" onclick="location.reload()">Neu laden</button>
      </div>
    `;
  }

  window.scrollTo({ top: 0, behavior: "auto" });
  document.dispatchEvent(new CustomEvent("snowfox:route", { detail: current }));
}

export function initRouter(appList) {
  apps = appList;
  entries = [];
  for (const app of apps) {
    const routes = app.routes?.length ? app.routes : [app.path];
    for (const pattern of routes) {
      entries.push({ app, pattern, segments: compile(pattern) });
    }
  }
  if (!location.hash || location.hash === "#") {
    history.replaceState(null, "", "#/home");
  }
  window.addEventListener("hashchange", route);
  document.addEventListener("click", (event) => {
    const link = event.target.closest("[data-go]");
    if (!link) return;
    event.preventDefault();
    const target = link.dataset.go;
    if (target) location.hash = target.startsWith("#") ? target : `#${target}`;
  });
  route();
}

export function refreshRoute() {
  return route();
}

export function currentRoute() {
  return current;
}

export function getApps() {
  return apps;
}
