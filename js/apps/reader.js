// Reader: Artikel als Text speichern, offline lesen und in Notizen überführen.

import { $, clamp, esc, fmtDate, navigate, readingMinutes, safeUrl, truncate, uid, wordCount, markdown, copyText, debounce } from "../core/util.js";
import { icon } from "../core/icons.js";
import { Store, getSettings } from "../core/store.js";
import { pageHead, emptyState, toast, confirmDialog, openModal, closeModal } from "../core/ui.js";

function readerData() {
  return Store.get("reader");
}

function items() {
  return readerData().items || [];
}

function hostOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return "Web"; }
}

function sortItems(list) {
  return [...list].sort((a, b) => String(b.updatedAt || b.createdAt || "").localeCompare(String(a.updatedAt || a.createdAt || "")));
}

function parseJina(text, url) {
  const lines = String(text || "").replace(/\r\n/g, "\n").split("\n");
  let title = "";
  let sourceUrl = "";
  let contentStart = 0;
  for (let i = 0; i < Math.min(lines.length, 20); i += 1) {
    const line = lines[i];
    const t = line.match(/^Title:\s*(.+)$/i);
    if (t) title = t[1].trim();
    const u = line.match(/^URL Source:\s*(.+)$/i);
    if (u) sourceUrl = u[1].trim();
    if (/^Markdown Content:\s*$/i.test(line)) {
      contentStart = i + 1;
      break;
    }
  }
  let content = lines.slice(contentStart).join("\n").trim();
  if (!content) {
    // Manche Antworten kommen ohne Header – dann alles nach den ersten Metazeilen nutzen.
    content = lines.filter((line) => !/^(Title|URL Source|Published Time|Warning):/i.test(line)).join("\n").trim();
  }
  if (!title) {
    const heading = content.match(/^#\s+(.+)$/m);
    title = heading ? heading[1].trim() : hostOf(url);
  }
  return {
    title: title.replace(/\s+/g, " ").trim(),
    sourceUrl: sourceUrl || url,
    content
  };
}

async function fetchArticle(url) {
  const clean = safeUrl(url);
  if (!clean) throw new Error("Bitte eine gültige http(s)-Adresse eingeben.");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);
  let text;
  try {
    const res = await fetch(`https://r.jina.ai/${clean}`, {
      signal: controller.signal,
      headers: { Accept: "text/plain" },
      credentials: "omit",
      referrerPolicy: "no-referrer"
    });
    if (!res.ok) throw new Error(`Der Reader-Dienst antwortete mit HTTP ${res.status}.`);
    text = await res.text();
  } catch (error) {
    if (error.name === "AbortError") throw new Error("Der Artikel hat zu lange gebraucht. Versuche es erneut oder füge den Text manuell ein.");
    throw new Error(`Artikel konnte nicht geladen werden: ${error.message}`);
  } finally {
    clearTimeout(timer);
  }
  if (/^Warning:/i.test(text.trim()) || /Target URL returned error/i.test(text)) {
    throw new Error("Diese Seite blockiert das Auslesen. Du kannst den Text stattdessen manuell einfügen.");
  }
  const parsed = parseJina(text, clean);
  if (parsed.content.length < 120) {
    throw new Error("Der extrahierte Text ist zu kurz. Die Seite schützt ihre Inhalte möglicherweise. Füge den Text manuell ein.");
  }
  return {
    url: clean,
    title: parsed.title,
    source: hostOf(parsed.sourceUrl || clean),
    content: parsed.content
  };
}

