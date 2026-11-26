// Aufgaben: schnelle Erfassung, Projekte, Prioritäten, Fälligkeit und Fokus-Verknüpfung.

import { $, esc, fmtDate, navigate, todayKey, uid } from "../core/util.js";
import { icon } from "../core/icons.js";
import { Store } from "../core/store.js";
import { pageHead, emptyState, toast, confirmDialog, openModal, closeModal } from "../core/ui.js";

const PRIORITIES = [
  { value: 0, label: "Keine" },
  { value: 1, label: "Niedrig" },
  { value: 2, label: "Mittel" },
  { value: 3, label: "Hoch" }
];

function dateOnly(value) {
  if (!value) return "";
  const d = new Date(`${value}T00:00:00`);
  return Number.isNaN(d.getTime()) ? "" : d;
}

function dueState(task) {
  if (!task.due) return { group: "none", label: "", overdue: false };
  const due = dateOnly(task.due);
  if (!due) return { group: "none", label: "", overdue: false };
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diff = Math.round((due - today) / 86400000);
  const overdue = diff < 0 && !task.done;
  const label = diff === 0 ? "Heute" : diff === 1 ? "Morgen" : diff === -1 ? "Gestern" : fmtDate(due);
  let group = "later";
  if (diff < 0) group = "overdue";
  else if (diff === 0) group = "today";
  else if (diff === 1) group = "tomorrow";
  else if (diff <= 7) group = "week";
  return { group, label, overdue, diff };
}

function sortTasks(tasks) {
  return [...tasks].sort((a, b) => {
    if (Boolean(a.done) !== Boolean(b.done)) return a.done ? 1 : -1;
    const ad = a.due ? dateOnly(a.due)?.getTime() ?? Infinity : Infinity;
    const bd = b.due ? dateOnly(b.due)?.getTime() ?? Infinity : Infinity;
    if (ad !== bd) return ad - bd;
    if ((b.priority || 0) !== (a.priority || 0)) return (b.priority || 0) - (a.priority || 0);
    return String(b.createdAt || "").localeCompare(String(a.createdAt || ""));
  });
}

function prioBars(priority) {
  return `<span class="prio p${priority || 0}" title="Priorität: ${PRIORITIES.find((p) => p.value === (priority || 0))?.label || "Keine"}"><i></i><i></i><i></i></span>`;
}

function taskRow(task, state) {
  const due = dueState(task);
  return `
    <div class="task-row ${task.done ? "done" : ""}" data-task-row="${esc(task.id)}">
      <button class="task-check" data-task-toggle="${esc(task.id)}" aria-label="${task.done ? "Als offen markieren" : "Als erledigt markieren"}">${icon("check", 11)}</button>
      <span class="task-main">
        <span class="task-title">${esc(task.title)}</span>
        <span class="task-meta">
          ${task.project ? `<span>${icon("folder", 9)} ${esc(task.project)}</span>` : ""}
          ${task.priority ? prioBars(task.priority) : ""}
          ${task.due ? `<span class="${due.overdue ? "overdue" : ""}">${icon("calendar", 9)} ${esc(due.label)}</span>` : ""}
          ${task.notes ? `<span>${icon("file-text", 9)} Notiz</span>` : ""}
        </span>
      </span>
      <span class="task-side">
        <button class="icon-btn sm" data-task-focus="${esc(task.id)}" aria-label="Fokus starten" title="Fokus für diese Aufgabe">${icon("timer", 13)}</button>
        <button class="icon-btn sm" data-task-edit="${esc(task.id)}" aria-label="Bearbeiten" title="Bearbeiten">${icon("pencil", 13)}</button>
        <button class="icon-btn sm" data-task-delete="${esc(task.id)}" aria-label="Löschen" title="Löschen">${icon("trash-2", 13)}</button>
      </span>
    </div>
  `;
}

function filteredTasks(state) {
  const q = state.search.toLowerCase();
  return sortTasks(state.tasks.filter((task) => {
    if (state.projectFilter && task.project !== state.projectFilter) return false;
    if (!state.showDone && task.done) return false;
    if (!q) return true;
    return `${task.title} ${task.notes || ""} ${task.project || ""}`.toLowerCase().includes(q);
  }));
}

