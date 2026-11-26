// Toasts, Dialoge und wiederverwendbare UI-Bausteine.

import { esc, $ } from "./util.js";
import { icon } from "./icons.js";

const TOAST_ICONS = {
  info: "info",
  success: "circle-check",
  error: "circle-x",
  warn: "triangle-alert"
};

function toastRoot() {
  let root = $("#toasts");
  if (!root) {
    root = document.createElement("div");
    root.id = "toasts";
    root.setAttribute("aria-live", "polite");
    document.body.append(root);
  }
  return root;
}

export function toast(message, type = "info", options = {}) {
  const { duration = type === "error" ? 6500 : 4200, action = null } = options;
  const root = toastRoot();
  const node = document.createElement("div");
  node.className = `toast ${type}`;
  node.setAttribute("role", type === "error" ? "alert" : "status");
  node.innerHTML = `${icon(TOAST_ICONS[type] || "info", 15)}<div class="toast-text">${esc(message)}</div>`;
  if (action?.label) {
    const btn = document.createElement("button");
    btn.className = "link-btn toast-action";
    btn.textContent = action.label;
    btn.addEventListener("click", () => {
      try { action.onClick?.(); } finally { node.remove(); }
    });
    node.querySelector(".toast-text").append(" ", btn);
  }
  const close = document.createElement("button");
  close.className = "icon-btn sm toast-close";
  close.setAttribute("aria-label", "Hinweis schließen");
  close.innerHTML = icon("x", 13);
  close.addEventListener("click", () => node.remove());
  node.append(close);
  root.append(node);
  if (duration > 0) {
    let timer = setTimeout(() => node.remove(), duration);
    node.addEventListener("mouseenter", () => clearTimeout(timer));
    node.addEventListener("mouseleave", () => { timer = setTimeout(() => node.remove(), 1800); });
  }
  return node;
}

// ---------- Dialog ----------
export function openModal({ title, subtitle = "", body = "", footer = "", wide = false, className = "", onClose = null }) {
  const dialog = $("#modal");
  if (!dialog) return null;
  if (dialog.open) dialog.close();
  dialog.className = wide ? "modal-wide" : "";
  if (className) dialog.classList.add(className);
  dialog.innerHTML = `
    <div class="modal-head">
      <div>
        <h2>${esc(title)}</h2>
        ${subtitle ? `<p>${esc(subtitle)}</p>` : ""}
      </div>
      <button class="icon-btn sm" data-close-modal aria-label="Dialog schließen">${icon("x", 15)}</button>
    </div>
    <div class="modal-body"></div>
    ${footer ? `<div class="modal-foot">${footer}</div>` : ""}
  `;
  const bodyEl = dialog.querySelector(".modal-body");
  if (body instanceof Node) bodyEl.append(body);
  else bodyEl.innerHTML = body;
  const closeHandler = () => {
    if (typeof onClose === "function") onClose();
  };
  dialog.addEventListener("close", closeHandler, { once: true });
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
    if (event.target.closest("[data-close-modal]")) dialog.close();
  });
  dialog.showModal();
  setTimeout(() => {
    const focusable = dialog.querySelector("input:not([type=hidden]), textarea, select, button.btn-primary");
    focusable?.focus();
  }, 60);
  return dialog;
}

export function closeModal() {
  const dialog = $("#modal");
  if (dialog?.open) dialog.close();
}

export function confirmDialog({ title = "Bestätigen", message = "", confirmText = "Bestätigen", cancelText = "Abbrechen", danger = false } = {}) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    const dialog = openModal({
      title,
      body: `<p style="font-size:13.5px;line-height:1.6">${esc(message)}</p>`,
      footer: `<button class="btn" data-cancel>${esc(cancelText)}</button><button class="btn ${danger ? "btn-danger" : "btn-primary"}" data-confirm>${esc(confirmText)}</button>`,
      onClose: () => finish(false)
    });
    if (!dialog) { finish(false); return; }
    dialog.querySelector("[data-cancel]")?.addEventListener("click", () => { finish(false); dialog.close(); });
    dialog.querySelector("[data-confirm]")?.addEventListener("click", () => { finish(true); dialog.close(); });
  });
}

