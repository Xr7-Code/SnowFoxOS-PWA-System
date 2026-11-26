// Wissen: Karteikarten mit einem einfachen, nachvollziehbaren Wiederholungssystem.

import { $, esc, navigate, todayKey, uid, shuffle } from "../core/util.js";
import { icon } from "../core/icons.js";
import { Store } from "../core/store.js";
import { pageHead, sectionHead, emptyState, toast, confirmDialog, openModal, closeModal } from "../core/ui.js";
import { STARTER_DECKS } from "../../data/decks.js";

const DAY = 86400000;
const INTERVALS = [1, 2, 4, 8, 16, 32, 64];
const EASY_INTERVALS = [2, 4, 8, 16, 32, 64, 120];

function learnData() {
  return Store.get("learn");
}

function customDecks() {
  return learnData().decks || [];
}

function allDecks() {
  return [
    ...STARTER_DECKS.map((deck) => ({ ...deck, key: `starter:${deck.id}`, source: "starter" })),
    ...customDecks().map((deck) => ({ ...deck, key: `custom:${deck.id}`, source: "custom" }))
  ];
}

function getDeck(key) {
  return allDecks().find((deck) => deck.key === key) || null;
}

function progressFor(key) {
  return learnData().progress?.[key] || {};
}

function cardState(key, index) {
  return progressFor(key)[String(index)] || null;
}

function isDue(card) {
  return !card || !card.due || card.due <= Date.now();
}

function deckStats(deck) {
  const progress = progressFor(deck.key);
  const total = deck.cards.length;
  const learned = deck.cards.filter((_, i) => (progress[String(i)]?.reps || 0) > 0).length;
  const due = deck.cards.filter((_, i) => isDue(progress[String(i)])).length;
  return { total, learned, due, percent: total ? Math.round((learned / total) * 100) : 0 };
}

function statsBar() {
  const data = learnData();
  const stats = data.stats || {};
  const days = stats.days || {};
  const today = days[todayKey()] || 0;
  let streak = 0;
  const cursor = new Date();
  for (let i = 0; i < 366; i += 1) {
    const key = todayKey(cursor);
    if (days[key]) streak += 1;
    else if (i > 0) break;
    cursor.setDate(cursor.getDate() - 1);
  }
  const decks = allDecks();
  const due = decks.reduce((sum, deck) => sum + deckStats(deck).due, 0);
  return `
    <div class="task-stats">
      <div class="task-stat"><strong>${stats.reviews || 0}</strong><span>Wiederholungen</span></div>
      <div class="task-stat"><strong>${today}</strong><span>heute</span></div>
      <div class="task-stat"><strong>${streak}</strong><span>Tage Serie</span></div>
      <div class="task-stat"><strong>${due}</strong><span>fällig</span></div>
    </div>
  `;
}

function deckCard(deck, index) {
  const stats = deckStats(deck);
  return `
    <div class="deck-card" data-open-deck="${esc(deck.key)}" role="button" tabindex="0">
      <div class="deck-top">
        <span class="deck-icon">${icon(deck.icon || "learn", 18)}</span>
        <span class="grow">
          <span class="deck-name">${esc(deck.name)}</span>
          <span class="channel-cat">${deck.source === "starter" ? "Starter-Deck" : "Eigene Kartei"} · ${deck.cards.length} Karten</span>
        </span>
        ${deck.source === "custom" ? `<button class="icon-btn sm" data-edit-deck="${esc(deck.key)}" aria-label="Kartei bearbeiten" title="Bearbeiten">${icon("pencil", 13)}</button>` : ""}
      </div>
      <p class="deck-desc">${esc(deck.desc || "Keine Beschreibung")}</p>
      <div>
        <div class="deck-progress"><span style="width:${stats.percent}%"></span></div>
        <div class="deck-foot" style="margin-top:6px">
          <span>${stats.learned}/${stats.total} gelernt</span>
          <span>${stats.due ? `${stats.due} fällig` : "alles wiederholt"}</span>
        </div>
      </div>
      <div class="row" style="gap:5px">
        <button class="btn btn-sm btn-primary" data-study-deck="${esc(deck.key)}">${icon("play", 12)} ${stats.due ? "Üben" : "Wiederholen"}</button>
        ${deck.source === "starter" ? `<button class="btn btn-sm" data-copy-deck="${esc(deck.key)}">${icon("copy", 12)} Kopieren</button>` : ""}
        ${stats.learned ? `<button class="btn btn-sm" data-reset-deck="${esc(deck.key)}" title="Fortschritt zurücksetzen">${icon("rotate-ccw", 12)}</button>` : ""}
      </div>
    </div>
  `;
}