function groupsHtml(tasks, state) {
  const groups = [
    ["overdue", "Überfällig"],
    ["today", "Heute"],
    ["tomorrow", "Morgen"],
    ["week", "Diese Woche"],
    ["later", "Später"],
    ["none", "Ohne Datum"],
    ["done", "Erledigt"]
  ];
  const buckets = new Map(groups.map(([id]) => [id, []]));
  tasks.forEach((task) => {
    if (task.done) buckets.get("done").push(task);
    else buckets.get(dueState(task).group).push(task);
  });
  return groups.map(([id, label]) => {
    const list = buckets.get(id);
    if (!list.length) return "";
    return `
      <section class="task-group">
        <div class="task-group-title">${esc(label)} <span class="badge">${list.length}</span></div>
        ${list.map((task) => taskRow(task, state)).join("")}
      </section>
    `;
  }).join("");
}

function statsHtml(state) {
  const open = state.tasks.filter((t) => !t.done);
  const overdue = open.filter((t) => dueState(t).overdue).length;
  const doneToday = state.tasks.filter((t) => t.done && t.completedAt && todayKey(new Date(t.completedAt)) === todayKey()).length;
  return `
    <div class="task-stats">
      <div class="task-stat"><strong>${open.length}</strong><span>offen</span></div>
      <div class="task-stat"><strong>${doneToday}</strong><span>heute erledigt</span></div>
      <div class="task-stat"><strong>${overdue}</strong><span>überfällig</span></div>
      <div class="task-stat"><strong>${state.tasks.filter((t) => t.done).length}</strong><span>insgesamt erledigt</span></div>
    </div>
  `;
}

function taskModal(task = null, state = null) {
  const isEdit = Boolean(task);
  const projects = Store.get("tasks").projects || [];
  const current = task || { title: "", notes: "", project: projects[0] || "Persönlich", priority: 1, due: "" };
  const body = `
    <div class="field">
      <label for="task-title">Aufgabe</label>
      <input class="input" id="task-title" maxlength="180" placeholder="Was ist zu tun?" value="${esc(current.title || "")}">
    </div>
    <div class="two-col" style="gap:10px">
      <div class="field">
        <label for="task-project">Projekt</label>
        <select class="select" id="task-project">${projects.map((p) => `<option value="${esc(p)}" ${p === current.project ? "selected" : ""}>${esc(p)}</option>`).join("")}</select>
      </div>
      <div class="field">
        <label for="task-priority">Priorität</label>
        <select class="select" id="task-priority">${PRIORITIES.map((p) => `<option value="${p.value}" ${Number(current.priority) === p.value ? "selected" : ""}>${p.label}</option>`).join("")}</select>
      </div>
    </div>
    <div class="field">
      <label for="task-due">Fällig am <span class="muted">(optional)</span></label>
      <input class="input" type="date" id="task-due" value="${esc(current.due || "")}">
    </div>
    <div class="field" style="margin-bottom:0">
      <label for="task-notes">Notizen <span class="muted">(optional)</span></label>
      <textarea class="textarea" id="task-notes" rows="4" maxlength="4000" placeholder="Kontext, Links, Teilschritte …">${esc(current.notes || "")}</textarea>
    </div>
  `;
  const dialog = openModal({
    title: isEdit ? "Aufgabe bearbeiten" : "Neue Aufgabe",
    subtitle: "Alles bleibt lokal in diesem Browser.",
    body,
    footer: `<button class="btn" data-cancel>Abbrechen</button><button class="btn btn-primary" data-save>${icon("check", 14)} Speichern</button>`
  });
  if (!dialog) return;
  const save = () => {
    const title = dialog.querySelector("#task-title").value.trim();
    if (!title) { toast("Bitte einen Titel eingeben.", "warn"); return; }
    const patch = {
      title,
      notes: dialog.querySelector("#task-notes").value.trim(),
      project: dialog.querySelector("#task-project").value,
      priority: Number(dialog.querySelector("#task-priority").value) || 0,
      due: dialog.querySelector("#task-due").value || ""
    };
    if (isEdit) {
      Store.update("tasks", (data) => ({
        ...data,
        tasks: data.tasks.map((t) => t.id === task.id ? { ...t, ...patch } : t)
      }));
      toast("Aufgabe gespeichert.", "success");
    } else {
      Store.update("tasks", (data) => ({
        ...data,
        tasks: [{ id: uid("task"), ...patch, done: false, createdAt: new Date().toISOString(), completedAt: null }, ...(data.tasks || [])]
      }));
      toast("Aufgabe angelegt.", "success");
    }
    closeModal();
    state?.rerender();
  };
  dialog.addEventListener("click", (event) => {
    if (event.target.closest("[data-cancel]")) { dialog.close(); return; }
    if (event.target.closest("[data-save]")) save();
  });
  dialog.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) save();
  });
}

