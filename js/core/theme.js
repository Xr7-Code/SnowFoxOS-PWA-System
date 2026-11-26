// Themes: Nightfox, Dayfox und automatisch nach Systemeinstellung.

import { getSettings, setSettings } from "./store.js";

const media = window.matchMedia("(prefers-color-scheme: dark)");
let bound = false;

export function resolveTheme(pref = getSettings().theme) {
  if (pref === "night" || pref === "day") return pref;
  return media.matches ? "night" : "day";
}

export function applyTheme(pref = getSettings().theme) {
  const resolved = resolveTheme(pref);
  const root = document.documentElement;
  root.dataset.theme = resolved;
  root.dataset.themePref = pref;
  const settings = getSettings();
  root.dataset.density = settings.density || "comfortable";
  root.dataset.reduceMotion = String(Boolean(settings.reduceMotion));
  document.body?.style.setProperty("--reading-size", `${settings.readingSize || 17}px`);

  const themeColor = resolved === "night" ? "#15161A" : "#F5F0E8";
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute("content", themeColor));
  const scheme = document.querySelector('meta[name="color-scheme"]');
  if (scheme) scheme.setAttribute("content", resolved === "night" ? "dark" : "light");
  return resolved;
}

export function initTheme() {
  applyTheme();
  if (!bound) {
    media.addEventListener?.("change", () => {
      if ((getSettings().theme || "auto") === "auto") applyTheme("auto");
    });
    document.addEventListener("snowfox:store", (event) => {
      if (event.detail?.name === "settings") applyTheme();
    });
    bound = true;
  }
}

export function setTheme(pref) {
  setSettings({ theme: pref });
  applyTheme(pref);
}

export function cycleTheme() {
  const order = ["auto", "night", "day"];
  const current = getSettings().theme || "auto";
  const next = order[(order.indexOf(current) + 1) % order.length];
  setTheme(next);
  return next;
}

export function themeLabel(pref = getSettings().theme) {
  return { auto: "Automatisch", night: "Nightfox", day: "Dayfox" }[pref] || "Automatisch";
}