function deckEditor(deck = null, seed = null) {
  const isEdit = Boolean(deck);
  const source = seed || deck || { name: "", desc: "", icon: "learn", cards: [] };
  const cardsText = (source.cards || []).map((card) => `${card.front} | ${card.back}`).join("\n");
  const body = `
    <div class="field"><label for="deck-name">Name</label><input class="input" id="deck-name" maxlength="70" placeholder="z. B. Spanisch Vokabeln" value="${esc(source.name || "")}"></div>
    <div class="field"><label for="deck-desc">Beschreibung</label><input class="input" id="deck-desc" maxlength="160" placeholder="Worum geht es?" value="${esc(source.desc || "")}"></div>
    <div class="field">
      <label for="deck-cards">Karten <span class="muted">(eine pro Zeile: Frage | Antwort)</span></label>
      <textarea class="textarea" id="deck-cards" rows="10" spellcheck="false" placeholder="Was ist die Hauptstadt von Portugal? | Lissabon">${esc(cardsText)}</textarea>
      <span class="help">Trennzeichen ist der senkrechte Strich. Mehrzeilige Antworten sind nicht vorgesehen – halte Karten kurz.</span>
    </div>
  `;
  const dialog = openModal({
    title: isEdit ? "Kartei bearbeiten" : seed ? "Starter-Deck kopieren" : "Neue Kartei",
    subtitle: "Karten bleiben lokal. Du kannst sie jederzeit ändern.",
    body,
    wide: true,
    footer: `<button class="btn" data-cancel>Abbrechen</button><button class="btn btn-primary" data-save>${icon("check", 14)} Speichern</button>`
  });
  if (!dialog) return;
  const save = () => {
    const name = dialog.querySelector("#deck-name").value.trim();
    if (!name) { toast("Bitte einen Namen eingeben.", "warn"); return; }
    const cards = dialog.querySelector("#deck-cards").value.split("\n").map((line) => {
      const [front, ...rest] = line.split("|");
      return { front: front.trim(), back: rest.join("|").trim() };
    }).filter((card) => card.front && card.back);
    if (!cards.length) { toast("Bitte mindestens eine Karte im Format »Frage | Antwort« eingeben.", "warn"); return; }
    if (isEdit) {
      Store.update("learn", (data) => ({
        ...data,
        decks: data.decks.map((d) => d.id === deck.id ? { ...d, name, desc: dialog.querySelector("#deck-desc").value.trim(), cards } : d)
      }));
      toast("Kartei gespeichert.", "success");
    } else {
      const newDeck = {
        id: uid("deck"),
        name,
        desc: dialog.querySelector("#deck-desc").value.trim(),
        icon: source.icon || "learn",
        cards,
        createdAt: new Date().toISOString()
      };
      Store.update("learn", (data) => ({ ...data, decks: [newDeck, ...(data.decks || [])] }));
      toast("Kartei angelegt.", "success");
    }
    closeModal();
    render();
  };
  dialog.addEventListener("click", (event) => {
    if (event.target.closest("[data-cancel]")) { dialog.close(); return; }
    if (event.target.closest("[data-save]")) save();
  });
}