function parseQuickAdd(raw, projects) {
  let text = String(raw || "").trim();
  let priority = 1;
  let due = "";
  let project = projects[0] || "Persönlich";
  const prio = text.match(/(?:^|\s)!([0-3])(?=\s|$)/);
  if (prio) { priority = Number(prio[1]); text = text.replace(prio[0], " "); }
  const dueMatch = text.match(/(?:^|\s)@(heute|morgen|übermorgen|\d{4}-\d{2}-\d{2})(?=\s|$)/i);
  if (dueMatch) {
    const token = dueMatch[1].toLowerCase();
    const d = new Date();
    if (token === "heute") due = todayKey(d);
    else if (token === "morgen") { d.setDate(d.getDate() + 1); due = todayKey(d); }
    else if (token === "übermorgen") { d.setDate(d.getDate() + 2); due = todayKey(d); }
    else due = token;
    text = text.replace(dueMatch[0], " ");
  }
  const projectMatch = text.match(/(?:^|\s)#([\p{L}\p{N}_-]+)(?=\s|$)/u);
  if (projectMatch) {
    const candidate = projectMatch[1];
    const found = projects.find((p) => p.toLowerCase() === candidate.toLowerCase());
    if (found) {
      project = found;
      text = text.replace(projectMatch[0], " ");
    }
  }
  return { title: text.replace(/\s+/g, " ").trim(), priority, due, project };
}

function projectsModal(state) {
  const data = Store.get("tasks");
  const projects = data.projects || [];
  const body = `
    <div class="col" style="gap:6px">
      ${projects.map((project) => {
        const count = state.tasks.filter((t) => t.project === project && !t.done).length;
        return `
          <div class="list-row" style="border:1px solid var(--line);border-radius:7px">
            <span class="file-icon">${icon("folder", 15)}</span>
            <span class="list-main"><span class="list-title">${esc(project)}</span><span class="list-sub">${count} offene ${count === 1 ? "Aufgabe" : "Aufgaben"}</span></span>
            <span class="list-side"><button class="icon-btn sm" data-remove-project="${esc(project)}" aria-label="Projekt entfernen" ${projects.length <= 1 ? "disabled" : ""}>${icon("trash-2", 13)}</button></span>
          </div>
        `;
      }).join("")}
    </div>
    <div class="divider"></div>
    <div class="field" style="margin:0">
      <label for="new-project">Neues Projekt</label>
      <div class="input-group">
        <input class="input" id="new-project" maxlength="40" placeholder="z. B. Wohnung">
        <button class="btn btn-primary" data-add-project>${icon("plus", 14)} Anlegen</button>
      </div>
    </div>
  `;
  const dialog = openModal({ title: "Projekte", subtitle: "Ordne Aufgaben nach Lebensbereichen.", body });
  if (!dialog) return;
  const rerender = () => {
    closeModal();
    state.rerender();
    projectsModal(state);
  };
  dialog.addEventListener("click", (event) => {
    if (event.target.closest("[data-add-project]")) {
      const name = dialog.querySelector("#new-project").value.trim();
      if (!name) { toast("Bitte einen Namen eingeben.", "warn"); return; }
      if ((Store.get("tasks").projects || []).some((p) => p.toLowerCase() === name.toLowerCase())) {
        toast("Dieses Projekt gibt es bereits.", "info");
        return;
      }
      Store.update("tasks", (d) => ({ ...d, projects: [...(d.projects || []), name] }));
      toast("Projekt angelegt.", "success");
      rerender();
      return;
    }
    const remove = event.target.closest("[data-remove-project]");
    if (remove) {
      const name = remove.dataset.removeProject;
      const fallback = (Store.get("tasks").projects || []).find((p) => p !== name) || "Persönlich";
      Store.update("tasks", (d) => ({
        ...d,
        projects: (d.projects || []).filter((p) => p !== name),
        tasks: d.tasks.map((t) => t.project === name ? { ...t, project: fallback } : t)
      }));
      toast(`Projekt entfernt. Aufgaben wurden »${fallback}« zugeordnet.`, "info");
      rerender();
    }
  });
}

export async function mount(view, ctx) {
  const data = Store.get("tasks");
  const state = {
    tasks: data.tasks || [],
    projects: data.projects || [],
    search: ctx.query.q || "",
    projectFilter: "",
    showDone: false
  };

  const refresh = () => {
    const d = Store.get("tasks");
    state.tasks = d.tasks || [];
    state.projects = d.projects || [];
  };

  const bodyHtml = () => {
    const tasks = filteredTasks(state);
    return `
      ${statsHtml(state)}
      <div class="task-projects">
        <button class="chip ${state.projectFilter ? "" : "active"}" data-project-filter="">Alle Projekte</button>
        ${state.projects.map((p) => {
          const count = state.tasks.filter((t) => t.project === p && !t.done).length;
          return `<button class="chip ${state.projectFilter === p ? "active" : ""}" data-project-filter="${esc(p)}">${esc(p)}<span class="count">${count}</span></button>`;
        }).join("")}
        <button class="chip ghost" data-manage-projects>${icon("settings", 11)} Projekte</button>
      </div>
      <form class="task-quickadd" id="task-quickadd">
        <input class="input" id="task-quick-input" placeholder="Neue Aufgabe … !1–!3 Priorität, @heute, #Projekt" autocomplete="off" maxlength="180">
        <button class="btn btn-primary" type="submit">${icon("plus", 14)} Hinzufügen</button>
      </form>
      <div class="row-between mb-12 wrap" style="gap:8px">
        <div class="search-box" style="max-width:320px">
          ${icon("search", 14)}
          <input class="input input-sm" id="task-search" placeholder="Aufgaben durchsuchen …" value="${esc(state.search)}" autocomplete="off">
        </div>
        <label class="checkbox tiny muted" style="margin:0"><input type="checkbox" id="task-show-done" ${state.showDone ? "checked" : ""}> Erledigte anzeigen</label>
      </div>
      ${tasks.length ? groupsHtml(tasks, state) : emptyState({
        iconName: state.search || state.projectFilter ? "search" : "check",
        title: state.search || state.projectFilter ? "Keine Aufgabe passt" : "Der Tag ist offen",
        text: state.search || state.projectFilter ? "Passe Suche oder Projektfilter an." : "Lege die erste Aufgabe an – oder starte direkt einen Fokusblock.",
        actionLabel: state.search || state.projectFilter ? "" : "Fokus starten",
        actionAttr: 'data-go="/fokus?start=1"'
      })}
      ${state.tasks.some((t) => t.done) ? `<div class="row mt-16"><button class="btn btn-sm btn-danger" data-clear-done>${icon("trash-2", 12)} Erledigte aufräumen</button></div>` : ""}
    `;
  };

  const render = () => {
    refresh();
    view.innerHTML = `
      ${pageHead({
        kicker: "Tun",
        title: "Aufgaben",
        desc: "Ein ehrlicher Blick auf das, was ansteht. Prioritäten, Fälligkeit und ein direkter Weg in den Fokus.",
        actions: `<button class="btn" data-manage-projects>${icon("folder", 14)} Projekte</button><button class="btn btn-primary" data-new-task>${icon("plus", 14)} Aufgabe</button>`
      })}
      <div id="tasks-body">${bodyHtml()}</div>
    `;
    if (ctx.query.new) {
      history.replaceState(null, "", "#/aufgaben");
      taskModal(null, state);
    }
  };

  const rerender = () => {
    const body = $("#tasks-body", view);
    if (body) body.innerHTML = bodyHtml();
  };

  const toggleTask = (id) => {
    let becameDone = false;
    Store.update("tasks", (d) => ({
      ...d,
      tasks: d.tasks.map((task) => {
        if (task.id !== id) return task;
        becameDone = !task.done;
        return { ...task, done: becameDone, completedAt: becameDone ? new Date().toISOString() : null };
      })
    }));
    if (becameDone) Store.bumpDaily("tasksDone");
    rerender();
  };

  const removeTask = async (id) => {
    const task = state.tasks.find((t) => t.id === id);
    if (!task) return;
    const ok = await confirmDialog({
      title: "Aufgabe löschen?",
      message: `»${task.title}« wird entfernt. Das lässt sich nicht rückgängig machen.`,
      confirmText: "Löschen",
      danger: true
    });
    if (!ok) return;
    Store.update("tasks", (d) => ({ ...d, tasks: d.tasks.filter((t) => t.id !== id) }));
    toast("Aufgabe gelöscht.", "info");
    rerender();
  };

  render();

  view.addEventListener("submit", (event) => {
    if (event.target.id !== "task-quickadd") return;
    event.preventDefault();
    const input = $("#task-quick-input", view);
    const parsed = parseQuickAdd(input.value, state.projects);
    if (!parsed.title) { toast("Bitte eine Aufgabe eingeben.", "warn"); input.focus(); return; }
    Store.update("tasks", (d) => ({
      ...d,
      tasks: [{
        id: uid("task"),
        title: parsed.title,
        notes: "",
        project: parsed.project,
        priority: parsed.priority,
        due: parsed.due,
        done: false,
        createdAt: new Date().toISOString(),
        completedAt: null
      }, ...(d.tasks || [])]
    }));
    input.value = "";
    toast("Aufgabe angelegt.", "success", { duration: 1600 });
    rerender();
    input.focus();
  });

  view.addEventListener("input", (event) => {
    if (event.target.id === "task-search") {
      state.search = event.target.value;
      rerender();
      const search = $("#task-search", view);
      if (search) {
        search.focus();
        search.setSelectionRange(search.value.length, search.value.length);
      }
    }
  });

  view.addEventListener("change", (event) => {
    if (event.target.id === "task-show-done") {
      state.showDone = event.target.checked;
      rerender();
    }
  });

  view.addEventListener("click", (event) => {
    const toggle = event.target.closest("[data-task-toggle]");
    if (toggle) { toggleTask(toggle.dataset.taskToggle); return; }
    const edit = event.target.closest("[data-task-edit]");
    if (edit) { taskModal(state.tasks.find((t) => t.id === edit.dataset.taskEdit), state); return; }
    const del = event.target.closest("[data-task-delete]");
    if (del) { removeTask(del.dataset.taskDelete); return; }
    const focus = event.target.closest("[data-task-focus]");
    if (focus) { navigate(`/fokus?task=${encodeURIComponent(focus.dataset.taskFocus)}&start=1`); return; }
    if (event.target.closest("[data-new-task]")) { taskModal(null, state); return; }
    if (event.target.closest("[data-manage-projects]")) { projectsModal(state); return; }
    const project = event.target.closest("[data-project-filter]");
    if (project) { state.projectFilter = project.dataset.projectFilter; rerender(); return; }
    if (event.target.closest("[data-clear-done]")) {
      const count = state.tasks.filter((t) => t.done).length;
      confirmDialog({
        title: "Erledigte aufräumen?",
        message: `${count} erledigte ${count === 1 ? "Aufgabe wird" : "Aufgaben werden"} dauerhaft entfernt.`,
        confirmText: "Aufräumen",
        danger: true
      }).then((ok) => {
        if (!ok) return;
        Store.update("tasks", (d) => ({ ...d, tasks: d.tasks.filter((t) => !t.done) }));
        toast("Erledigte Aufgaben entfernt.", "success");
        rerender();
      });
    }
  });

  return () => {};
}
