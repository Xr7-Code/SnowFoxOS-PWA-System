// Werkzeuge: kleine, alltägliche Helfer, die ohne Konto und ohne Netz funktionieren.

import { $, copyText, esc, slugify } from "../core/util.js";
import { icon } from "../core/icons.js";
import { pageHead, toast } from "../core/ui.js";

const TOOLS = [
  { id: "passwort", label: "Passwort", icon: "key-round", title: "Passwort-Generator", desc: "Zufällige Passwörter mit echter Entropie – direkt im Browser erzeugt." },
  { id: "einheiten", label: "Einheiten", icon: "ruler", title: "Einheiten umrechnen", desc: "Länge, Masse, Temperatur, Daten, Zeit, Volumen und Geschwindigkeit." },
  { id: "prozent", label: "Prozent", icon: "percent", title: "Prozent-Rechner", desc: "Anteile, Prozentsätze und Änderungen – ohne Taschenrechner-App." },
  { id: "kontrast", label: "Kontrast", icon: "contrast", title: "Farbkontrast prüfen", desc: "Prüfe Text- und Hintergrundfarben nach WCAG AA und AAA." },
  { id: "text", label: "Text", icon: "type", title: "Text-Werkzeug", desc: "Zählen, umwandeln, sortieren, bereinigen und duplizierte Zeilen entfernen." }
];

const UNITS = {
  laenge: {
    label: "Länge",
    units: { mm: "Millimeter", cm: "Zentimeter", m: "Meter", km: "Kilometer", in: "Zoll", ft: "Fuß", yd: "Yard", mi: "Meile" },
    factors: { mm: 0.001, cm: 0.01, m: 1, km: 1000, in: 0.0254, ft: 0.3048, yd: 0.9144, mi: 1609.344 },
    from: "cm", to: "in"
  },
  masse: {
    label: "Masse",
    units: { mg: "Milligramm", g: "Gramm", kg: "Kilogramm", t: "Tonne", oz: "Unze", lb: "Pfund" },
    factors: { mg: 0.001, g: 1, kg: 1000, t: 1000000, oz: 28.349523125, lb: 453.59237 },
    from: "kg", to: "lb"
  },
  temperatur: {
    label: "Temperatur",
    units: { c: "Celsius", f: "Fahrenheit", k: "Kelvin" },
    from: "c", to: "f"
  },
  daten: {
    label: "Daten",
    units: { B: "Byte", KB: "Kilobyte (1000)", MB: "Megabyte", GB: "Gigabyte", TB: "Terabyte", KiB: "Kibibyte (1024)", MiB: "Mebibyte", GiB: "Gibibyte" },
    factors: { B: 1, KB: 1e3, MB: 1e6, GB: 1e9, TB: 1e12, KiB: 1024, MiB: 1048576, GiB: 1073741824 },
    from: "MB", to: "MiB"
  },
  zeit: {
    label: "Zeit",
    units: { ms: "Millisekunden", s: "Sekunden", min: "Minuten", h: "Stunden", d: "Tage", w: "Wochen" },
    factors: { ms: 0.001, s: 1, min: 60, h: 3600, d: 86400, w: 604800 },
    from: "h", to: "min"
  },
  volumen: {
    label: "Volumen",
    units: { ml: "Milliliter", l: "Liter", m3: "Kubikmeter", tsp: "Teelöffel (US)", tbsp: "Esslöffel (US)", cup: "Tasse (US)", gal: "Gallone (US)" },
    factors: { ml: 0.001, l: 1, m3: 1000, tsp: 0.00492892159375, tbsp: 0.01478676478125, cup: 0.2365882365, gal: 3.785411784 },
    from: "l", to: "ml"
  },
  tempo: {
    label: "Geschwindigkeit",
    units: { kmh: "km/h", ms: "m/s", mph: "mph", kn: "Knoten" },
    factors: { kmh: 1, ms: 3.6, mph: 1.609344, kn: 1.852 },
    from: "kmh", to: "mph"
  }
};

