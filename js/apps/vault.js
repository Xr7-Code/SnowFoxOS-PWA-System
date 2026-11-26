// Ablage: lokale Dateien in IndexedDB. Nichts verlässt das Gerät.

import { $, esc, fmtBytes, fmtDate, fmtDateTime, fileKind, fileIcon, clamp } from "../core/util.js";
import { icon } from "../core/icons.js";
import { Store } from "../core/store.js";
import { pageHead, emptyState, loadingRow, toast, confirmDialog, openModal } from "../core/ui.js";
import { addFile, getFileBlob, deleteFile, fileUsage, storageEstimate, persistStorage, persisted } from "../core/db.js";
import { Player } from "../core/player.js";

const FILTERS = [
  ["alle", "Alle"],
  ["image", "Bilder"],
  ["audio", "Audio"],
  ["video", "Video"],
  ["text", "Texte"],
  ["pdf", "PDF"],
  ["file", "Sonstiges"]
];

const MAX_FILE = 512 * 1024 * 1024;

function kindLabel(kind) {
  return { image: "Bild", audio: "Audio", video: "Video", text: "Text", pdf: "PDF", archive: "Archiv", file: "Datei" }[kind] || "Datei";
}

function iconForKind(kind) {
  return fileIcon(kind);
}

function filtered(files, state) {
  return files.filter((file) => {
    if (state.filter !== "alle" && file.kind !== state.filter) return false;
    if (!state.search) return true;
    return file.name.toLowerCase().includes(state.search.toLowerCase());
  });
}

function storageCard(state) {
  const used = state.estimate.usage || 0;
  const quota = state.estimate.quota || 0;
  const percent = quota ? clamp((used / quota) * 100, 0, 100) : 0;
  return `
    <div class="card storage-card">
      <div class="card-head"><span class="card-label">Speicher</span><span class="badge">${state.persisted ? "dauerhaft" : "temporär"}</span></div>
      <div class="row-between" style="align-items:flex-end">
        <strong class="mono" style="font-size:20px">${fmtBytes(used)}</strong>
        <span class="tiny muted">${quota ? `von ${fmtBytes(quota)}` : "Browser-Kontingent"}</span>
      </div>
      <div class="bar"><span style="width:${percent.toFixed(1)}%"></span></div>
      <div class="storage-legend"><span>${state.files.length} Dateien · ${fmtBytes(state.files.reduce((s, f) => s + (f.size || 0), 0))}</span><span>${percent.toFixed(1)} %</span></div>
      <div class="settings-actions">
        <button class="btn btn-sm" data-persist ${state.persisted ? "disabled" : ""}>${icon("shield-check", 12)} ${state.persisted ? "Speicher gesichert" : "Dauerhaft speichern"}</button>
      </div>
    </div>
  `;
}

function fileRow(file, state) {
  const kind = file.kind || fileKind(file.type, file.name);
  return `
    <div class="file-row">
      <span class="file-icon">${icon(iconForKind(kind), 16)}</span>
      <span class="file-main">
        <span class="file-name">${esc(file.name)}</span>
        <span class="file-meta">${kindLabel(kind)} · ${fmtBytes(file.size)} · ${fmtDate(file.createdAt)}${file.source === "library" ? " · Mediathek" : ""}</span>
      </span>
      <span class="file-actions">
        ${["image", "audio", "video", "text", "pdf"].includes(kind) ? `<button class="icon-btn sm" data-preview="${file.id}" aria-label="Vorschau" title="Vorschau">${icon("eye", 14)}</button>` : ""}
        ${kind === "audio" || kind === "video" ? `<button class="icon-btn sm" data-play-file="${file.id}" aria-label="Im Player abspielen" title="Im Player abspielen">${icon("play", 14)}</button>` : ""}
        <button class="icon-btn sm" data-download="${file.id}" aria-label="Herunterladen" title="Herunterladen">${icon("download", 14)}</button>
        <button class="icon-btn sm" data-delete="${file.id}" aria-label="Löschen" title="Löschen">${icon("trash-2", 14)}</button>
      </span>
    </div>
  `;
}

