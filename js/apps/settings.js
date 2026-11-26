// Einstellungen: Darstellung, Suchquellen, Player, Daten und App-Verwaltung.

import { $, clamp, esc, fmtBytes, fmtDate } from "../core/util.js";
import { icon } from "../core/icons.js";
import { Store, MODULES, getSettings } from "../core/store.js";
import { applyTheme, themeLabel } from "../core/theme.js";
import { Player } from "../core/player.js";
import { pageHead, toast, confirmDialog, openModal } from "../core/ui.js";
import { exportBackup, exportModule, readBackupFile, importBackup, backupAgeText } from "../core/backup.js";
import { checkProviders } from "../core/yt.js";
import { clearSearchCache } from "../core/yt.js";
import { storageEstimate, fileUsage, clearFiles } from "../core/db.js";
import { refreshRoute } from "../core/router.js";

const APP_VERSION = "1.0.0";

const SECTIONS = [
  { id: "darstellung", label: "Darstellung", icon: "sun-moon" },
  { id: "suche", label: "Suche & Player", icon: "search" },
  { id: "daten", label: "Daten & Backup", icon: "database" },
  { id: "app", label: "App & Info", icon: "info" }
];

function themeCards(current) {
  const themes = [
    { id: "auto", label: "Automatisch", sub: "System folgen", swatch: "linear-gradient(90deg, #15161A 0 50%, #F5F0E8 50% 100%)", dot: "#9B59B6" },
    { id: "night", label: "Nightfox", sub: "Dunkel", swatch: "#15161A", dot: "#9B59B6" },
    { id: "day", label: "Dayfox", sub: "Hell", swatch: "#F5F0E8", dot: "#B5651D" }
  ];
  return `<div class="theme-cards">${themes.map((theme) => `
    <button class="theme-card ${current === theme.id ? "active" : ""}" data-theme-pref="${theme.id}" aria-pressed="${current === theme.id}">
      <span class="theme-swatch" style="background:${theme.swatch}"><i style="background:${theme.dot}"></i></span>
      <b>${theme.label}</b>
      <span>${theme.sub}</span>
    </button>
  `).join("")}</div>`;
}

function moduleRows() {
  const sizes = Store.sizes();
  return Object.entries(MODULES).map(([name, meta]) => {
    const bytes = sizes[name] || 0;
    return `
      <div class="settings-row">
        <div class="sr-main">
          <div class="sr-title">${esc(meta.label)}</div>
          <div class="sr-desc">${esc(meta.desc)} · ${fmtBytes(bytes)}</div>
        </div>
        <div class="sr-control">
          <label class="checkbox tiny" style="margin:0"><input type="checkbox" data-export-module-check="${name}" checked> wählen</label>
          <button class="btn btn-sm" data-export-module="${name}" title="Dieses Modul exportieren">${icon("download", 12)}</button>
        </div>
      </div>
    `;
  }).join("");
}

function storageOverview(state) {
  const total = Store.totalSize();
  const moduleSizes = Object.entries(Store.sizes()).sort((a, b) => b[1] - a[1]).slice(0, 6);
  const max = Math.max(1, ...moduleSizes.map(([, bytes]) => bytes));
  const quota = state.estimate.quota || 0;
  const usage = state.estimate.usage || 0;
  const percent = quota ? clamp((usage / quota) * 100, 0, 100) : 0;
  return `
    <div class="settings-card">
      <div class="row-between" style="align-items:flex-end">
        <div>
          <div class="sr-title">Lokaler Speicher</div>
          <div class="sr-desc">${fmtBytes(total)} in localStorage · ${fmtBytes(state.files.bytes)} in ${state.files.count} Dateien</div>
        </div>
        <span class="badge">${quota ? `${percent.toFixed(1)} % belegt` : "offline"}</span>
      </div>
      <div class="storage-list">
        ${moduleSizes.map(([name, bytes]) => `
          <div class="storage-item">
            <span>${esc(MODULES[name]?.label || name)}</span>
            <span class="bar"><span style="width:${Math.max(2, (bytes / max) * 100).toFixed(1)}%"></span></span>
            <span class="val">${fmtBytes(bytes)}</span>
          </div>
        `).join("")}
      </div>
      <div class="storage-legend"><span>Browser-Kontingent${quota ? `: ${fmtBytes(quota)}` : " unbekannt"}</span><span>${fmtBytes(usage)} genutzt</span></div>
      <p class="tiny muted mt-12">Dateien in der Ablage liegen in IndexedDB und sind nicht Teil der JSON-Backups. Wichtige Dateien zusätzlich herunterladen.</p>
    </div>
  `;
}