function parseHex(value) {
  const hex = String(value || "").trim().replace(/^#/, "");
  if (/^[0-9a-f]{3}$/i.test(hex)) return hex.split("").map((c) => parseInt(c + c, 16));
  if (/^[0-9a-f]{6}$/i.test(hex)) return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return null;
}

function luminance(rgb) {
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(a, b) {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

function cssVar(name, fallback) {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || fallback;
}

function formatAmount(value) {
  if (!Number.isFinite(value)) return "–";
  const abs = Math.abs(value);
  if (abs === 0) return "0";
  if (abs >= 1e12 || (abs < 1e-6 && abs > 0)) return value.toExponential(4).replace(".", ",");
  const digits = abs >= 1000 ? 2 : abs >= 1 ? 4 : 6;
  return new Intl.NumberFormat("de-DE", { maximumFractionDigits: digits }).format(value);
}

function convertUnit(category, value, from, to) {
  const cat = UNITS[category];
  if (!cat) return NaN;
  if (category === "temperatur") {
    let celsius = value;
    if (from === "f") celsius = (value - 32) * 5 / 9;
    if (from === "k") celsius = value - 273.15;
    if (to === "f") return celsius * 9 / 5 + 32;
    if (to === "k") return celsius + 273.15;
    return celsius;
  }
  const factors = cat.factors || {};
  if (!factors[from] || !factors[to]) return NaN;
  return (value * factors[from]) / factors[to];
}

function passwordPool(opts) {
  const lower = "abcdefghijkmnopqrstuvwxyz";
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const digits = "23456789";
  const symbols = "!@#$%&*+-=?._~";
  const lowerAmb = "abcdefghijklmnopqrstuvwxyz";
  const upperAmb = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const digitAmb = "0123456789";
  const parts = [];
  if (opts.lower) parts.push(opts.avoid ? lower : lowerAmb);
  if (opts.upper) parts.push(opts.avoid ? upper : upperAmb);
  if (opts.digits) parts.push(opts.avoid ? digits : digitAmb);
  if (opts.symbols) parts.push(symbols);
  return parts;
}

function generatePassword(opts) {
  const groups = passwordPool(opts);
  if (!groups.length) return "";
  const pool = groups.join("");
  const bytes = new Uint32Array(opts.length);
  crypto.getRandomValues(bytes);
  const chars = groups.map((group, index) => group[bytes[index] % group.length]);
  for (let i = chars.length; i < opts.length; i += 1) chars.push(pool[bytes[i] % pool.length]);
  // Fisher-Yates mit neuen Zufallswerten, damit die Pflichtzeichen nicht vorne kleben.
  const shuffleBytes = new Uint32Array(chars.length);
  crypto.getRandomValues(shuffleBytes);
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = shuffleBytes[i] % (i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

function strengthOf(entropy) {
  if (entropy < 40) return { label: "Schwach", width: 25, color: "var(--danger)" };
  if (entropy < 60) return { label: "Okay", width: 50, color: "var(--warn)" };
  if (entropy < 80) return { label: "Stark", width: 75, color: "var(--ok)" };
  return { label: "Sehr stark", width: 100, color: "var(--accent)" };
}

function passwordPanel(state) {
  const opts = state.password;
  const pw = state.generated || "";
  const groups = passwordPool(opts);
  const poolSize = groups.join("").length || 1;
  const entropy = opts.length * Math.log2(poolSize);
  const strength = strengthOf(entropy);
  return `
    <h2>Passwort-Generator</h2>
    <p class="tp-desc">Erzeugt Zufallspasswörter mit <span class="mono">crypto.getRandomValues</span>. Nichts wird gespeichert oder übertragen.</p>
    <div class="tool-result big" id="pw-result" style="display:flex;align-items:center;gap:10px;min-height:58px">
      <span class="grow mono" style="overflow-wrap:anywhere">${pw ? esc(pw) : `<span class="muted">Noch kein Passwort erzeugt</span>`}</span>
      <button class="icon-btn sm" data-copy-pw aria-label="Passwort kopieren" title="Kopieren" ${pw ? "" : "disabled"}>${icon("copy", 15)}</button>
      <button class="icon-btn sm" data-new-pw aria-label="Neu erzeugen" title="Neu erzeugen">${icon("refresh-cw", 15)}</button>
    </div>
    <div class="strength-bar"><span style="width:${pw ? strength.width : 0}%;background:${strength.color}"></span></div>
    <div class="row-between mt-8">
      <span class="tiny muted">${pw ? `${strength.label} · ca. ${Math.round(entropy)} Bit Entropie` : "Länge und Zeichen wählen"}</span>
      <span class="tiny muted mono">${poolSize} Zeichen im Pool</span>
    </div>
    <div class="divider"></div>
    <div class="field">
      <label for="pw-length">Länge: <span class="mono" id="pw-length-label">${opts.length}</span></label>
      <input type="range" id="pw-length" min="8" max="64" value="${opts.length}">
    </div>
    <div class="tool-grid">
      ${[
        ["lower", "Kleinbuchstaben"],
        ["upper", "Großbuchstaben"],
        ["digits", "Ziffern"],
        ["symbols", "Sonderzeichen"]
      ].map(([key, label]) => `<label class="checkbox small"><input type="checkbox" data-pw-opt="${key}" ${opts[key] ? "checked" : ""}> ${label}</label>`).join("")}
      <label class="checkbox small"><input type="checkbox" data-pw-opt="avoid" ${opts.avoid ? "checked" : ""}> Verwechselbare Zeichen vermeiden</label>
    </div>
    <p class="tiny muted mt-16">Tipp: Ein langes Passwort aus mehreren Wörtern ist oft besser zu merken und trotzdem sicher. Für wichtige Konten zusätzlich einen Passwort-Manager verwenden.</p>
  `;
}

function unitsPanel(state) {
  const cat = UNITS[state.unitCat] || UNITS.laenge;
  const from = state.unitFrom || cat.from;
  const to = state.unitTo || cat.to;
  const value = state.unitValue;
  const result = convertUnit(state.unitCat, value, from, to);
  return `
    <h2>Einheiten umrechnen</h2>
    <p class="tp-desc">Schnelle Umrechnung für Alltag, Küche, Technik und Reisen.</p>
    <div class="chips mb-16">
      ${Object.entries(UNITS).map(([id, c]) => `<button class="chip ${state.unitCat === id ? "active" : ""}" data-unit-cat="${id}">${esc(c.label)}</button>`).join("")}
    </div>
    <div class="tool-grid">
      <div class="field">
        <label for="unit-value">Wert</label>
        <input class="input" id="unit-value" type="number" step="any" value="${Number.isFinite(value) ? value : ""}" placeholder="0">
      </div>
      <div class="field">
        <label for="unit-from">Von</label>
        <select class="select" id="unit-from">${Object.entries(cat.units).map(([id, label]) => `<option value="${id}" ${id === from ? "selected" : ""}>${esc(label)}</option>`).join("")}</select>
      </div>
      <div class="field" style="grid-column:1/-1">
        <label for="unit-to">Nach</label>
        <select class="select" id="unit-to">${Object.entries(cat.units).map(([id, label]) => `<option value="${id}" ${id === to ? "selected" : ""}>${esc(label)}</option>`).join("")}</select>
      </div>
    </div>
    <div class="divider"></div>
    <div class="tiny muted mb-8">Ergebnis</div>
    <div class="tool-result big" id="unit-result" style="display:flex;align-items:center;gap:10px">
      <span class="grow">${Number.isFinite(result) ? `${formatAmount(result)} <span class="muted" style="font-size:13px">${esc(cat.units[to] || to)}</span>` : "–"}</span>
      <button class="icon-btn sm" data-copy-unit aria-label="Ergebnis kopieren" title="Kopieren">${icon("copy", 15)}</button>
    </div>
    <p class="tiny muted mt-12">${Number.isFinite(result) ? `${formatAmount(value)} ${esc(cat.units[from] || from)} = ${formatAmount(result)} ${esc(cat.units[to] || to)}` : "Gib einen gültigen Wert ein."}</p>
  `;
}

function percentPanel() {
  return `
    <h2>Prozent-Rechner</h2>
    <p class="tp-desc">Drei häufige Fragen, direkt beantwortet.</p>
    <div class="field">
      <label>Wie viel sind <span class="mono" id="p1-out">–</span> Prozent von einem Wert?</label>
      <div class="row">
        <input class="input" id="p1-percent" type="number" step="any" placeholder="Prozent" value="19">
        <span class="muted">% von</span>
        <input class="input" id="p1-value" type="number" step="any" placeholder="Wert" value="100">
        <span class="muted">=</span>
        <strong class="mono" id="p1-result" style="min-width:80px;text-align:right">19</strong>
      </div>
    </div>
    <div class="field">
      <label>Wie viel Prozent sind <span class="mono" id="p2-out">–</span> von einem Ganzen?</label>
      <div class="row">
        <input class="input" id="p2-part" type="number" step="any" placeholder="Anteil" value="25">
        <span class="muted">von</span>
        <input class="input" id="p2-total" type="number" step="any" placeholder="Ganzes" value="200">
        <span class="muted">=</span>
        <strong class="mono" id="p2-result" style="min-width:80px;text-align:right">12,5 %</strong>
      </div>
    </div>
    <div class="field" style="margin-bottom:0">
      <label>Prozentuale Änderung: <span class="mono" id="p3-out">–</span></label>
      <div class="row">
        <input class="input" id="p3-from" type="number" step="any" placeholder="von" value="80">
        <span class="muted">auf</span>
        <input class="input" id="p3-to" type="number" step="any" placeholder="auf" value="100">
        <span class="muted">=</span>
        <strong class="mono" id="p3-result" style="min-width:80px;text-align:right">+25 %</strong>
      </div>
    </div>
    <p class="tiny muted mt-16">Prozentangaben werden auf eine Nachkommastelle gerundet. Negative Werte zeigen eine Abnahme.</p>
  `;
}

function contrastPanel(state) {
  const fg = parseHex(state.contrastFg) || [155, 89, 182];
  const bg = parseHex(state.contrastBg) || [21, 22, 26];
  const ratio = contrastRatio(fg, bg);
  const aaNormal = ratio >= 4.5;
  const aaLarge = ratio >= 3;
  const aaaNormal = ratio >= 7;
  const aaaLarge = ratio >= 4.5;
  const textOnBg = luminance(bg) > 0.35 ? "#111111" : "#FFFFFF";
  return `
    <h2>Farbkontrast prüfen</h2>
    <p class="tp-desc">WCAG-Kontrast für Text auf Hintergrund. 4,5:1 ist der Richtwert für normalen Text.</p>
    <div class="tool-grid">
      <div class="field">
        <label for="contrast-fg">Textfarbe</label>
        <div class="row">
          <input type="color" id="contrast-fg" value="${esc(state.contrastFg)}" style="width:46px;height:36px;padding:2px;border:1px solid var(--line-2);border-radius:6px;background:var(--bg)">
          <input class="input mono" id="contrast-fg-hex" value="${esc(state.contrastFg)}" spellcheck="false">
        </div>
      </div>
      <div class="field">
        <label for="contrast-bg">Hintergrund</label>
        <div class="row">
          <input type="color" id="contrast-bg" value="${esc(state.contrastBg)}" style="width:46px;height:36px;padding:2px;border:1px solid var(--line-2);border-radius:6px;background:var(--bg)">
          <input class="input mono" id="contrast-bg-hex" value="${esc(state.contrastBg)}" spellcheck="false">
        </div>
      </div>
    </div>
    <div class="contrast-preview mt-16" style="background:${esc(state.contrastBg)};color:${esc(state.contrastFg)}">
      Der schnelle Fuchs springt über den trägen Hund.
    </div>
    <div class="divider"></div>
    <div class="row-between">
      <div class="tool-result big grow" style="text-align:center">${ratio.toFixed(2).replace(".", ",")} : 1</div>
      <button class="icon-btn sm" data-copy-contrast aria-label="Kontrastwert kopieren" title="Kopieren">${icon("copy", 15)}</button>
    </div>
    <div class="contrast-grid mt-12">
      <span class="badge ${aaNormal ? "ok" : "err"}">AA Text ${aaNormal ? "bestanden" : "nicht erreicht"}</span>
      <span class="badge ${aaLarge ? "ok" : "err"}">AA groß ${aaLarge ? "bestanden" : "nicht erreicht"}</span>
      <span class="badge ${aaaNormal ? "ok" : "err"}">AAA Text ${aaaNormal ? "bestanden" : "nicht erreicht"}</span>
      <span class="badge ${aaaLarge ? "ok" : "err"}">AAA groß ${aaaLarge ? "bestanden" : "nicht erreicht"}</span>
    </div>
    <p class="tiny muted mt-12">„Großer Text“ bedeutet mindestens 18 pt (24 px) oder 14 pt fett (18,7 px).</p>
    <div class="row mt-12" style="gap:6px">
      <button class="btn btn-sm" data-contrast-theme>${icon("sun-moon", 12)} Theme-Farben einsetzen</button>
      <button class="btn btn-sm" data-contrast-swap>${icon("refresh-cw", 12)} Tauschen</button>
    </div>
  `;
}

function textPanel(state) {
  const text = state.text || "";
  const words = (text.trim().match(/\S+/g) || []).length;
  const lines = text ? text.split("\n").length : 0;
  return `
    <h2>Text-Werkzeug</h2>
    <p class="tp-desc">Zählen, umformen und aufräumen. Alles direkt im Browser.</p>
    <textarea class="textarea" id="text-input" rows="9" placeholder="Text hier einfügen …" spellcheck="false">${esc(text)}</textarea>
    <div class="row wrap mt-12" style="gap:6px">
      <button class="btn btn-sm" data-text-action="upper">GROSS</button>
      <button class="btn btn-sm" data-text-action="lower">klein</button>
      <button class="btn btn-sm" data-text-action="title">Titel</button>
      <button class="btn btn-sm" data-text-action="slug">slug</button>
      <button class="btn btn-sm" data-text-action="trim">Zeilen trimmen</button>
      <button class="btn btn-sm" data-text-action="dedupe">Duplikate weg</button>
      <button class="btn btn-sm" data-text-action="sort">Sortieren</button>
      <button class="btn btn-sm" data-text-action="reverse">Umkehren</button>
      <button class="btn btn-sm" data-text-action="clear">Leeren</button>
    </div>
    <div class="divider"></div>
    <div class="row wrap" style="gap:14px">
      <span class="tiny muted"><strong class="mono" style="color:var(--fg)">${text.length}</strong> Zeichen</span>
      <span class="tiny muted"><strong class="mono" style="color:var(--fg)">${text.replace(/\s/g, "").length}</strong> ohne Leerzeichen</span>
      <span class="tiny muted"><strong class="mono" style="color:var(--fg)">${words}</strong> Wörter</span>
      <span class="tiny muted"><strong class="mono" style="color:var(--fg)">${lines}</strong> Zeilen</span>
      <span class="tiny muted"><strong class="mono" style="color:var(--fg)">${(text.match(/\S+/g) || []).length ? Math.max(1, Math.ceil(words / 200)) : 0}</strong> Min. Lesezeit</span>
      <button class="link-btn" data-copy-text style="margin-left:auto">${icon("copy", 11)} Kopieren</button>
    </div>
  `;
}

function panelHtml(state) {
  switch (state.tool) {
    case "einheiten": return unitsPanel(state);
    case "prozent": return percentPanel();
    case "kontrast": return contrastPanel(state);
    case "text": return textPanel(state);
    default: return passwordPanel(state);
  }
}

function updatePercent(view) {
  const p1Percent = Number($("#p1-percent", view)?.value) || 0;
  const p1Value = Number($("#p1-value", view)?.value) || 0;
  const p1 = (p1Percent * p1Value) / 100;
  const p2Part = Number($("#p2-part", view)?.value) || 0;
  const p2Total = Number($("#p2-total", view)?.value) || 0;
  const p2 = p2Total ? (p2Part / p2Total) * 100 : NaN;
  const p3From = Number($("#p3-from", view)?.value) || 0;
  const p3To = Number($("#p3-to", view)?.value) || 0;
  const p3 = p3From ? ((p3To - p3From) / Math.abs(p3From)) * 100 : NaN;
  const set = (sel, value) => { const el = $(sel, view); if (el) el.textContent = value; };
  set("#p1-result", formatAmount(p1));
  set("#p1-out", formatAmount(p1Percent));
  set("#p2-result", Number.isFinite(p2) ? `${formatAmount(p2)} %` : "–");
  set("#p2-out", formatAmount(p2Part));
  set("#p3-result", Number.isFinite(p3) ? `${p3 > 0 ? "+" : ""}${formatAmount(p3)} %` : "–");
  set("#p3-out", Number.isFinite(p3) ? `${formatAmount(p3From)} → ${formatAmount(p3To)}` : "–");
}

function updateUnit(view, state) {
  const cat = UNITS[state.unitCat] || UNITS.laenge;
  const value = Number($("#unit-value", view)?.value);
  state.unitValue = Number.isFinite(value) ? value : 0;
  state.unitFrom = $("#unit-from", view)?.value || cat.from;
  state.unitTo = $("#unit-to", view)?.value || cat.to;
  const result = convertUnit(state.unitCat, state.unitValue, state.unitFrom, state.unitTo);
  const el = $("#unit-result", view);
  if (el) {
    el.innerHTML = `<span class="grow">${Number.isFinite(result) ? `${formatAmount(result)} <span class="muted" style="font-size:13px">${esc(cat.units[state.unitTo] || state.unitTo)}</span>` : "–"}</span><button class="icon-btn sm" data-copy-unit aria-label="Ergebnis kopieren" title="Kopieren">${icon("copy", 15)}</button>`;
  }
  const hint = view.querySelector(".tool-panel > p:last-of-type");
  if (hint) {
    hint.textContent = Number.isFinite(result)
      ? `${formatAmount(state.unitValue)} ${cat.units[state.unitFrom] || state.unitFrom} = ${formatAmount(result)} ${cat.units[state.unitTo] || state.unitTo}`
      : "Gib einen gültigen Wert ein.";
  }
}

function updateContrast(view, state) {
  const fg = parseHex(state.contrastFg);
  const bg = parseHex(state.contrastBg);
  if (!fg || !bg) return;
  const ratio = contrastRatio(fg, bg);
  const preview = $(".contrast-preview", view);
  if (preview) {
    preview.style.background = state.contrastBg;
    preview.style.color = state.contrastFg;
  }
  const result = $(".tool-result.big", view);
  if (result) result.textContent = `${ratio.toFixed(2).replace(".", ",")} : 1`;
  const badges = view.querySelectorAll(".contrast-grid .badge");
  const checks = [
    [ratio >= 4.5, "AA Text"],
    [ratio >= 3, "AA groß"],
    [ratio >= 7, "AAA Text"],
    [ratio >= 4.5, "AAA groß"]
  ];
  badges.forEach((badge, index) => {
    const [ok, label] = checks[index] || [false, ""];
    badge.className = `badge ${ok ? "ok" : "err"}`;
    badge.textContent = `${label} ${ok ? "bestanden" : "nicht erreicht"}`;
  });
}

function updateText(view, state) {
  const text = $("#text-input", view)?.value || "";
  state.text = text;
  const words = (text.trim().match(/\S+/g) || []).length;
  const lines = text ? text.split("\n").length : 0;
  const stats = view.querySelectorAll(".row.wrap .tiny.muted strong");
  if (stats.length >= 5) {
    stats[0].textContent = String(text.length);
    stats[1].textContent = String(text.replace(/\s/g, "").length);
    stats[2].textContent = String(words);
    stats[3].textContent = String(lines);
    stats[4].textContent = String(words ? Math.max(1, Math.ceil(words / 200)) : 0);
  }
}

function applyTextAction(action, state) {
  const text = state.text || "";
  let next = text;
  if (action === "upper") next = text.toUpperCase();
  else if (action === "lower") next = text.toLowerCase();
  else if (action === "title") next = text.replace(/\S+/g, (word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase());
  else if (action === "slug") next = text.split("\n").map((line) => slugify(line)).filter(Boolean).join("-");
  else if (action === "trim") next = text.split("\n").map((line) => line.trim()).join("\n").trim();
  else if (action === "dedupe") {
    const seen = new Set();
    next = text.split("\n").filter((line) => {
      const key = line.trim();
      if (!key) return true;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }).join("\n");
  } else if (action === "sort") next = text.split("\n").sort((a, b) => a.localeCompare(b, "de")).join("\n");
  else if (action === "reverse") next = text.split("\n").reverse().join("\n");
  else if (action === "clear") next = "";
  state.text = next;
  const input = $("#text-input");
  if (input) {
    input.value = next;
    updateText(document.getElementById("view"), state);
  }
  return next;
}

function copyLabel(value, label) {
  copyText(value).then((ok) => {
    toast(ok ? `${label} kopiert.` : "Kopieren nicht möglich.", ok ? "success" : "warn", { duration: 1600 });
  });
}

export async function mount(view, ctx) {
  const saved = JSON.parse(sessionStorage.getItem("snowfox.tools") || "null") || {};
  const state = {
    tool: TOOLS.some((t) => t.id === ctx.query.tool) ? ctx.query.tool : (TOOLS.some((t) => t.id === saved.tool) ? saved.tool : "passwort"),
    password: { length: 20, lower: true, upper: true, digits: true, symbols: true, avoid: true, ...(saved.password || {}) },
    generated: "",
    unitCat: UNITS[saved.unitCat] ? saved.unitCat : "laenge",
    unitFrom: "",
    unitTo: "",
    unitValue: 1,
    contrastFg: cssVar("--accent-text", "#B07CC6").replace(/\s/g, ""),
    contrastBg: cssVar("--bg", "#15161A").replace(/\s/g, ""),
    text: saved.text || ""
  };

  if (!parseHex(state.contrastFg)) state.contrastFg = "#B07CC6";
  if (!parseHex(state.contrastBg)) state.contrastBg = "#15161A";
  const cat = UNITS[state.unitCat];
  state.unitFrom = saved.unitFrom && cat.units[saved.unitFrom] ? saved.unitFrom : cat.from;
  state.unitTo = saved.unitTo && cat.units[saved.unitTo] ? saved.unitTo : cat.to;

  const persist = () => {
    try {
      sessionStorage.setItem("snowfox.tools", JSON.stringify({
        tool: state.tool,
        password: state.password,
        unitCat: state.unitCat,
        unitFrom: state.unitFrom,
        unitTo: state.unitTo,
        text: state.text
      }));
    } catch { /* sessionStorage kann blockiert sein */ }
  };

  const render = () => {
    view.innerHTML = `
      ${pageHead({
        kicker: "Werkzeuge",
        title: "Werkzeuge",
        desc: "Kleine Helfer für den Alltag. Keine Anmeldung, keine Server, keine Daten, die das Gerät verlassen.",
        actions: `<button class="btn" data-copy-tool>${icon("copy", 14)} Kopieren</button>`
      })}
      <div class="tool-layout">
        <nav class="tool-nav" aria-label="Werkzeug wählen">
          ${TOOLS.map((tool) => `<button class="${state.tool === tool.id ? "active" : ""}" data-tool="${tool.id}">${icon(tool.icon, 15)} ${esc(tool.label)}</button>`).join("")}
        </nav>
        <section class="tool-panel" id="tool-panel">${panelHtml(state)}</section>
      </div>
    `;
    if (state.tool === "prozent") updatePercent(view);
    if (state.tool === "kontrast") updateContrast(view, state);
    if (state.tool === "einheiten") updateUnit(view, state);
  };

  const renderPanel = () => {
    const panel = $("#tool-panel", view);
    if (!panel) return;
    panel.innerHTML = panelHtml(state);
    if (state.tool === "prozent") updatePercent(view);
    if (state.tool === "kontrast") updateContrast(view, state);
    if (state.tool === "einheiten") updateUnit(view, state);
    view.querySelectorAll("[data-tool]").forEach((btn) => btn.classList.toggle("active", btn.dataset.tool === state.tool));
  };

  if (state.tool === "passwort") state.generated = generatePassword(state.password);
  render();

  view.addEventListener("input", (event) => {
    if (event.target.id === "pw-length") {
      state.password.length = Number(event.target.value) || 20;
      const label = $("#pw-length-label", view);
      if (label) label.textContent = String(state.password.length);
      state.generated = generatePassword(state.password);
      const result = $("#pw-result .mono", view);
      if (result) result.textContent = state.generated;
      const bar = $(".strength-bar span", view);
      const groups = passwordPool(state.password).join("");
      const entropy = state.password.length * Math.log2(groups.length || 1);
      const strength = strengthOf(entropy);
      if (bar) { bar.style.width = `${strength.width}%`; bar.style.background = strength.color; }
      const hint = $(".row-between .tiny.muted", view);
      if (hint) hint.textContent = `${strength.label} · ca. ${Math.round(entropy)} Bit Entropie`;
      return;
    }
    if (event.target.dataset.pwOpt) {
      state.password[event.target.dataset.pwOpt] = event.target.checked;
      if (!passwordPool(state.password).length) {
        state.password.lower = true;
        const lower = view.querySelector('[data-pw-opt="lower"]');
        if (lower) lower.checked = true;
      }
      state.generated = generatePassword(state.password);
      renderPanel();
      return;
    }
    if (event.target.id === "unit-value" || event.target.id === "unit-from" || event.target.id === "unit-to") {
      updateUnit(view, state);
      persist();
      return;
    }
    if (["p1-percent", "p1-value", "p2-part", "p2-total", "p3-from", "p3-to"].includes(event.target.id)) {
      updatePercent(view);
      return;
    }
    if (event.target.id === "contrast-fg" || event.target.id === "contrast-fg-hex") {
      const hex = event.target.value;
      if (event.target.id === "contrast-fg") {
        state.contrastFg = hex;
        const field = $("#contrast-fg-hex", view);
        if (field) field.value = hex;
      } else {
        const parsed = parseHex(hex);
        if (!parsed) return;
        state.contrastFg = hex.startsWith("#") ? hex : `#${hex}`;
        const picker = $("#contrast-fg", view);
        if (picker) picker.value = state.contrastFg;
      }
      updateContrast(view, state);
      return;
    }
    if (event.target.id === "contrast-bg" || event.target.id === "contrast-bg-hex") {
      const hex = event.target.value;
      if (event.target.id === "contrast-bg") {
        state.contrastBg = hex;
        const field = $("#contrast-bg-hex", view);
        if (field) field.value = hex;
      } else {
        const parsed = parseHex(hex);
        if (!parsed) return;
        state.contrastBg = hex.startsWith("#") ? hex : `#${hex}`;
        const picker = $("#contrast-bg", view);
        if (picker) picker.value = state.contrastBg;
      }
      updateContrast(view, state);
      return;
    }
    if (event.target.id === "text-input") {
      updateText(view, state);
      persist();
    }
  });

  view.addEventListener("change", (event) => {
    if (event.target.id === "unit-from" || event.target.id === "unit-to") {
      updateUnit(view, state);
      persist();
    }
    if (event.target.id === "contrast-fg-hex" || event.target.id === "contrast-bg-hex") {
      // Ungültige Eingaben beim Verlassen zurücksetzen.
      const stateKey = event.target.id.includes("fg") ? "contrastFg" : "contrastBg";
      if (!parseHex(state[stateKey])) {
        state[stateKey] = stateKey === "contrastFg" ? "#B07CC6" : "#15161A";
        renderPanel();
      }
    }
  });

  view.addEventListener("click", async (event) => {
    const tool = event.target.closest("[data-tool]")?.dataset.tool;
    if (tool) {
      state.tool = tool;
      renderPanel();
      persist();
      return;
    }
    const unitCat = event.target.closest("[data-unit-cat]")?.dataset.unitCat;
    if (unitCat) {
      state.unitCat = unitCat;
      const next = UNITS[unitCat];
      state.unitFrom = next.from;
      state.unitTo = next.to;
      state.unitValue = 1;
      renderPanel();
      persist();
      return;
    }
    if (event.target.closest("[data-new-pw]")) {
      state.generated = generatePassword(state.password);
      renderPanel();
      return;
    }
    if (event.target.closest("[data-copy-pw]")) {
      if (state.generated) copyLabel(state.generated, "Passwort");
      return;
    }
    if (event.target.closest("[data-copy-unit]")) {
      const cat = UNITS[state.unitCat];
      const result = convertUnit(state.unitCat, state.unitValue, state.unitFrom, state.unitTo);
      if (Number.isFinite(result)) copyLabel(`${formatAmount(result)} ${cat.units[state.unitTo] || state.unitTo}`, "Ergebnis");
      return;
    }
    if (event.target.closest("[data-copy-contrast]")) {
      const fg = parseHex(state.contrastFg);
      const bg = parseHex(state.contrastBg);
      if (fg && bg) copyLabel(`${contrastRatio(fg, bg).toFixed(2)} : 1`, "Kontrastwert");
      return;
    }
    if (event.target.closest("[data-contrast-theme]")) {
      state.contrastBg = cssVar("--bg", "#15161A").replace(/\s/g, "");
      state.contrastFg = cssVar("--accent-text", "#B07CC6").replace(/\s/g, "");
      renderPanel();
      return;
    }
    if (event.target.closest("[data-contrast-swap]")) {
      [state.contrastFg, state.contrastBg] = [state.contrastBg, state.contrastFg];
      renderPanel();
      return;
    }
    const textAction = event.target.closest("[data-text-action]")?.dataset.textAction;
    if (textAction) {
      applyTextAction(textAction, state);
      persist();
      return;
    }
    if (event.target.closest("[data-copy-text]")) {
      copyLabel(state.text || "", "Text");
      return;
    }
    if (event.target.closest("[data-copy-tool]")) {
      let value = "";
      if (state.tool === "passwort") value = state.generated;
      else if (state.tool === "einheiten") {
        const cat = UNITS[state.unitCat];
        const result = convertUnit(state.unitCat, state.unitValue, state.unitFrom, state.unitTo);
        value = Number.isFinite(result) ? `${formatAmount(result)} ${cat.units[state.unitTo] || state.unitTo}` : "";
      } else if (state.tool === "kontrast") {
        const fg = parseHex(state.contrastFg);
        const bg = parseHex(state.contrastBg);
        value = fg && bg ? `${contrastRatio(fg, bg).toFixed(2)} : 1` : "";
      } else if (state.tool === "text") value = state.text;
      if (!value) { toast("Hier gibt es gerade nichts zu kopieren.", "info"); return; }
      copyLabel(value, "Inhalt");
    }
  });

  return () => { persist(); };
}