function listHtml(state) {
  if (state.loading) return loadingRow("Dateien werden gelesen …");
  const files = filtered(state.files, state);
  if (!state.files.length) return "";
  if (!files.length) {
    return emptyState({
      iconName: "search",
      title: "Keine Datei passt",
      text: "Ändere den Filter oder den Suchbegriff.",
      actionLabel: "Filter zurücksetzen",
      actionAttr: "data-reset-filter"
    });
  }
  return `<div class="list">${files.map((file) => fileRow(file, state)).join("")}</div>`;
}

function dropzoneHtml() {
  return `
    <div class="dropzone" id="dropzone" tabindex="0" role="button" aria-label="Dateien auswählen oder ablegen">
      ${icon("upload", 28)}
      <strong style="font-size:13px;color:var(--fg)">Dateien hier ablegen</strong>
      <span class="small">oder klicken, um sie auszuwählen · max. ${fmtBytes(MAX_FILE)} pro Datei · bleibt lokal</span>
      <input type="file" id="file-input" multiple hidden>
    </div>
  `;
}

function registerLocalMedia(file) {
  const kind = file.kind || fileKind(file.type, file.name);
  if (!["audio", "video"].includes(kind)) return;
  Store.update("library", (data) => ({
    ...data,
    localMedia: [
      { fileId: file.id, name: file.name, kind, type: file.type, size: file.size, addedAt: file.createdAt || new Date().toISOString() },
      ...(data.localMedia || []).filter((item) => item.fileId !== file.id)
    ]
  }));
}

function unregisterLocalMedia(id) {
  Store.update("library", (data) => ({
    ...data,
    localMedia: (data.localMedia || []).filter((item) => item.fileId !== Number(id))
  }));
}

async function previewFile(file) {
  let url = "";
  const dialog = openModal({
    title: file.name,
    subtitle: `${kindLabel(file.kind)} · ${fmtBytes(file.size)} · ${fmtDateTime(file.createdAt)}`,
    wide: true,
    body: `<div class="file-preview" id="file-preview">${loadingRow("Datei wird geladen …")}</div>`,
    footer: `<button class="btn" data-close-modal>Schließen</button><button class="btn btn-primary" data-download-preview>${icon("download", 14)} Herunterladen</button>`
  });
  if (!dialog) return;
  const box = dialog.querySelector("#file-preview");
  try {
    const blob = await getFileBlob(file.id);
    if (!blob) throw new Error("Datei nicht gefunden.");
    url = URL.createObjectURL(blob);
    const kind = file.kind || fileKind(file.type, file.name);
    if (kind === "image") {
      box.innerHTML = `<img src="${url}" alt="${esc(file.name)}">`;
    } else if (kind === "video") {
      box.innerHTML = `<video src="${url}" controls playsinline></video>`;
    } else if (kind === "audio") {
      box.innerHTML = `<div style="width:100%;padding:30px 10px"><audio src="${url}" controls style="width:100%"></audio></div>`;
    } else if (kind === "pdf") {
      box.innerHTML = `<iframe src="${url}" title="${esc(file.name)}"></iframe>`;
    } else if (kind === "text") {
      const text = (await blob.slice(0, 400_000).text());
      box.innerHTML = `<pre>${esc(text)}</pre>`;
    } else {
      box.innerHTML = `<div class="empty" style="border:0"><div class="empty-icon">${icon("file-question", 22)}</div><h3>Keine Vorschau</h3><p>Für diesen Dateityp gibt es keine eingebaute Vorschau. Du kannst die Datei herunterladen.</p></div>`;
    }
  } catch (error) {
    box.innerHTML = `<div class="empty" style="border:0"><div class="empty-icon">${icon("triangle-alert", 22)}</div><h3>Vorschau fehlgeschlagen</h3><p class="mono small">${esc(error.message)}</p></div>`;
  }
  const download = dialog.querySelector("[data-download-preview]");
  if (download) {
    download.addEventListener("click", () => {
      if (url) {
        const a = document.createElement("a");
        a.href = url;
        a.download = file.name;
        a.click();
      }
    });
  }
  dialog.addEventListener("close", () => {
    if (url) URL.revokeObjectURL(url);
    url = "";
  }, { once: true });
}

async function downloadFile(file) {
  try {
    const blob = await getFileBlob(file.id);
    if (!blob) throw new Error("Datei nicht gefunden.");
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast("Download gestartet.", "success", { duration: 1800 });
  } catch (error) {
    toast(error.message, "error");
  }
}