function importPanel(state) {
  if (!state.importPayload) {
    return `
      <div class="empty" style="border:0;padding:24px 10px">
        <div class="empty-icon">${icon("upload", 20)}</div>
        <h3>Backup auswählen</h3>
        <p>Wähle eine SnowFox-JSON-Datei. Du kannst anschließend festlegen, welche Module übernommen werden.</p>
        <button class="btn btn-primary" data-pick-backup>${icon("folder-open", 14)} Datei wählen</button>
      </div>
    `;
  }
  const check = state.importCheck;
  return `
    <div class="row-between wrap mb-12" style="gap:8px">
      <div>
        <div class="sr-title">Backup vom ${fmtDate(check.exportedAt || new Date())}</div>
        <div class="sr-desc">${check.modules.length} Module · Version ${check.version}</div>
      </div>
      <button class="btn btn-sm" data-cancel-import>${icon("x", 12)} Verwerfen</button>
    </div>
    <div class="settings-row">
      <div class="sr-main"><div class="sr-title">Import-Modus</div><div class="sr-desc">»Ersetzen« überschreibt die gewählten Module. »Zusammenführen« behält vorhandene Einträge und ergänzt neue.</div></div>
      <div class="sr-control">
        <select class="select input-sm" id="import-mode">
          <option value="replace">Ersetzen</option>
          <option value="merge">Zusammenführen</option>
        </select>
      </div>
    </div>
    ${check.modules.map((name) => `
      <label class="checkbox small" style="display:flex;margin:8px 0;gap:8px;align-items:center">
        <input type="checkbox" data-import-module="${name}" checked>
        <span>${esc(MODULES[name]?.label || name)} <span class="muted tiny">· ${esc(MODULES[name]?.desc || "")}</span></span>
      </label>
    `).join("")}
    <div class="settings-actions">
      <button class="btn btn-primary" data-run-import>${icon("upload", 14)} Import starten</button>
    </div>
  `;
}

function renderProviderResults(results) {
  if (!results.length) return "";
  return `<div class="list mt-12">${results.map((result) => `
    <div class="list-row" style="min-height:40px">
      <span class="file-icon" style="width:28px;height:28px">${icon(result.id === "api" ? "key-round" : "server", 13)}</span>
      <span class="list-main">
        <span class="list-title" style="font-size:12px">${esc(result.name)}</span>
        <span class="list-sub">${esc(result.detail || "")}</span>
      </span>
      <span class="list-side"><span class="badge ${result.ok === true ? "ok" : result.ok === false ? "err" : "warn"}">${result.ok === true ? "bereit" : result.ok === false ? "Fehler" : "optional"}</span></span>
    </div>
  `).join("")}</div>`;
}