function studyCardHtml(deck, card, index, total, revealed, session) {
  return `
    <div class="study-top">
      <a class="btn btn-sm" href="#/wissen">${icon("arrow-left", 13)} Wissen</a>
      <span class="tiny muted">${esc(deck.name)}</span>
      <div class="study-progress"><span style="width:${total ? ((session.done / total) * 100).toFixed(1) : 0}%"></span></div>
      <span class="mono tiny muted">${session.done}/${total}</span>
    </div>
    <div class="flashcard" tabindex="0" id="flashcard">
      <div class="fc-label">${revealed ? "Antwort" : "Frage"}</div>
      <div class="fc-front">${esc(card.front)}</div>
      ${revealed ? `<div class="fc-back">${esc(card.back)}</div>` : `<div class="tiny muted">Tippe auf »Antwort zeigen« oder drücke die Leertaste.</div>`}
    </div>
    ${revealed ? `
      <div class="grade-row">
        <button class="grade-btn again" data-grade="again">Nochmal <span>1 · sofort</span></button>
        <button class="grade-btn" data-grade="hard">Schwer <span>2 · 1 Tag</span></button>
        <button class="grade-btn" data-grade="good">Gut <span>3 · ${INTERVALS[Math.min(6, (cardState(deck.key, index)?.box || 0) + 1)]} Tage</span></button>
        <button class="grade-btn easy" data-grade="easy">Einfach <span>4 · ${EASY_INTERVALS[Math.min(6, (cardState(deck.key, index)?.box || 0) + 2)]} Tage</span></button>
      </div>
    ` : `
      <div class="row mt-16" style="justify-content:center">
        <button class="btn btn-primary btn-lg" data-reveal>${icon("eye", 15)} Antwort zeigen</button>
      </div>
    `}
    <div class="row-between mt-16">
      <span class="tiny muted">${icon("keyboard", 11)} Leertaste = zeigen · 1–4 = bewerten</span>
      <button class="link-btn" data-end-study>Session beenden</button>
    </div>
  `;
}

function summaryHtml(deck, session) {
  const total = session.total;
  const percent = total ? Math.round((session.good / total) * 100) : 0;
  return `
    <div class="study-wrap">
      <div class="study-top">
        <a class="btn btn-sm" href="#/wissen">${icon("arrow-left", 13)} Wissen</a>
        <span class="tiny muted">${esc(deck.name)}</span>
      </div>
      <div class="card" style="text-align:center;padding:40px 20px">
        <div class="empty-icon" style="margin:0 auto 12px;width:54px;height:54px">${icon("circle-check", 26)}</div>
        <h1 style="font-size:28px">Session abgeschlossen</h1>
        <p class="muted" style="margin-top:6px">${session.done} ${session.done === 1 ? "Karte" : "Karten"} bearbeitet · ${session.good} sicher · ${session.again} zum Wiederholen</p>
        <div class="task-stats" style="justify-content:center;margin:24px 0 0">
          <div class="task-stat"><strong>${percent}%</strong><span>Trefferquote</span></div>
          <div class="task-stat"><strong>${session.again}</strong><span>Nochmal</span></div>
          <div class="task-stat"><strong>${session.done}</strong><span>Karten</span></div>
        </div>
        <div class="row wrap mt-24" style="justify-content:center;gap:6px">
          <button class="btn btn-primary" data-study-again>${icon("refresh-cw", 14)} Weiter üben</button>
          <a class="btn" href="#/wissen">${icon("layout-grid", 14)} Alle Karteien</a>
        </div>
      </div>
    </div>
  `;
}