function makeItem({ url = "", title, source, content, manual = false }) {
  const words = wordCount(content);
  const now = new Date().toISOString();
  return {
    id: uid("article"),
    url,
    title: title || "Ohne Titel",
    source: source || (url ? hostOf(url) : "Manuell"),
    content,
    excerpt: truncate(content.replace(/[#>*_`~\-]/g, " "), 220),
    words,
    minutes: readingMinutes(content),
    manual,
    progress: 0,
    createdAt: now,
    updatedAt: now,
    readAt: null,
    archived: false
  };
}

function addArticleRecord(article) {
  const existing = items().find((item) => item.url && item.url === article.url && article.url);
  if (existing) return existing;
  Store.update("reader", (data) => ({ ...data, items: [article, ...(data.items || [])] }));
  return article;
}

function cardHtml(item) {
  const read = Boolean(item.readAt);
  return `
    <button class="reader-card" data-read="${esc(item.id)}">
      <span class="rc-source">${icon("globe", 11)} ${esc(item.source)}${item.manual ? " · manuell" : ""}</span>
      <span class="rc-title">${esc(item.title)}</span>
      <span class="rc-excerpt">${esc(item.excerpt || "Kein Text")}</span>
      <span class="rc-foot">
        <span>${item.minutes} Min. · ${item.words} Wörter</span>
        <span>${read ? `${icon("circle-check", 10)} gelesen` : fmtDate(item.updatedAt || item.createdAt)}</span>
      </span>
      ${item.progress > 0 && !read ? `<span class="deck-progress"><span style="width:${clamp(item.progress, 0, 100)}%"></span></span>` : ""}
    </button>
  `;
}

function listHtml(state) {
  const q = state.search.toLowerCase();
  let list = sortItems(state.articles).filter((item) => {
    if (state.filter === "unread" && item.readAt) return false;
    if (state.filter === "read" && !item.readAt) return false;
    if (state.filter === "archived" && !item.archived) return false;
    if (state.filter !== "archived" && item.archived) return false;
    if (!q) return true;
    return `${item.title} ${item.excerpt} ${item.source}`.toLowerCase().includes(q);
  });
  if (!list.length) {
    return emptyState({
      iconName: state.search || state.filter !== "all" ? "search" : "reader",
      title: state.search || state.filter !== "all" ? "Kein Artikel passt" : "Noch keine Artikel",
      text: state.search || state.filter !== "all" ? "Ändere den Filter oder suche nach einem anderen Begriff." : "Füge eine URL ein. SnowFox extrahiert den Text und speichert ihn für offline.",
      actionLabel: state.search || state.filter !== "all" ? "" : "Artikel hinzufügen",
      actionAttr: "data-add-article"
    });
  }
  return `<div class="reader-grid">${list.map(cardHtml).join("")}</div>`;
}

function articleActions(item) {
  return `
    <div class="reading-actions">
      <button class="icon-btn sm" data-font="-1" aria-label="Schrift kleiner" title="Schrift kleiner">${icon("minus", 14)}</button>
      <button class="icon-btn sm" data-font="1" aria-label="Schrift größer" title="Schrift größer">${icon("plus", 14)}</button>
      <button class="icon-btn sm" data-toggle-read aria-label="${item.readAt ? "Als ungelesen markieren" : "Als gelesen markieren"}" title="${item.readAt ? "Ungelesen" : "Gelesen"}">${icon(item.readAt ? "circle-check" : "check", 14)}</button>
      <button class="icon-btn sm" data-to-note aria-label="In Notizen überführen" title="In Notizen überführen">${icon("notebook-pen", 14)}</button>
      <button class="icon-btn sm" data-copy-article aria-label="Quelle kopieren" title="Quelle kopieren">${icon("copy", 14)}</button>
      <button class="icon-btn sm" data-archive-article aria-label="${item.archived ? "Aus Archiv holen" : "Archivieren"}" title="${item.archived ? "Aus Archiv holen" : "Archivieren"}">${icon("archive", 14)}</button>
      <button class="icon-btn sm" data-delete-article aria-label="Artikel löschen" title="Löschen">${icon("trash-2", 14)}</button>
    </div>
  `;
}

function readingHtml(item, settings) {
  return `
    <div class="reading-progress" id="reading-progress"><span></span></div>
    <div class="reading-view">
      <div class="reading-head">
        <a class="btn btn-sm" href="#/reader">${icon("arrow-left", 13)} Reader</a>
        <span class="tiny muted">${esc(item.source)}</span>
        ${articleActions(item)}
      </div>
      <div class="page-kicker">${icon(item.manual ? "file-text" : "globe", 12)} ${esc(item.manual ? "Manuell gespeichert" : item.source)}</div>
      <h1 class="reading-title">${esc(item.title)}</h1>
      <div class="reading-meta">
        <span>${fmtDate(item.createdAt)}</span>
        <span>·</span>
        <span>${item.minutes} Min. Lesezeit</span>
        <span>·</span>
        <span>${item.words} Wörter</span>
        ${item.readAt ? `<span>·</span><span>gelesen am ${fmtDate(item.readAt)}</span>` : ""}
      </div>
      ${item.url ? `<div class="row mt-12" style="gap:6px"><a class="link-btn" href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">${icon("external-link", 11)} Original öffnen</a></div>` : ""}
      <div class="reading-body md" id="reading-body" style="font-size:${settings.readingSize || 17}px">${markdown(item.content)}</div>
      <div class="divider"></div>
      <div class="row-between wrap" style="gap:8px">
        <span class="tiny muted">${icon("hard-drive", 11)} vollständig lokal gespeichert</span>
        <div class="row" style="gap:6px">
          <button class="btn btn-sm" data-to-note>${icon("notebook-pen", 13)} In Notizen sichern</button>
          <a class="btn btn-sm" href="#/reader">${icon("layout-grid", 13)} Alle Artikel</a>
        </div>
      </div>
    </div>
  `;
}

function addDialog(state, { initialUrl = "", manual = false } = {}) {
  const body = manual ? `
    <div class="field"><label for="article-title">Titel</label><input class="input" id="article-title" maxlength="200" placeholder="Titel des Textes"></div>
    <div class="field" style="margin:0"><label for="article-text">Text</label><textarea class="textarea" id="article-text" rows="12" placeholder="Füge hier den Text ein. Absätze werden übernommen."></textarea></div>
  ` : `
    <div class="field">
      <label for="article-url">URL</label>
      <input class="input" id="article-url" placeholder="https://…" value="${esc(initialUrl)}" autocomplete="off" spellcheck="false">
      <span class="help">SnowFox lädt den lesbaren Text über einen öffentlichen Extraktionsdienst. Manche Seiten blockieren das; dann kannst du den Text manuell einfügen.</span>
    </div>
    <div class="row" style="gap:6px">
      <button class="link-btn" data-manual>${icon("file-text", 11)} Text stattdessen manuell einfügen</button>
    </div>
  `;
  const dialog = openModal({
    title: manual ? "Text manuell speichern" : "Artikel hinzufügen",
    subtitle: manual ? "Alles bleibt offline in deinem Browser." : "Der Text wird als Kopie gespeichert.",
    body,
    footer: `<button class="btn" data-cancel>Abbrechen</button><button class="btn btn-primary" data-fetch>${icon(manual ? "check" : "download", 14)} ${manual ? "Speichern" : "Laden"}</button>`
  });
  if (!dialog) return;
  const saveManual = () => {
    const title = dialog.querySelector("#article-title").value.trim();
    const content = dialog.querySelector("#article-text").value.trim();
    if (!content) { toast("Bitte einen Text einfügen.", "warn"); return; }
    const article = addArticleRecord(makeItem({
      title: title || content.split("\n")[0].slice(0, 80) || "Manueller Text",
      source: "Manuell",
      content: content.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean).join("\n\n"),
      manual: true
    }));
    closeModal();
    toast("Text gespeichert.", "success");
    navigate(`/reader/${article.id}`);
  };
  const loadUrl = async () => {
    const url = dialog.querySelector("#article-url").value.trim();
    if (!url) { toast("Bitte eine URL eingeben.", "warn"); return; }
    const existing = items().find((item) => item.url === safeUrl(url));
    if (existing) {
      closeModal();
      navigate(`/reader/${existing.id}`);
      return;
    }
    const btn = dialog.querySelector("[data-fetch]");
    btn.disabled = true;
    btn.innerHTML = `<span class="spinner" style="width:14px;height:14px"></span> Lade Artikel …`;
    try {
      const data = await fetchArticle(url);
      const article = addArticleRecord(makeItem(data));
      closeModal();
      toast("Artikel gespeichert.", "success");
      navigate(`/reader/${article.id}`);
    } catch (error) {
      btn.disabled = false;
      btn.innerHTML = `${icon("download", 14)} Laden`;
      toast(error.message, "error", {
        action: { label: "Manuell einfügen", onClick: () => { closeModal(); addDialog(state, { manual: true }); } }
      });
    }
  };
  dialog.addEventListener("click", (event) => {
    if (event.target.closest("[data-cancel]")) { dialog.close(); return; }
    if (event.target.closest("[data-manual]")) { closeModal(); addDialog(state, { manual: true }); return; }
    if (event.target.closest("[data-fetch]")) {
      if (manual) saveManual();
      else loadUrl();
    }
  });
  dialog.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !manual && event.target.id === "article-url") {
      event.preventDefault();
      loadUrl();
    }
  });
  setTimeout(() => dialog.querySelector("input, textarea")?.focus(), 80);
}

export async function mount(view, ctx) {
  const state = {
    articles: items(),
    search: ctx.query.q || "",
    filter: ctx.query.filter || "all"
  };
  const settings = getSettings();

  if (ctx.params.id) {
    let article = state.articles.find((item) => item.id === ctx.params.id);
    if (!article) {
      view.innerHTML = `
        ${pageHead({ kicker: "Lesen", title: "Artikel nicht gefunden", desc: "Vielleicht wurde er gelöscht." })}
        ${emptyState({ iconName: "reader", title: "Dieser Artikel existiert nicht", text: "Zurück zur Bibliothek, um einen anderen zu öffnen.", actionLabel: "Zum Reader", actionAttr: 'data-go="/reader"' })}
      `;
      return () => {};
    }
    let progress = Number(article.progress) || 0;
    const persistProgress = debounce((value) => {
      Store.update("reader", (data) => ({
        ...data,
        items: data.items.map((item) => item.id === article.id
          ? { ...item, progress: Math.round(value), updatedAt: new Date().toISOString(), readAt: value >= 90 && !item.readAt ? new Date().toISOString() : item.readAt }
          : item)
      }));
    }, 500);

    const renderReading = () => {
      if (view._readerScroll) {
        window.removeEventListener("scroll", view._readerScroll);
        view._readerScroll = null;
      }
      const current = items().find((item) => item.id === article.id) || article;
      view.innerHTML = readingHtml(current, getSettings());
      const body = $("#reading-body", view);
      if (body) {
        const start = body.getBoundingClientRect().top + window.scrollY - 120;
        const end = start + body.offsetHeight - window.innerHeight + 160;
        const apply = () => {
          const pct = end > start ? clamp(((window.scrollY - start) / (end - start)) * 100, 0, 100) : 100;
          const bar = $("#reading-progress span", view);
          if (bar) bar.style.width = `${pct}%`;
          if (pct > progress + 1) {
            progress = pct;
            persistProgress(pct);
          }
        };
        window.addEventListener("scroll", apply, { passive: true });
        apply();
        view._readerScroll = apply;
      }
    };

    renderReading();

    const toNote = () => {
      const current = items().find((item) => item.id === article.id) || article;
      const note = {
        id: uid("note"),
        title: current.title,
        body: `${current.url ? `Quelle: ${current.url}\n\n` : ""}${current.content}`,
        tags: ["Reader", current.source].filter(Boolean),
        pinned: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      Store.update("notes", (data) => ({ ...data, items: [note, ...(data.items || [])] }));
      Store.bumpDaily("notes");
      toast("Artikel als Notiz gespeichert.", "success", {
        action: { label: "Notiz öffnen", onClick: () => navigate(`/notizen/${note.id}`) }
      });
    };

    view.addEventListener("click", async (event) => {
      if (event.target.closest("[data-font]")) {
        const delta = Number(event.target.closest("[data-font]").dataset.font);
        const next = clamp((getSettings().readingSize || 17) + delta, 14, 24);
        Store.patch("settings", { readingSize: next });
        const body = $("#reading-body", view);
        if (body) body.style.fontSize = `${next}px`;
        toast(`Schriftgröße: ${next}px`, "info", { duration: 1400 });
        return;
      }
      if (event.target.closest("[data-toggle-read]")) {
        const current = items().find((item) => item.id === article.id);
        const read = !current.readAt;
        Store.update("reader", (data) => ({
          ...data,
          items: data.items.map((item) => item.id === article.id ? { ...item, readAt: read ? new Date().toISOString() : null, progress: read ? 100 : item.progress } : item)
        }));
        toast(read ? "Als gelesen markiert." : "Als ungelesen markiert.", "success");
        renderReading();
        return;
      }
      if (event.target.closest("[data-to-note]")) { toNote(); return; }
      if (event.target.closest("[data-copy-article]")) {
        const current = items().find((item) => item.id === article.id);
        const ok = await copyText(current.url || current.title);
        toast(ok ? "Quelle kopiert." : "Kopieren nicht möglich.", ok ? "success" : "warn");
        return;
      }
      if (event.target.closest("[data-archive-article]")) {
        Store.update("reader", (data) => ({
          ...data,
          items: data.items.map((item) => item.id === article.id ? { ...item, archived: !item.archived } : item)
        }));
        toast("Artikel archiviert.", "info");
        navigate("/reader?filter=archived");
        return;
      }
      if (event.target.closest("[data-delete-article]")) {
        const current = items().find((item) => item.id === article.id);
        const ok = await confirmDialog({
          title: "Artikel löschen?",
          message: `»${current.title}« und der gespeicherte Text werden entfernt.`,
          confirmText: "Löschen",
          danger: true
        });
        if (!ok) return;
        Store.update("reader", (data) => ({ ...data, items: data.items.filter((item) => item.id !== article.id) }));
        toast("Artikel gelöscht.", "info");
        navigate("/reader");
      }
    });

    return () => {
      if (view._readerScroll) window.removeEventListener("scroll", view._readerScroll);
      delete view._readerScroll;
      persistProgress.flush(progress);
    };
  }

  const render = () => {
    state.articles = items();
    const unread = state.articles.filter((item) => !item.readAt && !item.archived).length;
    view.innerHTML = `
      ${pageHead({
        kicker: "Lesen",
        title: "Reader",
        desc: "Artikel als ruhiger Text, ohne Werbung und ohne Ablenkung. Einmal geladen, liest du sie auch ohne Netz.",
        actions: `<button class="btn" data-manual-article>${icon("file-text", 14)} Text einfügen</button><button class="btn btn-primary" data-add-article>${icon("link", 14)} Artikel hinzufügen</button>`
      })}
      <div class="row wrap mb-16" style="gap:8px">
        <div class="chips">
          ${[["all", "Alle"], ["unread", `Ungelesen (${unread})`], ["read", "Gelesen"], ["archived", "Archiv"]].map(([id, label]) => `<button class="chip ${state.filter === id ? "active" : ""}" data-filter="${id}">${label}</button>`).join("")}
        </div>
        <div class="search-box" style="max-width:320px;margin-left:auto">
          ${icon("search", 14)}
          <input class="input input-sm" id="reader-search" placeholder="Artikel durchsuchen …" value="${esc(state.search)}" autocomplete="off">
        </div>
      </div>
      <div id="reader-list">${listHtml(state)}</div>
      <div class="card mt-24" style="display:flex;gap:12px;align-items:flex-start">
        <span class="app-icon">${icon("info", 18)}</span>
        <div class="grow">
          <div class="card-title">Wie der Reader arbeitet</div>
          <p class="small muted" style="margin-top:4px;max-width:80ch">Der Text wird über <span class="mono">r.jina.ai</span> extrahiert und als Markdown lokal gespeichert. Die Originalseite wird nicht eingebettet. Bei Seiten, die das Auslesen blockieren, kannst du den Text manuell einfügen.</p>
        </div>
      </div>
    `;
    if (ctx.query.url) {
      const url = ctx.query.url;
      history.replaceState(null, "", "#/reader");
      setTimeout(() => addDialog(state, { initialUrl: url }), 80);
    } else if (ctx.query.focus === "url") {
      history.replaceState(null, "", "#/reader");
      setTimeout(() => addDialog(state), 80);
    }
  };

  const renderList = () => {
    const list = $("#reader-list", view);
    if (list) list.innerHTML = listHtml(state);
  };

  render();

  view.addEventListener("input", (event) => {
    if (event.target.id !== "reader-search") return;
    state.search = event.target.value;
    renderList();
    const search = $("#reader-search", view);
    if (search) {
      search.focus();
      search.setSelectionRange(search.value.length, search.value.length);
    }
  });

  view.addEventListener("click", (event) => {
    if (event.target.closest("[data-add-article]")) { addDialog(state); return; }
    if (event.target.closest("[data-manual-article]")) { addDialog(state, { manual: true }); return; }
    const filter = event.target.closest("[data-filter]")?.dataset.filter;
    if (filter) { state.filter = filter; renderList(); return; }
    const read = event.target.closest("[data-read]");
    if (read) navigate(`/reader/${read.dataset.read}`);
  });

  return () => {};
}