function render(state) {
  const view = $("#view");
  if (!view) return;
  const settings = getSettings();
  const currentTheme = settings.theme || "auto";
  const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  const canInstall = Boolean(window.snowfoxInstallAvailable);
  const backup = Store.get("stats").lastBackup;
  view.innerHTML = `
    ${pageHead({
      kicker: "System",
      title: "Einstellungen",
      desc: "Design, Suchquellen und Daten. SnowFox speichert alles in diesem Browser – du entscheidest, was wohin geht.",
      actions: `<button class="btn" data-export-all>${icon("download", 14)} Backup erstellen</button>`
    })}
    <div class="settings-layout">
      <nav class="settings-nav" aria-label="Einstellungsbereiche">
        ${SECTIONS.map((section) => `<button class="link-btn" data-scroll="${section.id}" style="justify-content:flex-start">${icon(section.icon, 13)} ${section.label}</button>`).join("")}
      </nav>
      <div>
        <section class="settings-section" id="set-darstellung">
          <h2>${icon("sun-moon", 18)} Darstellung</h2>
          <p>Zwei Farben, zwei Themes. Nightfox für dunkle Räume, Dayfox für Tageslicht – oder automatisch nach Systemeinstellung.</p>
          <div class="settings-card">
            ${themeCards(currentTheme)}
            <div class="divider"></div>
            <div class="settings-row">
              <div class="sr-main"><div class="sr-title">Dichte</div><div class="sr-desc">Kompakt zeigt mehr Inhalt, bequem lässt mehr Luft.</div></div>
              <div class="sr-control">
                <select class="select input-sm" id="set-density">
                  <option value="comfortable" ${(settings.density || "comfortable") === "comfortable" ? "selected" : ""}>Bequem</option>
                  <option value="compact" ${settings.density === "compact" ? "selected" : ""}>Kompakt</option>
                </select>
              </div>
            </div>
            <div class="settings-row">
              <div class="sr-main"><div class="sr-title">Bewegung reduzieren</div><div class="sr-desc">Deaktiviert Animationen und weiche Übergänge.</div></div>
              <div class="sr-control"><label class="checkbox" style="margin:0"><input type="checkbox" id="set-motion" ${settings.reduceMotion ? "checked" : ""}></label></div>
            </div>
            <div class="settings-row">
              <div class="sr-main"><div class="sr-title">Lesegröße im Reader</div><div class="sr-desc">Gilt für gespeicherte Artikel. Aktuell ${settings.readingSize || 17} px.</div></div>
              <div class="sr-control"><input type="range" id="set-reading" min="14" max="24" value="${settings.readingSize || 17}" style="width:170px"></div>
            </div>
          </div>
        </section>

        <section class="settings-section" id="set-suche">
          <h2>${icon("search", 18)} Suche & Player</h2>
          <p>YouTube-Suche und Wiedergabe. SnowFox extrahiert keine Streams – abgespielt wird im offiziellen YouTube-IFrame-Player.</p>
          <div class="settings-card">
            <div class="settings-row">
              <div class="sr-main"><div class="sr-title">Suchquelle</div><div class="sr-desc">Automatisch nutzt den API-Schlüssel, falls vorhanden, sonst öffentliche Piped-Instanzen.</div></div>
              <div class="sr-control">
                <select class="select input-sm" id="set-provider">
                  <option value="auto" ${(settings.provider || "auto") === "auto" ? "selected" : ""}>Automatisch</option>
                  <option value="api" ${settings.provider === "api" ? "selected" : ""}>YouTube Data API</option>
                  <option value="piped" ${settings.provider === "piped" ? "selected" : ""}>Piped</option>
                </select>
              </div>
            </div>
            <div class="settings-row">
              <div class="sr-main"><div class="sr-title">YouTube-API-Schlüssel <span class="badge">optional</span></div><div class="sr-desc">Eigener Data-API-v3-Schlüssel für zuverlässigere Suche. Wird nur lokal gespeichert.</div></div>
              <div class="sr-control">
                <input class="input input-sm mono" id="set-apikey" type="password" placeholder="AIza…" value="${esc(settings.apiKey || "")}" autocomplete="off" spellcheck="false" style="min-width:200px">
                <button class="icon-btn sm" data-toggle-key aria-label="Schlüssel anzeigen" title="Anzeigen">${icon("eye", 13)}</button>
              </div>
            </div>
            <div class="settings-row">
              <div class="sr-main"><div class="sr-title">Eigene Piped-Instanz</div><div class="sr-desc">Optional. Ohne Angabe werden die mitgelieferten Instanzen versucht.</div></div>
              <div class="sr-control"><input class="input input-sm mono" id="set-piped" placeholder="https://piped.example" value="${esc(settings.pipedBase || "")}" spellcheck="false" style="min-width:200px"></div>
            </div>
            <div class="settings-row">
              <div class="sr-main"><div class="sr-title">Quellen testen</div><div class="sr-desc">Prüft API-Schlüssel und Piped-Erreichbarkeit. Es werden keine Suchanfragen gespeichert.</div></div>
              <div class="sr-control"><button class="btn btn-sm" data-test-providers>${icon("refresh-cw", 12)} Testen</button></div>
            </div>
          </div>
          <div id="provider-results">${renderProviderResults([])}</div>

          <div class="settings-card mt-16">
            <div class="settings-row">
              <div class="sr-main"><div class="sr-title">Lautstärke</div><div class="sr-desc">Gilt für YouTube, Radio und lokale Dateien.</div></div>
              <div class="sr-control"><input type="range" id="set-volume" min="0" max="100" value="${Math.round((settings.volume ?? 0.8) * 100)}" style="width:170px"></div>
            </div>
            <div class="settings-row">
              <div class="sr-main"><div class="sr-title">Nächsten Titel automatisch starten</div><div class="sr-desc">Am Ende eines Titels die Warteschlange weiterführen.</div></div>
              <div class="sr-control"><label class="checkbox" style="margin:0"><input type="checkbox" id="set-autoplay" ${settings.autoplayNext !== false ? "checked" : ""}></label></div>
            </div>
            <div class="settings-row">
              <div class="sr-main"><div class="sr-title">Warteschlange merken</div><div class="sr-desc">Beim nächsten Start den letzten Titel und die Warteschlange wiederherstellen.</div></div>
              <div class="sr-control"><label class="checkbox" style="margin:0"><input type="checkbox" id="set-remember" ${settings.rememberQueue !== false ? "checked" : ""}></label></div>
            </div>
          </div>
        </section>

        <section class="settings-section" id="set-daten">
          <h2>${icon("database", 18)} Daten & Backup</h2>
          <p>Alles liegt lokal. Ein Backup ist eine JSON-Datei mit den gewählten Modulen – Dateien aus der Ablage lädst du separat herunter.</p>
          ${storageOverview(state)}
          <div class="divider"></div>
          <div class="settings-card mt-16">
            <div class="row-between wrap" style="gap:8px">
              <div>
                <div class="sr-title">Module exportieren</div>
                <div class="sr-desc" id="backup-age-desc">Wähle, was in die Backup-Datei soll. Letztes Backup: ${esc(backupAgeText(backup))}.</div>
              </div>
              <div class="settings-actions" style="margin:0">
                <button class="btn btn-sm" data-select-all>Alle</button>
                <button class="btn btn-sm" data-select-none>Keine</button>
              </div>
            </div>
            <div class="mt-12">${moduleRows()}</div>
            <div class="settings-actions">
              <button class="btn btn-primary" data-export-selected>${icon("download", 14)} Auswahl exportieren</button>
              <button class="btn" data-export-all>${icon("archive", 14)} Alles exportieren</button>
            </div>
          </div>

          <div class="settings-card mt-16" id="import-panel">${importPanel(state)}</div>
          <input type="file" id="import-file" accept="application/json,.json" hidden>
        </section>

        <section class="settings-section" id="set-app">
          <h2>${icon("info", 18)} App & Info</h2>
          <p>SnowFox ist eine installierbare PWA. Nach der Installation startet sie in einem eigenen Fenster und lädt die Oberfläche aus dem Cache.</p>
          <div class="settings-card">
            <div class="settings-row">
              <div class="sr-main"><div class="sr-title">Installation</div><div class="sr-desc">${standalone ? "SnowFox läuft bereits als installierte App." : canInstall ? "Der Browser bietet die Installation an." : "Öffne die Seite im Browser-Menü und wähle »App installieren« oder »Zum Startbildschirm hinzufügen«."}</div></div>
              <div class="sr-control">
                ${standalone ? `<span class="badge ok">installiert</span>` : `<button class="btn btn-sm btn-primary" data-install ${canInstall ? "" : "disabled"}>${icon("smartphone", 12)} Installieren</button>`}
                <button class="icon-btn sm" data-install-help aria-label="Installationshilfe" title="Installationshilfe">${icon("circle-help", 14)}</button>
              </div>
            </div>
            <div class="settings-row">
              <div class="sr-main"><div class="sr-title">Offline-Cache</div><div class="sr-desc">Die Oberfläche und die zuletzt geladenen Dateien werden zwischengespeichert. YouTube und Radio brauchen weiterhin Netz.</div></div>
              <div class="sr-control"><button class="btn btn-sm" data-check-update>${icon("refresh-cw", 12)} Aktualisieren</button></div>
            </div>
            <div class="settings-row">
              <div class="sr-main"><div class="sr-title">Version</div><div class="sr-desc">SnowFox ${APP_VERSION} · statische PWA · kein Konto, kein Server.</div></div>
              <div class="sr-control"><span class="badge">lokal</span></div>
            </div>
            <div class="settings-row">
              <div class="sr-main"><div class="sr-title">Über dieses Projekt</div><div class="sr-desc">Musik, Videos, Notizen, Aufgaben, Fokus, Lernen, Reader und Ablage in einem ruhigen Ökosystem. Inspiriert von Rofi und Polybar.</div></div>
              <div class="sr-control"><button class="link-btn" data-about>${icon("info", 12)} Mehr</button></div>
            </div>
          </div>

          <div class="settings-card danger-zone mt-16">
            <h2 style="font-size:16px;margin-bottom:4px">${icon("triangle-alert", 16)} Zurücksetzen</h2>
            <p class="small muted" style="margin-bottom:12px">Löscht lokale Daten. Ein Backup vorher ist eine gute Idee.</p>
            <div class="settings-actions">
              <button class="btn btn-sm" data-reset-settings>${icon("rotate-ccw", 12)} Einstellungen zurücksetzen</button>
              <button class="btn btn-sm btn-danger" data-reset-all>${icon("trash-2", 12)} Alle Daten löschen</button>
            </div>
          </div>
        </section>

        <p class="tiny muted" style="margin-top:24px">SnowFox · ${new Date().getFullYear()} · gebaut für ruhige Räume. Keine Telemetrie, keine Werbung, keine Cloud.</p>
      </div>
    </div>
  `;
}