function render() {
  const view = $("#view");
  if (!view) return;
  const decks = allDecks();
  view.innerHTML = `
    ${pageHead({
      kicker: "Lernen",
      title: "Wissen",
      desc: "Kurze Karten, klare Antworten. Ein einfaches Wiederholungssystem sorgt dafür, dass Gelerntes sitzen bleibt.",
      actions: `<button class="btn" data-new-deck>${icon("plus", 14)} Neue Kartei</button>`
    })}
    ${statsBar()}
    ${sectionHead("Karteien", `<span class="tiny muted">${decks.length} ${decks.length === 1 ? "Kartei" : "Karteien"}</span>`, "learn")}
    <div class="deck-grid">${decks.map((deck, i) => deckCard(deck, i)).join("")}</div>
    <div class="card mt-24" style="display:flex;gap:12px;align-items:flex-start">
      <span class="app-icon">${icon("sparkles", 18)}</span>
      <div class="grow">
        <div class="card-title">Wie das Wiederholen funktioniert</div>
        <p class="small muted" style="margin-top:4px;max-width:80ch">Jede Karte wandert durch Stufen. »Gut« und »Einfach« verlängern den Abstand, »Nochmal« bringt sie sofort zurück. Es gibt keine Punkte, keine Bestenlisten – nur deinen eigenen Fortschritt.</p>
      </div>
    </div>
  `;
}

function updateDeckProgress(deckKey, index, grade) {
  Store.update("learn", (data) => {
    const progress = { ...(data.progress || {}) };
    const deckProgress = { ...(progress[deckKey] || {}) };
    const current = deckProgress[String(index)] || { box: 0, reps: 0, lapses: 0, due: 0 };
    let box = Number(current.box) || 0;
    let due = Date.now();
    let lapses = Number(current.lapses) || 0;
    if (grade === "again") {
      box = 0;
      due += 10 * 60 * 1000;
      lapses += 1;
    } else if (grade === "hard") {
      box = Math.max(0, box - 1);
      due += DAY;
    } else if (grade === "good") {
      box = Math.min(INTERVALS.length - 1, box + 1);
      due += INTERVALS[box] * DAY;
    } else {
      box = Math.min(EASY_INTERVALS.length - 1, box + 2);
      due += EASY_INTERVALS[box] * DAY;
    }
    deckProgress[String(index)] = {
      box,
      due,
      reps: (Number(current.reps) || 0) + 1,
      lapses,
      last: new Date().toISOString()
    };
    progress[deckKey] = deckProgress;
    const stats = data.stats || { reviews: 0, days: {} };
    const days = { ...(stats.days || {}) };
    days[todayKey()] = (days[todayKey()] || 0) + 1;
    return {
      ...data,
      progress,
      stats: { ...stats, reviews: (stats.reviews || 0) + 1, lastReview: new Date().toISOString(), days }
    };
  });
  Store.bumpDaily("reviews");
}