async function playFile(file) {
  try {
    const kind = file.kind || fileKind(file.type, file.name);
    Player.play({
      type: kind === "video" ? "video" : "audio",
      fileId: file.id,
      title: file.name.replace(/\.[a-z0-9]{2,5}$/i, ""),
      artist: "Lokale Datei",
      duration: 0
    });
  } catch (error) {
    toast(error.message, "error");
  }
}

export async function mount(view, ctx) {
  const state = {
    files: [],
    filter: "alle",
    search: "",
    loading: true,
    estimate: { usage: 0, quota: 0 },
    persisted: false
  };

  const refresh = async () => {
    try {
      const [usage, estimate, isPersisted] = await Promise.all([fileUsage(), storageEstimate(), persisted()]);
      state.files = usage.files;
      state.estimate = estimate;
      state.persisted = isPersisted;
    } catch (error) {
      state.files = [];
      toast(`Ablage nicht verfügbar: ${error.message}`, "error");
    }
    state.loading = false;
  };

  const renderBody = () => {
    const body = $("#vault-body", view);
    if (!body) return;
    body.innerHTML = `
      ${storageCard(state)}
      <div class="row-between wrap mt-16 mb-12" style="gap:8px">
        <div class="chips">
          ${FILTERS.map(([id, label]) => {
            const count = id === "alle" ? state.files.length : state.files.filter((f) => f.kind === id).length;
            return `<button class="chip ${state.filter === id ? "active" : ""}" data-filter="${id}">${label}${count ? `<span class="count">${count}</span>` : ""}</button>`;
          }).join("")}
        </div>
        <div class="search-box" style="max-width:280px">
          ${icon("search", 14)}
          <input class="input input-sm" id="vault-search" placeholder="Dateien durchsuchen …" value="${esc(state.search)}" autocomplete="off">
        </div>
      </div>
      ${dropzoneHtml()}
      <div class="mt-16" id="file-list">${listHtml(state)}</div>
    `;
    bindDropzone();
  };

  const render = async () => {
    view.innerHTML = `
      ${pageHead({
        kicker: "Speicher",
        title: "Ablage",
        desc: "Dateien, die bleiben. Lokal in IndexedDB gespeichert, ohne Cloud und ohne Konto – ideal für Belege, Audios und Offline-Material.",
        actions: `<button class="btn" data-persist>${icon("shield-check", 14)} Speicher sichern</button><button class="btn btn-primary" data-pick-files>${icon("upload", 14)} Dateien</button>`
      })}
      <div id="vault-body">${state.loading ? loadingRow("Ablage wird geladen …") : `
        ${storageCard(state)}
        <div class="row-between wrap mt-16 mb-12" style="gap:8px">
          <div class="chips">
            ${FILTERS.map(([id, label]) => {
              const count = id === "alle" ? state.files.length : state.files.filter((f) => f.kind === id).length;
              return `<button class="chip ${state.filter === id ? "active" : ""}" data-filter="${id}">${label}${count ? `<span class="count">${count}</span>` : ""}</button>`;
            }).join("")}
          </div>
          <div class="search-box" style="max-width:280px">
            ${icon("search", 14)}
            <input class="input input-sm" id="vault-search" placeholder="Dateien durchsuchen …" value="${esc(state.search)}" autocomplete="off">
          </div>
        </div>
        ${dropzoneHtml()}
        <div class="mt-16" id="file-list">${listHtml(state)}</div>
      `}</div>
      <div class="card mt-24" style="display:flex;gap:12px;align-items:flex-start">
        <span class="app-icon">${icon("database", 18)}</span>
        <div class="grow">
          <div class="card-title">Wo liegen diese Dateien?</div>
          <p class="small muted" style="margin-top:4px;max-width:80ch">In der lokalen IndexedDB des Browsers. Sie werden nicht in Backups aus localStorage aufgenommen – lade wichtige Dateien zusätzlich hier herunter. Beim Löschen von Browserdaten sind sie weg.</p>
        </div>
      </div>
    `;
    bindDropzone();
    await refresh();
    renderBody();
  };

  const handleFiles = async (fileList) => {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    let added = 0;
    for (const file of files) {
      if (file.size > MAX_FILE) {
        toast(`»${file.name}« ist größer als ${fmtBytes(MAX_FILE)} und wurde übersprungen.`, "warn");
        continue;
      }
      try {
        const kind = fileKind(file.type, file.name);
        const meta = await addFile({ name: file.name, type: file.type, size: file.size, kind, blob: file, source: "upload" });
        registerLocalMedia(meta);
        added += 1;
      } catch (error) {
        toast(`»${file.name}« konnte nicht gespeichert werden: ${error.message}`, "error");
      }
    }
    await refresh();
    renderBody();
    if (added) toast(`${added} ${added === 1 ? "Datei" : "Dateien"} gespeichert.`, "success");
  };

  function bindDropzone() {
    const zone = $("#dropzone", view);
    const input = $("#file-input", view);
    if (!zone || !input) return;
    zone.addEventListener("click", () => input.click());
    zone.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        input.click();
      }
    });
    input.addEventListener("change", () => {
      handleFiles(input.files);
      input.value = "";
    });
    ["dragenter", "dragover"].forEach((type) => {
      zone.addEventListener(type, (event) => {
        event.preventDefault();
        zone.classList.add("dragover");
      });
    });
    ["dragleave", "drop"].forEach((type) => {
      zone.addEventListener(type, (event) => {
        event.preventDefault();
        if (type === "dragleave" && zone.contains(event.relatedTarget)) return;
        zone.classList.remove("dragover");
      });
    });
    zone.addEventListener("drop", (event) => {
      handleFiles(event.dataTransfer?.files);
    });
  }

  await render();

  view.addEventListener("input", (event) => {
    if (event.target.id !== "vault-search") return;
    state.search = event.target.value;
    const list = $("#file-list", view);
    if (list) list.innerHTML = listHtml(state);
    const search = $("#vault-search", view);
    if (search) {
      search.focus();
      search.setSelectionRange(search.value.length, search.value.length);
    }
  });

  view.addEventListener("click", async (event) => {
    if (event.target.closest("[data-pick-files]")) {
      $("#file-input", view)?.click();
      return;
    }
    const filter = event.target.closest("[data-filter]")?.dataset.filter;
    if (filter) {
      state.filter = filter;
      renderBody();
      return;
    }
    if (event.target.closest("[data-reset-filter]")) {
      state.filter = "alle";
      state.search = "";
      renderBody();
      return;
    }
    if (event.target.closest("[data-persist]")) {
      const ok = await persistStorage();
      state.persisted = ok;
      renderBody();
      toast(ok ? "Der Browser darf den Speicher dauerhaft halten." : "Der Browser hat die dauerhafte Speicherung nicht gewährt.", ok ? "success" : "info");
      return;
    }
    const preview = event.target.closest("[data-preview]");
    if (preview) {
      const file = state.files.find((f) => f.id === Number(preview.dataset.preview));
      if (file) previewFile(file);
      return;
    }
    const download = event.target.closest("[data-download]");
    if (download) {
      const file = state.files.find((f) => f.id === Number(download.dataset.download));
      if (file) downloadFile(file);
      return;
    }
    const play = event.target.closest("[data-play-file]");
    if (play) {
      const file = state.files.find((f) => f.id === Number(play.dataset.playFile));
      if (file) playFile(file);
      return;
    }
    const del = event.target.closest("[data-delete]");
    if (del) {
      const file = state.files.find((f) => f.id === Number(del.dataset.delete));
      if (!file) return;
      const ok = await confirmDialog({
        title: "Datei löschen?",
        message: `»${file.name}« wird dauerhaft aus der Ablage entfernt. Das lässt sich nicht rückgängig machen.`,
        confirmText: "Löschen",
        danger: true
      });
      if (!ok) return;
      try {
        await deleteFile(file.id);
        unregisterLocalMedia(file.id);
        await refresh();
        renderBody();
        toast("Datei gelöscht.", "info");
      } catch (error) {
        toast(error.message, "error");
      }
    }
  });

  view.addEventListener("dragover", (event) => {
    event.preventDefault();
  });
  view.addEventListener("drop", (event) => {
    if (event.target.closest("#dropzone")) return;
    event.preventDefault();
    if (event.dataTransfer?.files?.length) handleFiles(event.dataTransfer.files);
  });

  return () => {};
}
