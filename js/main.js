// Bootstrap: Shell aufbauen, Theme, Player, Router, Palette und PWA verbinden.

import { $, $$, clamp, esc, fmtBytes, fmtClock, navigate } from "./core/util.js";
import { icon } from "./core/icons.js";
import { Store } from "./core/store.js";
import { initTheme, cycleTheme, themeLabel } from "./core/theme.js";
import { initRouter } from "./core/router.js";
import { initPlayer, Player } from "./core/player.js";
import { initPalette, openCommandPalette } from "./core/palette.js";
import { initFocusEngine } from "./apps/focus.js";
import { toast } from "./core/ui.js";
import { storageEstimate } from "./core/db.js";
import { APPS } from "./apps/index.js";

const MOBILE_APPS = ["home", "music", "videos", "notes", "tasks"];
let deferredPrompt = null;
let storageTimer = null;

function groupApps() {
  const order = ["Start", "Medien", "Arbeit", "Wissen", "System"];
  const groups = new Map(order.map((name) => [name, []]));
  APPS.forEach((app) => {
    const group = app.group || "System";
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push(app);
  });
  return [...groups.entries()].filter(([, apps]) => apps.length);
}

function navBadge(appId) {
  if (appId === "tasks") return `<span class="nav-badge" data-nav-badge="tasks" hidden></span>`;
  if (appId === "reader") return `<span class="nav-badge" data-nav-badge="reader" hidden></span>`;
  if (appId === "focus") return `<span class="nav-badge live" data-nav-badge="focus" hidden>live</span>`;
  return "";
}

function buildSidebar() {
  const nav = $("#sidebar-nav");
  if (!nav) return;
  nav.innerHTML = groupApps().map(([group, apps]) => `
    <div class="nav-group">
      <div class="nav-label">${esc(group)}</div>
      ${apps.map((app) => `
        <a class="nav-item" href="#${esc(app.path)}" data-app-link="${esc(app.id)}" title="${esc(app.desc || app.name)}">
          ${icon(app.icon, 17)}
          <span>${esc(app.name)}</span>
          ${navBadge(app.id)}
        </a>
      `).join("")}
    </div>
  `).join("");
  const chevron = $("#profile-chevron");
  if (chevron) chevron.innerHTML = icon("chevron-right", 15);
}

function buildMobileNav() {
  const nav = $("#mobile-nav");
  if (!nav) return;
  const apps = MOBILE_APPS.map((id) => APPS.find((app) => app.id === id)).filter(Boolean);
  nav.innerHTML = apps.map((app) => `
    <button type="button" data-mobile-app="${esc(app.id)}" aria-label="${esc(app.name)}">
      ${icon(app.icon, 20)}
      <span>${esc(app.name)}</span>
    </button>
  `).join("");
}

function fillTopbar() {
  const menu = $("#menu-btn");
  if (menu) menu.innerHTML = icon("menu", 20);
  const search = $("#search-trigger");
  if (search) search.innerHTML = `${icon("search", 15)}<span>App, Aktion oder Inhalt suchen …</span><kbd>Strg K</kbd>`;
  const theme = $("#theme-btn");
  if (theme) theme.innerHTML = icon("sun-moon", 18);
  const settings = $("#settings-btn");
  if (settings) settings.innerHTML = icon("settings", 18);
  const install = $("#install-btn");
  if (install) install.innerHTML = `${icon("download", 14)} Installieren`;
}

function updateOnline() {
  const offline = !navigator.onLine;
  const pill = $("#net-pill");
  if (pill) {
    pill.classList.toggle("hidden", !offline);
    pill.textContent = "offline";
  }
  document.documentElement.classList.toggle("is-offline", offline);
}

function updateClock() {
  const clock = $("#clock-top");
  if (clock) clock.textContent = fmtClock(new Date());
}

async function updateStorageMini() {
  const value = $("#storage-mini-value");
  const bar = $("#storage-mini-bar");
  if (!value || !bar) return;
  const local = Store.totalSize();
  value.textContent = fmtBytes(local);
  let percent = clamp((local / (5 * 1024 * 1024)) * 100, 0, 100);
  try {
    const est = await storageEstimate();
    if (est.quota) percent = clamp((est.usage / est.quota) * 100, 0, 100);
  } catch { /* IndexedDB optional */ }
  bar.style.width = `${Math.max(1, percent).toFixed(1)}%`;
  bar.parentElement?.setAttribute("title", `${percent.toFixed(1)} % des Browser-Speichers belegt`);
}

function scheduleStorageUpdate() {
  clearTimeout(storageTimer);
  storageTimer = setTimeout(updateStorageMini, 120);
}

function updateNavBadges() {
  const openTasks = (Store.get("tasks").tasks || []).filter((task) => !task.done).length;
  const unread = (Store.get("reader").items || []).filter((item) => !item.readAt && !item.archived).length;
  const focusState = Store.get("focus").state || {};
  const focusRunning = Boolean(focusState.running && focusState.endAt && Number(focusState.endAt) > Date.now());
  const set = (name, count, live = false) => {
    const badge = document.querySelector(`[data-nav-badge="${name}"]`);
    if (!badge) return;
    if (live) {
      badge.hidden = false;
      badge.classList.add("live");
      badge.textContent = "live";
      return;
    }
    badge.hidden = !count;
    badge.textContent = count > 99 ? "99+" : String(count || "");
  };
  set("tasks", openTasks);
  set("reader", unread);
  set("focus", 0, focusRunning);
}

