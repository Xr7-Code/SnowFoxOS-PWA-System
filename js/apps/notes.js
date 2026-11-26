// Notizen: Markdown-Editor mit Suche, Tags, Vorschau und Autospeicherung.

import { $, esc, fmtDate, fmtDateTime, navigate, readingMinutes, uid, wordCount, markdown, downloadFile, truncate, copyText } from "../core/util.js";
import { icon } from "../core/icons.js";
import { Store } from "../core/store.js";
import { pageHead, toast, confirmDialog } from "../core/ui.js";

function noteTitle(note) {
  return String(note?.title || "").trim() || "Ohne Titel";
}

function noteTags(note) {
  return Array.isArray(note?.tags) ? note.tags : [];
}

function noteExcerpt(note) {
  return truncate(String(note?.body || "").replace(/[#>*_`~\-]/g, " "), 90) || "Leere Notiz";
}

function allTags(notes) {
  const counts = new Map();
  notes.forEach((note) => noteTags(note).forEach((tag) => counts.set(tag, (counts.get(tag) || 0) + 1)));
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "de"));
}

function sortNotes(notes) {
  return [...notes].sort((a, b) => {
    if (Boolean(b.pinned) !== Boolean(a.pinned)) return b.pinned ? 1 : -1;
    return String(b.updatedAt || b.createdAt || "").localeCompare(String(a.updatedAt || a.createdAt || ""));
  });
}

function parseTags(value) {
  return [...new Set(String(value || "")
    .split(/[,;#]+/)
    .map((tag) => tag.trim().replace(/^#/, ""))
    .filter(Boolean)
    .slice(0, 12))];
}

function listHtml(state) {
  const q = state.search.toLowerCase();
  let notes = state.notes.filter((note) => {
    if (state.tagFilter && !noteTags(note).includes(state.tagFilter)) return false;
    if (!q) return true;
    return `${note.title} ${note.body} ${noteTags(note).join(" ")}`.toLowerCase().includes(q);
  });
  notes = sortNotes(notes);
  return `
    <div class="notes-list-head">
      <div class="search-box" style="max-width:none">
        ${icon("search", 14)}
        <input class="input input-sm" id="note-search" placeholder="Notizen durchsuchen …" value="${esc(state.search)}" autocomplete="off">
      </div>
      <div class="row-between">
        <div class="chips">
          <button class="chip ${state.tagFilter ? "" : "active"}" data-tag-filter="">Alle</button>
          ${state.tags.slice(0, 6).map(([tag, count]) => `<button class="chip ${state.tagFilter === tag ? "active" : ""}" data-tag-filter="${esc(tag)}">${esc(tag)}<span class="count">${count}</span></button>`).join("")}
        </div>
        <button class="icon-btn sm" data-new-note aria-label="Neue Notiz" title="Neue Notiz">${icon("plus", 15)}</button>
      </div>
    </div>
    <div class="notes-list">
      ${notes.length ? notes.map((note) => `
        <button class="note-row ${note.id === state.activeId ? "active" : ""}" data-note="${esc(note.id)}">
          <span class="nr-top">
            ${note.pinned ? icon("pin", 11) : ""}
            <span class="nr-title">${esc(noteTitle(note))}</span>
            <span class="nr-date">${fmtDate(note.updatedAt || note.createdAt)}</span>
          </span>
          <span class="nr-snippet">${esc(noteExcerpt(note))}</span>
          ${noteTags(note).length ? `<span class="nr-tags">${noteTags(note).slice(0, 3).map((tag) => `<span>${esc(tag)}</span>`).join("")}</span>` : ""}
        </button>
      `).join("") : `<div class="np-queue-empty" style="padding:30px 14px">${state.search || state.tagFilter ? "Keine Notiz passt zu diesem Filter." : "Noch keine Notizen. Lege die erste an."}</div>`}
    </div>
    <div class="note-editor-foot">
      <span>${state.notes.length} ${state.notes.length === 1 ? "Notiz" : "Notizen"}</span>
      <span style="margin-left:auto">${icon("hard-drive", 10)} lokal</span>
    </div>
  `;
}

function editorHtml(state) {
  const note = state.activeNote;
  if (!note) {
    return `<div class="empty" style="border:0;height:100%;min-height:340px">
      <div class="empty-icon">${icon("notebook-pen", 22)}</div>
      <h3>Wähle eine Notiz</h3>
      <p>Oder beginne mit einem leeren Blatt. Markdown wird unterstützt, alles bleibt in deinem Browser.</p>
      <button class="btn btn-primary" data-new-note>${icon("plus", 14)} Neue Notiz</button>
    </div>`;
  }
  const words = wordCount(note.body);
  return `
    <div class="note-editor-head">
      <button class="icon-btn sm note-back" data-note-back aria-label="Zurück zur Liste">${icon("chevron-left", 16)}</button>
      <button class="icon-btn sm ${note.pinned ? "active" : ""}" data-note-pin aria-label="Notiz anheften" title="${note.pinned ? "Loslösen" : "Anheften"}">${icon("pin", 14)}</button>
      <button class="btn btn-sm ${state.preview ? "active" : ""}" data-note-preview>${icon(state.preview ? "pencil" : "eye", 13)} ${state.preview ? "Bearbeiten" : "Vorschau"}</button>
      <span class="spacer"></span>
      <button class="icon-btn sm" data-note-task aria-label="Als Aufgabe" title="Als Aufgabe anlegen">${icon("list-checks", 14)}</button>
      <button class="icon-btn sm" data-note-copy aria-label="Markdown kopieren" title="Markdown kopieren">${icon("copy", 14)}</button>
      <button class="icon-btn sm" data-note-export aria-label="Als Markdown exportieren" title="Exportieren">${icon("download", 14)}</button>
      <button class="icon-btn sm" data-note-duplicate aria-label="Duplizieren" title="Duplizieren">${icon("copy", 14)}</button>
      <button class="icon-btn sm" data-note-delete aria-label="Notiz löschen" title="Löschen">${icon("trash-2", 14)}</button>
    </div>
    ${state.preview ? `
      <div class="note-preview">
        <div class="page-kicker">Vorschau</div>
        <h1 style="font-size:clamp(22px,3vw,30px);margin-bottom:10px">${esc(noteTitle(note))}</h1>
        <div class="md">${markdown(note.body) || "<p class=\"muted\">Diese Notiz ist noch leer.</p>"}</div>
      </div>
    ` : `
      <input class="note-title-input" id="note-title" placeholder="Titel der Notiz" value="${esc(note.title || "")}" maxlength="160" autocomplete="off">
      <input class="note-tags-input" id="note-tags" placeholder="Tags, durch Komma getrennt" value="${esc(noteTags(note).join(", "))}" autocomplete="off">
      <div class="note-editor-head" style="border-top:1px solid var(--line);border-bottom:1px solid var(--line);padding:5px 10px">
        <button class="icon-btn sm" data-md="bold" title="Fett" aria-label="Fett">${icon("bold", 13)}</button>
        <button class="icon-btn sm" data-md="italic" title="Kursiv" aria-label="Kursiv">${icon("italic", 13)}</button>
        <button class="icon-btn sm" data-md="h2" title="Überschrift" aria-label="Überschrift">${icon("heading-2", 13)}</button>
        <button class="icon-btn sm" data-md="quote" title="Zitat" aria-label="Zitat">${icon("quote", 13)}</button>
        <button class="icon-btn sm" data-md="ul" title="Liste" aria-label="Liste">${icon("list", 13)}</button>
        <button class="icon-btn sm" data-md="code" title="Code" aria-label="Code">${icon("code", 13)}</button>
        <button class="icon-btn sm" data-md="link" title="Link" aria-label="Link">${icon("link", 13)}</button>
        <span class="spacer"></span>
        <span class="tiny muted" id="note-save-state">${state.dirty ? "speichert …" : "gespeichert"}</span>
      </div>
      <textarea class="note-body-input" id="note-body" placeholder="Schreibe hier. Markdown funktioniert: **fett**, *kursiv*, # Überschrift, - Liste, [Link](https://…)." spellcheck="true">${esc(note.body || "")}</textarea>
    `}
    <div class="note-editor-foot">
      <span>${words} ${words === 1 ? "Wort" : "Wörter"} · ${readingMinutes(note.body)} Min. Lesezeit</span>
      <span>·</span>
      <span>${noteTags(note).length} ${noteTags(note).length === 1 ? "Tag" : "Tags"}</span>
      <span style="margin-left:auto">${icon("clock", 10)} ${fmtDateTime(note.updatedAt || note.createdAt)}</span>
    </div>
  `;
}

export async function mount(view, ctx) {
  const state = {
    notes: Store.get("notes").items || [],
    activeId: ctx.params.id || "",
    search: ctx.query.q || "",
    tagFilter: "",
    preview: false,
    dirty: false,
    tags: []
  };
  let saveTimer = null;

  const refresh = () => {
    state.notes = Store.get("notes").items || [];
    state.tags = allTags(state.notes);
    state.activeNote = state.notes.find((note) => note.id === state.activeId) || null;
  };

  const saveNote = (patch, { silent = false } = {}) => {
    if (!state.activeId) return;
    Store.update("notes", (data) => ({
      ...data,
      items: (data.items || []).map((note) => note.id === state.activeId
        ? { ...note, ...patch, updatedAt: new Date().toISOString() }
        : note)
    }));
    state.dirty = false;
    refresh();
    if (!silent) {
      const status = $("#note-save-state", view);
      if (status) status.textContent = "gespeichert";
      const row = view.querySelector(`[data-note="${CSS.escape(state.activeId)}"] .nr-title`);
      if (row) row.textContent = noteTitle(state.activeNote);
    }
  };

  const scheduleSave = (patch) => {
    state.dirty = true;
    const status = $("#note-save-state", view);
    if (status) status.textContent = "speichert …";
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => saveNote(patch), 500);
  };

  const flush = () => {
    if (!state.dirty || !state.activeId) return;
    clearTimeout(saveTimer);
    const title = $("#note-title", view);
    const tags = $("#note-tags", view);
    const body = $("#note-body", view);
    saveNote({
      title: title ? title.value : state.activeNote?.title || "",
      tags: tags ? parseTags(tags.value) : noteTags(state.activeNote),
      body: body ? body.value : state.activeNote?.body || ""
    }, { silent: true });
  };

  const setActive = (id, { navigateTo = true } = {}) => {
    flush();
    state.activeId = id;
    state.preview = false;
    refresh();
    if (navigateTo) {
      const target = id ? `#/notizen/${id}` : "#/notizen";
      history.replaceState(null, "", target);
    }
    render();
  };

  const createNote = (seed = {}) => {
    flush();
    const note = {
      id: uid("note"),
      title: seed.title || "",
      body: seed.body || "",
      tags: seed.tags || [],
      pinned: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    Store.update("notes", (data) => ({ ...data, items: [note, ...(data.items || [])] }));
    Store.bumpDaily("notes");
    state.activeId = note.id;
    state.preview = false;
    refresh();
    history.replaceState(null, "", `#/notizen/${note.id}`);
    render();
    setTimeout(() => $("#note-title", view)?.focus(), 60);
    return note;
  };

  const renderList = () => {
    const panel = $("#notes-list-panel", view);
    if (panel) panel.innerHTML = listHtml(state);
  };

  const renderEditor = () => {
    const panel = $("#note-editor-panel", view);
    if (!panel) return;
    panel.innerHTML = editorHtml(state);
    if (!state.preview && state.activeNote) {
      const body = $("#note-body", view);
      if (body) {
        body.style.height = "auto";
        body.style.height = `${Math.max(320, body.scrollHeight + 20)}px`;
      }
    }
  };

  const render = () => {
    refresh();
    view.innerHTML = `
      ${pageHead({
        kicker: "Denken",
        title: "Notizen",
        desc: "Ein ruhiger Ort für Gedanken, Recherche und Listen. Markdown, Tags und Vorschau – ohne Konto und ohne Cloud.",
        actions: `<button class="btn" data-export-notes>${icon("download", 14)} Alle exportieren</button><button class="btn btn-primary" data-new-note>${icon("plus", 14)} Neue Notiz</button>`
      })}
      <div class="notes-layout ${state.activeId ? "editing" : ""}">
        <aside class="notes-list-panel" id="notes-list-panel">${listHtml(state)}</aside>
        <section class="note-editor" id="note-editor-panel">${editorHtml(state)}</section>
      </div>
    `;
    if (state.activeNote && !state.preview) {
      const body = $("#note-body", view);
      if (body) {
        body.style.height = "auto";
        body.style.height = `${Math.max(320, body.scrollHeight + 20)}px`;
      }
    }
  };

  const deleteActive = async () => {
    const note = state.activeNote;
    if (!note) return;
    const ok = await confirmDialog({
      title: "Notiz löschen?",
      message: `»${noteTitle(note)}« wird dauerhaft aus diesem Browser entfernt.`,
      confirmText: "Löschen",
      danger: true
    });
    if (!ok) return;
    clearTimeout(saveTimer);
    Store.update("notes", (data) => ({ ...data, items: (data.items || []).filter((x) => x.id !== note.id) }));
    state.activeId = "";
    state.dirty = false;
    refresh();
    if (state.notes.length) state.activeId = sortNotes(state.notes)[0].id;
    history.replaceState(null, "", state.activeId ? `#/notizen/${state.activeId}` : "#/notizen");
    render();
    toast("Notiz gelöscht.", "info");
  };

  const convertToTask = () => {
    const note = state.activeNote;
    if (!note) return;
    const task = {
      id: uid("task"),
      title: noteTitle(note),
      notes: note.body || "",
      project: "Persönlich",
      priority: 1,
      due: "",
      done: false,
      createdAt: new Date().toISOString(),
      completedAt: null
    };
    Store.update("tasks", (data) => ({ ...data, tasks: [task, ...(data.tasks || [])] }));
    toast("Aufgabe aus Notiz angelegt.", "success", {
      action: { label: "Zu den Aufgaben", onClick: () => navigate("/aufgaben") }
    });
  };

  const applyMarkdown = (kind) => {
    const body = $("#note-body", view);
    if (!body) return;
    const start = body.selectionStart;
    const end = body.selectionEnd;
    const selected = body.value.slice(start, end);
    const wrap = (before, after = before, fallback = "Text") => {
      const text = selected || fallback;
      body.setRangeText(`${before}${text}${after}`, start, end, "end");
    };
    if (kind === "bold") wrap("**");
    else if (kind === "italic") wrap("*");
    else if (kind === "h2") body.setRangeText(`\n## ${selected || "Überschrift"}\n`, start, end, "end");
    else if (kind === "quote") body.setRangeText(`\n> ${selected || "Zitat"}\n`, start, end, "end");
    else if (kind === "ul") body.setRangeText(`\n- ${selected || "Punkt"}\n`, start, end, "end");
    else if (kind === "code") wrap("`", "`", "Code");
    else if (kind === "link") {
      const url = /^https?:\/\//.test(selected) ? selected : "https://";
      body.setRangeText(`[${selected || "Link"}](${url})`, start, end, "end");
    }
    body.focus();
    scheduleSave({
      title: $("#note-title", view)?.value || "",
      tags: parseTags($("#note-tags", view)?.value || ""),
      body: body.value
    });
  };

  refresh();
  if (ctx.query.new) {
    createNote();
  } else {
    render();
  }

  view.addEventListener("input", (event) => {
    if (event.target.id === "note-search") {
      state.search = event.target.value;
      renderList();
      return;
    }
    if (["note-title", "note-tags", "note-body"].includes(event.target.id)) {
      scheduleSave({
        title: $("#note-title", view)?.value || "",
        tags: parseTags($("#note-tags", view)?.value || ""),
        body: $("#note-body", view)?.value || ""
      });
      if (event.target.id === "note-body") {
        event.target.style.height = "auto";
        event.target.style.height = `${Math.max(320, event.target.scrollHeight + 20)}px`;
      }
    }
  });

  view.addEventListener("click", async (event) => {
    const noteBtn = event.target.closest("[data-note]");
    if (noteBtn) { setActive(noteBtn.dataset.note); return; }
    if (event.target.closest("[data-new-note]")) { createNote(); return; }
    if (event.target.closest("[data-note-back]")) {
      flush();
      state.activeId = "";
      history.replaceState(null, "", "#/notizen");
      render();
      return;
    }
    const tagBtn = event.target.closest("[data-tag-filter]");
    if (tagBtn) { state.tagFilter = tagBtn.dataset.tagFilter; renderList(); return; }
    if (event.target.closest("[data-note-preview]")) {
      flush();
      state.preview = !state.preview;
      renderEditor();
      return;
    }
    if (event.target.closest("[data-note-pin]")) {
      const note = state.activeNote;
      if (!note) return;
      saveNote({ pinned: !note.pinned });
      render();
      toast(note.pinned ? "Notiz gelöst." : "Notiz angeheftet.", "info", { duration: 1600 });
      return;
    }
    const md = event.target.closest("[data-md]")?.dataset.md;
    if (md) { applyMarkdown(md); return; }
    if (event.target.closest("[data-note-task]")) { flush(); convertToTask(); return; }
    if (event.target.closest("[data-note-delete]")) { await deleteActive(); return; }
    if (event.target.closest("[data-note-copy]")) {
      flush();
      const note = state.activeNote;
      const ok = await copyText(`# ${noteTitle(note)}\n\n${note.body || ""}`);
      toast(ok ? "Markdown kopiert." : "Kopieren nicht möglich.", ok ? "success" : "warn");
      return;
    }
    if (event.target.closest("[data-note-export]")) {
      flush();
      const note = state.activeNote;
      if (!note) return;
      const slug = noteTitle(note).toLowerCase().replace(/[^a-z0-9äöüß]+/gi, "-").replace(/^-|-$/g, "") || "notiz";
      downloadFile(`${slug}.md`, `# ${noteTitle(note)}\n\n${note.body || ""}`, "text/markdown");
      toast("Notiz als Markdown exportiert.", "success");
      return;
    }
    if (event.target.closest("[data-note-duplicate]")) {
      flush();
      const note = state.activeNote;
      if (!note) return;
      createNote({ title: `${noteTitle(note)} (Kopie)`, body: note.body, tags: noteTags(note) });
      toast("Notiz dupliziert.", "success");
      return;
    }
    if (event.target.closest("[data-export-notes]")) {
      const notes = sortNotes(state.notes);
      if (!notes.length) { toast("Es gibt noch keine Notizen.", "info"); return; }
      const text = notes.map((note) => `# ${noteTitle(note)}\n\n${note.body || ""}`).join("\n\n---\n\n");
      downloadFile(`snowfox-notizen-${new Date().toISOString().slice(0, 10)}.md`, text, "text/markdown");
      toast("Alle Notizen exportiert.", "success");
    }
  });

  view.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
      event.preventDefault();
      flush();
      toast("Notiz gespeichert.", "success", { duration: 1400 });
    }
  });

  window.addEventListener("beforeunload", flush);

  return () => {
    flush();
    clearTimeout(saveTimer);
    window.removeEventListener("beforeunload", flush);
  };
}