export async function mount(view, ctx) {
  const state = {
    estimate: { usage: 0, quota: 0 },
    files: { count: 0, bytes: 0 },
    importPayload: null,
    importCheck: null
  };

  const loadStorage = async () => {
    try {
      const [estimate, usage] = await Promise.all([storageEstimate(), fileUsage()]);
      state.estimate = estimate;
      state.files = { count: usage.count, bytes: usage.bytes };
    } catch {
      state.estimate = { usage: 0, quota: 0 };
      state.files = { count: 0, bytes: 0 };
    }
  };

  await loadStorage();
  render(state);

  if (ctx.query.section) {
    setTimeout(() => {
      document.getElementById(`set-${ctx.query.section}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 60);
  }

  const rerenderImport = () => {
    const panel = $("#import-panel", view);
    if (panel) panel.innerHTML = importPanel(state);
  };

  view.addEventListener("click", async (event) => {
    const theme = event.target.closest("[data-theme-pref]")?.dataset.themePref;
    if (theme) {
      Store.patch("settings", { theme });
      applyTheme(theme);
      view.querySelectorAll("[data-theme-pref]").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.themePref === theme);
        btn.setAttribute("aria-pressed", String(btn.dataset.themePref === theme));
      });
      toast(`Design: ${themeLabel(theme)}`, "success", { duration: 1600 });
      return;
    }
    const scroll = event.target.closest("[data-scroll]")?.dataset.scroll;
    if (scroll) {
      document.getElementById(`set-${scroll}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    if (event.target.closest("[data-toggle-key]")) {
      const input = $("#set-apikey", view);
      if (!input) return;
      const show = input.type === "password";
      input.type = show ? "text" : "password";
      const btn = event.target.closest("[data-toggle-key]");
      btn.innerHTML = icon(show ? "eye-off" : "eye", 13);
      btn.setAttribute("aria-label", show ? "Schlüssel verbergen" : "Schlüssel anzeigen");
      return;
    }
    if (event.target.closest("[data-test-providers]")) {
      const btn = event.target.closest("[data-test-providers]");
      btn.disabled = true;
      btn.innerHTML = `<span class="spinner" style="width:12px;height:12px"></span> Prüfe …`;
      const results = await checkProviders();
      const box = $("#provider-results", view);
      if (box) box.innerHTML = renderProviderResults(results);
      btn.disabled = false;
      btn.innerHTML = `${icon("refresh-cw", 12)} Testen`;
      toast("Suchquellen geprüft.", "info", { duration: 1800 });
      return;
    }
    if (event.target.closest("[data-export-all]")) {
      exportBackup();
      toast("Backup wurde erstellt.", "success");
      const desc = $("#backup-age-desc", view);
      if (desc) desc.textContent = `Wähle, was in die Backup-Datei soll. Letztes Backup: ${backupAgeText(Store.get("stats").lastBackup)}.`;
      return;
    }
    if (event.target.closest("[data-export-selected]")) {
      const names = [...view.querySelectorAll("[data-export-module-check]:checked")].map((el) => el.dataset.exportModuleCheck);
      if (!names.length) { toast("Bitte mindestens ein Modul auswählen.", "warn"); return; }
      exportBackup(names);
      toast(`${names.length} ${names.length === 1 ? "Modul" : "Module"} exportiert.`, "success");
      return;
    }
    const exportName = event.target.closest("[data-export-module]")?.dataset.exportModule;
    if (exportName) {
      exportModule(exportName);
      toast(`»${MODULES[exportName]?.label || exportName}« exportiert.`, "success");
      return;
    }
    if (event.target.closest("[data-select-all]")) {
      view.querySelectorAll("[data-export-module-check]").forEach((el) => { el.checked = true; });
      return;
    }
    if (event.target.closest("[data-select-none]")) {
      view.querySelectorAll("[data-export-module-check]").forEach((el) => { el.checked = false; });
      return;
    }
    if (event.target.closest("[data-pick-backup]")) {
      $("#import-file", view)?.click();
      return;
    }
    if (event.target.closest("[data-cancel-import]")) {
      state.importPayload = null;
      state.importCheck = null;
      rerenderImport();
      return;
    }
    if (event.target.closest("[data-run-import]")) {
      if (!state.importPayload) return;
      const names = [...view.querySelectorAll("[data-import-module]:checked")].map((el) => el.dataset.importModule);
      if (!names.length) { toast("Bitte mindestens ein Modul auswählen.", "warn"); return; }
      const mode = $("#import-mode", view)?.value || "replace";
      const ok = await confirmDialog({
        title: "Backup importieren?",
        message: `${names.length} ${names.length === 1 ? "Modul wird" : "Module werden"} ${mode === "replace" ? "ersetzt" : "zusammengeführt"}. Ein Neuladen der Oberfläche folgt.`,
        confirmText: "Importieren"
      });
      if (!ok) return;
      try {
        const result = importBackup(state.importPayload, { mode, names });
        toast(`${result.count} ${result.count === 1 ? "Modul" : "Module"} importiert.`, "success");
        state.importPayload = null;
        state.importCheck = null;
        setTimeout(() => refreshRoute(), 400);
      } catch (error) {
        toast(error.message, "error");
      }
      return;
    }
    if (event.target.closest("[data-install]")) {
      const fn = window.snowfoxInstall;
      if (typeof fn === "function") {
        const accepted = await fn();
        if (accepted) toast("SnowFox wird installiert.", "success");
      } else {
        toast("Die Installation wird von diesem Browser nicht direkt angeboten.", "info");
      }
      return;
    }
    if (event.target.closest("[data-install-help]")) {
      openModal({
        title: "SnowFox installieren",
        subtitle: "Eine installierte PWA startet schneller und hat ein eigenes Fenster.",
        body: `
          <div class="col" style="gap:14px">
            <div><strong>Chrome, Edge, Brave</strong><p class="small muted">Adressleiste → Installationssymbol oder Menü → »App installieren«.</p></div>
            <div><strong>Firefox (Desktop)</strong><p class="small muted">Menü → »Weitere Werkzeuge« → »App installieren«, sofern verfügbar. Alternativ als Lesezeichen öffnen.</p></div>
            <div><strong>Android</strong><p class="small muted">Menü → »Zum Startbildschirm hinzufügen« oder »App installieren«.</p></div>
            <div><strong>iPhone / iPad</strong><p class="small muted">Teilen-Symbol → »Zum Home-Bildschirm«.</p></div>
            <p class="tiny muted">Die Installation braucht eine sichere Herkunft (HTTPS oder localhost).</p>
          </div>
        `,
        footer: `<button class="btn btn-primary" data-close-modal>Verstanden</button>`
      });
      return;
    }
    if (event.target.closest("[data-check-update]")) {
      try {
        const reg = await navigator.serviceWorker?.getRegistration();
        if (reg) {
          await reg.update();
          toast("Cache wird im Hintergrund aktualisiert.", "success");
        } else {
          toast("Kein Service Worker aktiv. Die App läuft trotzdem online.", "info");
        }
      } catch {
        toast("Aktualisierung nicht möglich.", "warn");
      }
      return;
    }
    if (event.target.closest("[data-about]")) {
      openModal({
        title: "Über SnowFox",
        subtitle: "Ein ruhiges, lokales Ökosystem.",
        body: `
          <div class="col" style="gap:12px">
            <p class="small">SnowFox bündelt Musik, Videos, Notizen, Aufgaben, Fokus, Lernen, Lesen und Dateien in einer installierbaren Web-App. Die Oberfläche ist von Rofi und Polybar inspiriert: zwei Farben, klare Kanten, wenig Ablenkung.</p>
            <p class="small">Die YouTube-Wiedergabe nutzt den offiziellen IFrame-Player. Es werden keine Streams extrahiert oder heruntergeladen. Suche und Artikel-Extraktion laufen über öffentliche Dienste; dabei wird die jeweilige Anfrage an diese Dienste gesendet.</p>
            <p class="small">Alle eigenen Daten bleiben in localStorage und IndexedDB dieses Browsers. Ein Backup ist eine JSON-Datei, die du selbst verwahrst.</p>
            <div class="code-block">SnowFox ${APP_VERSION}
Statische PWA · kein Backend · keine Telemetrie
Themes: Nightfox #15161A / #9B59B6 · Dayfox #F5F0E8 / #B5651D</div>
          </div>
        `,
        footer: `<button class="btn btn-primary" data-close-modal>Schließen</button>`
      });
      return;
    }
    if (event.target.closest("[data-reset-settings]")) {
      const ok = await confirmDialog({
        title: "Einstellungen zurücksetzen?",
        message: "Design, Suchquellen, Player- und Fokus-Einstellungen werden auf die Standardwerte gesetzt. Notizen, Aufgaben und Dateien bleiben erhalten.",
        confirmText: "Zurücksetzen",
        danger: true
      });
      if (!ok) return;
      Store.reset("settings");
      applyTheme("auto");
      toast("Einstellungen zurückgesetzt.", "success");
      setTimeout(() => refreshRoute(), 300);
      return;
    }
    if (event.target.closest("[data-reset-all]")) {
      const ok = await confirmDialog({
        title: "Wirklich alles löschen?",
        message: "Notizen, Aufgaben, Playlists, Lernfortschritt, Verlauf, Einstellungen und alle Dateien in der Ablage werden dauerhaft entfernt. Das kann nicht rückgängig gemacht werden.",
        confirmText: "Alles löschen",
        danger: true
      });
      if (!ok) return;
      try {
        Store.resetAll();
        await clearFiles();
        clearSearchCache();
        toast("Alle lokalen Daten wurden gelöscht.", "info");
        setTimeout(() => location.reload(), 500);
      } catch (error) {
        toast(error.message, "error");
      }
    }
  });

  view.addEventListener("change", (event) => {
    if (event.target.id === "set-density") {
      Store.patch("settings", { density: event.target.value });
      applyTheme();
      return;
    }
    if (event.target.id === "set-motion") {
      Store.patch("settings", { reduceMotion: event.target.checked });
      applyTheme();
      return;
    }
    if (event.target.id === "set-provider") {
      Store.patch("settings", { provider: event.target.value });
      clearSearchCache();
      toast("Suchquelle gespeichert.", "success", { duration: 1600 });
      return;
    }
    if (event.target.id === "set-apikey") {
      Store.patch("settings", { apiKey: event.target.value.trim() });
      clearSearchCache();
      return;
    }
    if (event.target.id === "set-piped") {
      Store.patch("settings", { pipedBase: event.target.value.trim().replace(/\/+$/, "") });
      clearSearchCache();
      return;
    }
    if (event.target.id === "set-autoplay") {
      Store.patch("settings", { autoplayNext: event.target.checked });
      return;
    }
    if (event.target.id === "set-remember") {
      Store.patch("settings", { rememberQueue: event.target.checked });
      return;
    }
    if (event.target.id === "import-file") {
      const file = event.target.files?.[0];
      if (!file) return;
      readBackupFile(file).then((result) => {
        state.importPayload = result.payload;
        state.importCheck = result;
        rerenderImport();
        toast("Backup gelesen. Wähle die Module für den Import.", "info");
      }).catch((error) => {
        toast(error.message, "error");
      });
      event.target.value = "";
      return;
    }
  });

  view.addEventListener("input", (event) => {
    if (event.target.id === "set-reading") {
      const value = clamp(Number(event.target.value) || 17, 14, 24);
      Store.patch("settings", { readingSize: value });
      const desc = event.target.closest(".settings-row")?.querySelector(".sr-desc");
      if (desc) desc.textContent = `Gilt für gespeicherte Artikel. Aktuell ${value} px.`;
      document.body.style.setProperty("--reading-size", `${value}px`);
      return;
    }
    if (event.target.id === "set-volume") {
      const value = clamp(Number(event.target.value) / 100, 0, 1);
      Player.setVolume(value);
      return;
    }
  });

  return () => {};
}