function updateMobileActive(appId) {
  $$("#mobile-nav [data-mobile-app]").forEach((btn) => {
    const active = btn.dataset.mobileApp === appId;
    btn.classList.toggle("active", active);
    if (active) btn.setAttribute("aria-current", "page");
    else btn.removeAttribute("aria-current");
  });
}

function closeDrawer() {
  document.body.classList.remove("drawer-open");
  $("#menu-btn")?.setAttribute("aria-expanded", "false");
}

function openDrawer() {
  document.body.classList.add("drawer-open");
  $("#menu-btn")?.setAttribute("aria-expanded", "true");
}

function setupInstall() {
  const button = $("#install-btn");
  const updateButton = () => {
    if (!button) return;
    button.classList.toggle("hidden", !window.snowfoxInstallAvailable);
  };
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredPrompt = event;
    window.snowfoxInstallAvailable = true;
    updateButton();
  });
  window.snowfoxInstall = async () => {
    if (!deferredPrompt) return false;
    deferredPrompt.prompt();
    try {
      const choice = await deferredPrompt.userChoice;
      const accepted = choice?.outcome === "accepted";
      if (accepted) toast("SnowFox wird installiert.", "success");
      deferredPrompt = null;
      window.snowfoxInstallAvailable = false;
      updateButton();
      return accepted;
    } catch {
      return false;
    }
  };
  window.addEventListener("appinstalled", () => {
    window.snowfoxInstallAvailable = false;
    updateButton();
    Store.patch("stats", { installed: true });
    toast("SnowFox ist installiert.", "success");
  });
  if (matchMedia("(display-mode: standalone)").matches || navigator.standalone) {
    button?.classList.add("hidden");
  }
  updateButton();
}

function setupEvents() {
  $("#menu-btn")?.addEventListener("click", () => {
    if (document.body.classList.contains("drawer-open")) closeDrawer();
    else openDrawer();
  });
  $("#drawer-backdrop")?.addEventListener("click", closeDrawer);

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && document.body.classList.contains("drawer-open")) closeDrawer();
  });

  document.addEventListener("click", (event) => {
    if (event.target.closest("[data-open-palette]")) {
      event.preventDefault();
      openCommandPalette();
      return;
    }
    const mobile = event.target.closest("[data-mobile-app]")?.dataset.mobileApp;
    if (mobile) {
      const app = APPS.find((item) => item.id === mobile);
      if (app) navigate(app.path);
      return;
    }
    if (event.target.closest("#theme-btn")) {
      const next = cycleTheme();
      toast(`Design: ${themeLabel(next)}`, "success", { duration: 1800 });
    }
  });

  $("#install-btn")?.addEventListener("click", async (event) => {
    event.stopPropagation();
    if (typeof window.snowfoxInstall === "function") await window.snowfoxInstall();
    else toast("Öffne das Browser-Menü und wähle »App installieren«.", "info");
  });

  window.addEventListener("online", () => {
    updateOnline();
    toast("Wieder online. Suche und YouTube sind verfügbar.", "success", { duration: 2200 });
  });
  window.addEventListener("offline", () => {
    updateOnline();
    toast("Offline. Notizen, Aufgaben, Ablage und gespeicherte Artikel bleiben verfügbar.", "info", { duration: 4000 });
  });

  document.addEventListener("snowfox:route", (event) => {
    closeDrawer();
    updateMobileActive(event.detail?.app?.id || "");
    updateNavBadges();
    scheduleStorageUpdate();
  });

  document.addEventListener("snowfox:store", (event) => {
    if (["tasks", "reader", "focus", "stats", "settings", "library", "player"].includes(event.detail?.name)) {
      updateNavBadges();
    }
    scheduleStorageUpdate();
  });

  document.addEventListener("snowfox:quota", () => {
    toast("Der lokale Speicher ist voll. Exportiere ein Backup und räume alte Daten auf.", "error", { duration: 7000 });
  });

  Player.subscribe(() => updateNavBadges());

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      updateClock();
      updateNavBadges();
      scheduleStorageUpdate();
    }
  });
}

function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  if (!["http:", "https:"].includes(location.protocol)) return;
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").then((reg) => {
      reg.addEventListener("updatefound", () => {
        const worker = reg.installing;
        worker?.addEventListener("statechange", () => {
          if (worker.state === "installed" && navigator.serviceWorker.controller) {
            toast("Eine neue Version ist bereit.", "info", {
              duration: 8000,
              action: {
                label: "Neu laden",
                onClick: () => {
                  worker.postMessage({ type: "SKIP_WAITING" });
                  location.reload();
                }
              }
            });
          }
        });
      });
    }).catch((error) => {
      console.warn("[SnowFox] Service Worker konnte nicht registriert werden", error);
    });
  });
}

function boot() {
  initTheme();
  fillTopbar();
  buildSidebar();
  buildMobileNav();
  setupInstall();
  updateOnline();
  updateClock();
  setInterval(updateClock, 15000);

  initPlayer();
  initPalette(APPS);
  initFocusEngine();
  setupEvents();
  initRouter(APPS);

  updateStorageMini();
  setInterval(updateStorageMini, 60000);
  registerServiceWorker();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", boot, { once: true });
} else {
  boot();
}