export async function mount(view, ctx) {
  const deckKey = ctx.params.id ? decodeURIComponent(ctx.params.id) : "";
  const deck = deckKey ? getDeck(deckKey) : null;

  if (!deckKey) {
    render();
  } else if (!deck) {
    view.innerHTML = `
      ${pageHead({ kicker: "Lernen", title: "Kartei nicht gefunden", desc: "Vielleicht wurde sie gelöscht." })}
      ${emptyState({ iconName: "learn", title: "Diese Kartei gibt es nicht", text: "Zurück zur Übersicht, um eine andere zu wählen.", actionLabel: "Zur Übersicht", actionAttr: 'data-go="/wissen"' })}
    `;
  } else {
    const progress = progressFor(deck.key);
    let queue = deck.cards.map((_, i) => i).filter((i) => isDue(progress[String(i)]));
    const allMode = ctx.query.all === "1";
    if (!queue.length || allMode) queue = deck.cards.map((_, i) => i);
    queue = shuffle(queue);
    const session = { queue, index: 0, done: 0, total: queue.length, good: 0, again: 0 };
    let revealed = false;
    let finished = false;

    const renderStudy = () => {
      if (finished || session.index >= session.queue.length) {
        finished = true;
        view.innerHTML = summaryHtml(deck, session);
        return;
      }
      const cardIndex = session.queue[session.index];
      const card = deck.cards[cardIndex];
      view.innerHTML = `<div class="study-wrap">${studyCardHtml(deck, card, cardIndex, session.total, revealed, session)}</div>`;
      setTimeout(() => $("#flashcard", view)?.focus(), 40);
    };

    const grade = (value) => {
      if (!revealed || finished) return;
      const cardIndex = session.queue[session.index];
      updateDeckProgress(deck.key, cardIndex, value);
      session.done += 1;
      if (value === "again") session.again += 1;
      else session.good += 1;
      session.index += 1;
      revealed = false;
      renderStudy();
    };

    renderStudy();

    view.addEventListener("click", (event) => {
      if (event.target.closest("[data-reveal]")) {
        revealed = true;
        renderStudy();
        return;
      }
      const gradeBtn = event.target.closest("[data-grade]");
      if (gradeBtn) { grade(gradeBtn.dataset.grade); return; }
      if (event.target.closest("[data-end-study]")) {
        finished = true;
        renderStudy();
        return;
      }
      if (event.target.closest("[data-study-again]")) {
        const fresh = progressFor(deck.key);
        let next = deck.cards.map((_, i) => i).filter((i) => isDue(fresh[String(i)]));
        if (!next.length) next = deck.cards.map((_, i) => i);
        session.queue = shuffle(next);
        session.index = 0;
        session.done = 0;
        session.total = session.queue.length;
        session.good = 0;
        session.again = 0;
        revealed = false;
        finished = false;
        renderStudy();
      }
    });

    const keyHandler = (event) => {
      if (["INPUT", "TEXTAREA", "SELECT"].includes(event.target.tagName)) return;
      if (event.code === "Space") {
        event.preventDefault();
        if (!revealed) { revealed = true; renderStudy(); }
        return;
      }
      const map = { "1": "again", "2": "hard", "3": "good", "4": "easy" };
      if (map[event.key]) { event.preventDefault(); grade(map[event.key]); }
    };
    document.addEventListener("keydown", keyHandler);

    return () => document.removeEventListener("keydown", keyHandler);
  }

  // Übersicht: Ereignisse
  view.addEventListener("click", async (event) => {
    const study = event.target.closest("[data-study-deck]");
    if (study) { navigate(`/wissen/${encodeURIComponent(study.dataset.studyDeck)}`); return; }
    const open = event.target.closest("[data-open-deck]");
    if (open) {
      const edit = event.target.closest("[data-edit-deck]");
      const copy = event.target.closest("[data-copy-deck]");
      const reset = event.target.closest("[data-reset-deck]");
      if (edit || copy || reset) return;
      navigate(`/wissen/${encodeURIComponent(open.dataset.openDeck)}`);
      return;
    }
    const edit = event.target.closest("[data-edit-deck]");
    if (edit) {
      const key = edit.dataset.editDeck;
      const target = customDecks().find((d) => `custom:${d.id}` === key);
      if (target) deckEditor({ ...target, key });
      return;
    }
    const copy = event.target.closest("[data-copy-deck]");
    if (copy) {
      const target = getDeck(copy.dataset.copyDeck);
      if (target) deckEditor(null, { ...target, name: `${target.name} (Kopie)`, cards: target.cards });
      return;
    }
    const reset = event.target.closest("[data-reset-deck]");
    if (reset) {
      const key = reset.dataset.resetDeck;
      const target = getDeck(key);
      if (!target) return;
      const ok = await confirmDialog({
        title: "Fortschritt zurücksetzen?",
        message: `Der Lernfortschritt von »${target.name}« wird gelöscht. Die Karten bleiben erhalten.`,
        confirmText: "Zurücksetzen",
        danger: true
      });
      if (!ok) return;
      Store.update("learn", (data) => {
        const progress = { ...(data.progress || {}) };
        delete progress[key];
        return { ...data, progress };
      });
      toast("Fortschritt zurückgesetzt.", "success");
      render();
      return;
    }
    if (event.target.closest("[data-new-deck]")) { deckEditor(); return; }
  });

  view.addEventListener("keydown", (event) => {
    if ((event.key === "Enter" || event.key === " ") && event.target.closest("[data-open-deck]")) {
      event.preventDefault();
      const key = event.target.closest("[data-open-deck]").dataset.openDeck;
      if (key) navigate(`/wissen/${encodeURIComponent(key)}`);
    }
  });

  return () => {};
}