export function alertDialog({ title = "Hinweis", message = "", button = "Verstanden" } = {}) {
  return new Promise((resolve) => {
    const dialog = openModal({
      title,
      body: `<p style="font-size:13.5px;line-height:1.6">${esc(message)}</p>`,
      footer: `<button class="btn btn-primary" data-ok>${esc(button)}</button>`,
      onClose: () => resolve()
    });
    dialog?.querySelector("[data-ok]")?.addEventListener("click", () => { dialog.close(); resolve(); });
  });
}

// ---------- Bausteine ----------
export function pageHead({ kicker = "", title = "", desc = "", actions = "" }) {
  return `
    <header class="page-head">
      <div>
        ${kicker ? `<div class="page-kicker">${esc(kicker)}</div>` : ""}
        <h1 class="page-title">${esc(title)}</h1>
        ${desc ? `<p class="page-desc">${desc}</p>` : ""}
      </div>
      ${actions ? `<div class="page-actions">${actions}</div>` : ""}
    </header>
  `;
}

export function sectionHead(title, actions = "", iconName = "") {
  return `
    <div class="section-head">
      <h2 class="section-title">${iconName ? icon(iconName, 14) : ""}${esc(title)}</h2>
      ${actions ? `<div class="section-actions">${actions}</div>` : ""}
    </div>
  `;
}

export function emptyState({ iconName = "sparkles", title = "Noch nichts hier", text = "", actionLabel = "", actionAttr = "", extra = "" } = {}) {
  return `
    <div class="empty">
      <div class="empty-icon">${icon(iconName, 22)}</div>
      <h3>${esc(title)}</h3>
      ${text ? `<p>${esc(text)}</p>` : ""}
      ${actionLabel ? `<button class="btn" ${actionAttr}>${esc(actionLabel)}</button>` : ""}
      ${extra}
    </div>
  `;
}

export function loadingRow(text = "Wird geladen …") {
  return `<div class="loading-row"><span class="spinner"></span><span>${esc(text)}</span></div>`;
}

export function skeletonMedia(count = 6) {
  return `<div class="media-grid">${Array.from({ length: count }, () => `
    <div class="media-card">
      <div class="skeleton skeleton-cover"></div>
      <div class="skeleton skeleton-line" style="width:88%"></div>
      <div class="skeleton skeleton-line" style="width:52%"></div>
    </div>`).join("")}</div>`;
}

export function chips(items, activeId, dataAttr = "data-chip") {
  return `<div class="chips">${items.map((item) => {
    const id = typeof item === "string" ? item : item.id;
    const label = typeof item === "string" ? item : item.label;
    const count = typeof item === "string" ? "" : item.count;
    return `<button class="chip ${String(activeId) === String(id) ? "active" : ""}" ${dataAttr}="${esc(id)}">${esc(label)}${count != null ? `<span class="count">${esc(count)}</span>` : ""}</button>`;
  }).join("")}</div>`;
}

export function badge(text, tone = "") {
  return `<span class="badge ${tone}">${esc(text)}</span>`;
}

export function providerBadge(name, ok = null) {
  return `<span class="provider-badge ${ok === true ? "ok" : ok === false ? "err" : ""}">${esc(name)}</span>`;
}

export function iconButton(name, label, attrs = "", cls = "") {
  return `<button class="icon-btn ${cls}" ${attrs} aria-label="${esc(label)}" title="${esc(label)}">${icon(name, 16)}</button>`;
}

export function optionList(items, selected, valueKey = "id", labelKey = "name") {
  return items.map((item) => {
    const value = typeof item === "string" ? item : item[valueKey];
    const label = typeof item === "string" ? item : item[labelKey];
    return `<option value="${esc(value)}" ${String(value) === String(selected) ? "selected" : ""}>${esc(label)}</option>`;
  }).join("");
}

export function toggleRow({ title, desc = "", control = "", id = "" }) {
  return `
    <div class="settings-row" ${id ? `id="${esc(id)}"` : ""}>
      <div class="sr-main">
        <div class="sr-title">${esc(title)}</div>
        ${desc ? `<div class="sr-desc">${desc}</div>` : ""}
      </div>
      <div class="sr-control">${control}</div>
    </div>
  `;
}

export function switchControl(id, checked, label = "") {
  return `<label class="switch"><input type="checkbox" id="${esc(id)}" ${checked ? "checked" : ""} aria-label="${esc(label)}"><span class="track"></span></label>`;
}
