// Kleine Helfer, die überall gebraucht werden.

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

export function esc(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function attr(value) {
  return esc(value).replaceAll("`", "&#96;");
}

export function uid(prefix = "id") {
  const rnd = crypto.getRandomValues(new Uint8Array(6));
  return `${prefix}_${Date.now().toString(36)}_${Array.from(rnd, (b) => b.toString(36)).join("").slice(0, 6)}`;
}

export function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

export function debounce(fn, wait = 250) {
  let t;
  const wrapped = (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), wait);
  };
  wrapped.cancel = () => clearTimeout(t);
  wrapped.flush = (...args) => {
    clearTimeout(t);
    fn(...args);
  };
  return wrapped;
}

export function throttle(fn, wait = 100) {
  let last = 0;
  let timer;
  return (...args) => {
    const now = Date.now();
    const left = wait - (now - last);
    if (left <= 0) {
      clearTimeout(timer);
      last = now;
      fn(...args);
    } else if (!timer) {
      timer = setTimeout(() => {
        last = Date.now();
        timer = null;
        fn(...args);
      }, left);
    }
  };
}

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function fmtTime(seconds) {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return "--:--";
  const s = Math.floor(seconds % 60);
  const m = Math.floor((seconds / 60) % 60);
  const h = Math.floor(seconds / 3600);
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function fmtDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return "";
  const h = Math.floor(seconds / 3600);
  const m = Math.round((seconds % 3600) / 60);
  if (h > 0) return `${h} Std. ${m ? `${m} Min.` : ""}`.trim();
  return `${Math.max(1, m)} Min.`;
}

export function fmtBytes(bytes) {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const n = bytes / 1024 ** i;
  return `${n.toFixed(i === 0 || n >= 100 ? 0 : 1)} ${units[i]}`;
}

export function fmtViews(n) {
  if (!n && n !== 0) return "";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(".0", "")} Mio. Aufrufe`;
  if (n >= 1000) return `${(n / 1000).toFixed(1).replace(".0", "")} Tsd. Aufrufe`;
  return `${n} Aufrufe`;
}

export function fmtNumber(n) {
  return new Intl.NumberFormat("de-DE").format(n || 0);
}

const dateFmt = new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "short", year: "numeric" });
const dateLongFmt = new Intl.DateTimeFormat("de-DE", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const timeFmt = new Intl.DateTimeFormat("de-DE", { hour: "2-digit", minute: "2-digit" });

export function fmtDate(value, long = false) {
  if (!value) return "";
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return (long ? dateLongFmt : dateFmt).format(d);
}

export function fmtDateTime(value) {
  if (!value) return "";
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return `${dateFmt.format(d)}, ${timeFmt.format(d)} Uhr`;
}

export function fmtClock(value = new Date()) {
  return timeFmt.format(value instanceof Date ? value : new Date(value));
}

export function relTime(value) {
  if (!value) return "";
  const d = value instanceof Date ? value : new Date(value);
  const diff = Date.now() - d.getTime();
  if (Number.isNaN(diff)) return "";
  if (diff < 0) {
    const ahead = -diff;
    if (ahead < 3600_000) return `in ${Math.max(1, Math.round(ahead / 60000))} Min.`;
    if (ahead < 86400_000) return `in ${Math.round(ahead / 3600_000)} Std.`;
    return `in ${Math.round(ahead / 86400_000)} Tagen`;
  }
  if (diff < 60_000) return "gerade eben";
  if (diff < 3600_000) return `vor ${Math.round(diff / 60_000)} Min.`;
  if (diff < 86400_000) return `vor ${Math.round(diff / 3600_000)} Std.`;
  if (diff < 7 * 86400_000) return `vor ${Math.round(diff / 86400_000)} Tagen`;
  return fmtDate(d);
}

export function todayKey(date = new Date()) {
  const d = new Date(date);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function dayKeyOffset(offset = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return todayKey(d);
}

export function startOfDay(date = new Date()) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

export function greeting(date = new Date()) {
  const h = date.getHours();
  if (h < 5) return "Gute Nacht";
  if (h < 11) return "Guten Morgen";
  if (h < 18) return "Guten Tag";
  return "Guten Abend";
}

export function parseQuery(search = location.hash) {
  const qIndex = search.indexOf("?");
  if (qIndex < 0) return {};
  const params = new URLSearchParams(search.slice(qIndex + 1));
  return Object.fromEntries(params.entries());
}

export function navigate(path) {
  const next = path.startsWith("#") ? path : `#${path.startsWith("/") ? "" : "/"}${path}`;
  if (location.hash === next) {
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  } else {
    location.hash = next;
  }
}

export function isOnline() {
  return navigator.onLine !== false;
}

export function downloadFile(filename, content, mime = "application/octet-stream") {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.append(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand("copy"); } catch { ok = false; }
    ta.remove();
    return ok;
  }
}

export function youtubeId(input) {
  if (!input) return "";
  const raw = String(input).trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(raw)) return raw;
  try {
    const url = new URL(raw);
    if (url.hostname === "youtu.be") return url.pathname.slice(1, 12);
    if (url.hostname.includes("youtube.com") || url.hostname.includes("youtube-nocookie.com")) {
      if (url.searchParams.get("v")) return url.searchParams.get("v").slice(0, 11);
      const m = url.pathname.match(/\/(?:embed|shorts|live|v)\/([a-zA-Z0-9_-]{11})/);
      if (m) return m[1];
    }
  } catch {
    const m = raw.match(/(?:v=|youtu\.be\/|\/shorts\/|\/embed\/)([a-zA-Z0-9_-]{11})/);
    if (m) return m[1];
  }
  return "";
}

export function isYouTubeUrl(input) {
  return Boolean(youtubeId(input));
}

export function thumbFor(videoId, quality = "mqdefault") {
  return videoId ? `https://i.ytimg.com/vi/${videoId}/${quality}.jpg` : "";
}

export function decodeEntities(text) {
  const ta = document.createElement("textarea");
  ta.innerHTML = String(text ?? "");
  return ta.value;
}

export function initials(text, max = 2) {
  return String(text || "?")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, max)
    .map((w) => w[0]?.toUpperCase() || "")
    .join("");
}

export function plural(n, one, many) {
  return `${fmtNumber(n)} ${n === 1 ? one : many}`;
}

export function wordCount(text) {
  return (String(text || "").trim().match(/\S+/g) || []).length;
}

export function readingMinutes(text) {
  return Math.max(1, Math.round(wordCount(text) / 220));
}

export function truncate(text, length = 120) {
  const s = String(text || "").replace(/\s+/g, " ").trim();
  return s.length > length ? `${s.slice(0, length - 1).trimEnd()}…` : s;
}

export function slugify(text) {
  return String(text || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

export function safeUrl(url) {
  try {
    const u = new URL(String(url), location.href);
    if (!["http:", "https:"].includes(u.protocol)) return "";
    return u.href;
  } catch {
    return "";
  }
}

export function fileKind(mime = "", name = "") {
  const m = String(mime).toLowerCase();
  const n = String(name).toLowerCase();
  if (m.startsWith("image/") || /\.(png|jpe?g|gif|webp|avif|svg)$/.test(n)) return "image";
  if (m.startsWith("video/") || /\.(mp4|webm|mkv|mov|ogv)$/.test(n)) return "video";
  if (m.startsWith("audio/") || /\.(mp3|ogg|wav|m4a|flac|opus|aac)$/.test(n)) return "audio";
  if (m.startsWith("text/") || /\.(txt|md|markdown|json|csv|log|js|css|html)$/.test(n)) return "text";
  if (m === "application/pdf" || /\.pdf$/.test(n)) return "pdf";
  if (/\.(zip|rar|7z|tar|gz)$/.test(n)) return "archive";
  return "file";
}

export function fileIcon(kind) {
  return {
    image: "image",
    video: "file-video",
    audio: "file-audio",
    text: "file-text",
    pdf: "file",
    archive: "file-archive",
    file: "file"
  }[kind] || "file";
}

// ---------- Markdown ----------
function mdInline(input) {
  let s = esc(input);
  s = s.replace(/`([^`]+)`/g, "<code>$1</code>");
  s = s.replace(/!\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)/g, '<img src="$2" alt="$1" loading="lazy" referrerpolicy="no-referrer">');
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/(^|[\s(])\*([^*\n]+)\*/g, "$1<em>$2</em>");
  s = s.replace(/(^|[\s(])_([^_\n]+)_/g, "$1<em>$2</em>");
  s = s.replace(/~~([^~]+)~~/g, "<del>$1</del>");
  return s;
}

export function markdown(text) {
  const lines = String(text ?? "").replace(/\r\n/g, "\n").split("\n");
  const out = [];
  let i = 0;
  let inCode = false;
  let code = [];
  let listType = null;
  let paragraph = [];

  const flushParagraph = () => {
    if (!paragraph.length) return;
    out.push(`<p>${paragraph.map(mdInline).join("<br>")}</p>`);
    paragraph = [];
  };
  const closeList = () => {
    if (listType) {
      out.push(`</${listType}>`);
      listType = null;
    }
  };

  while (i < lines.length) {
    const line = lines[i];
    if (/^```/.test(line.trim())) {
      if (inCode) {
        out.push(`<pre><code>${esc(code.join("\n"))}</code></pre>`);
        code = [];
        inCode = false;
      } else {
        flushParagraph();
        closeList();
        inCode = true;
      }
      i += 1;
      continue;
    }
    if (inCode) {
      code.push(line);
      i += 1;
      continue;
    }
    if (!line.trim()) {
      flushParagraph();
      closeList();
      i += 1;
      continue;
    }
    const heading = line.match(/^(#{1,4})\s+(.+)$/);
    if (heading) {
      flushParagraph();
      closeList();
      const level = heading[1].length;
      out.push(`<h${level}>${mdInline(heading[2])}</h${level}>`);
      i += 1;
      continue;
    }
    if (/^\s*([-*_])\s*\1\s*\1[\s\-*_]*$/.test(line)) {
      flushParagraph();
      closeList();
      out.push("<hr>");
      i += 1;
      continue;
    }
    if (/^>\s?/.test(line)) {
      flushParagraph();
      closeList();
      const quote = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) {
        quote.push(lines[i].replace(/^>\s?/, ""));
        i += 1;
      }
      out.push(`<blockquote>${markdown(quote.join("\n"))}</blockquote>`);
      continue;
    }
    const ul = line.match(/^\s*[-*+]\s+(.+)$/);
    const ol = line.match(/^\s*\d+[.)]\s+(.+)$/);
    if (ul || ol) {
      flushParagraph();
      const type = ul ? "ul" : "ol";
      if (listType !== type) {
        closeList();
        out.push(`<${type}>`);
        listType = type;
      }
      out.push(`<li>${mdInline((ul || ol)[1])}</li>`);
      i += 1;
      continue;
    }
    closeList();
    paragraph.push(line);
    i += 1;
  }
  if (inCode && code.length) out.push(`<pre><code>${esc(code.join("\n"))}</code></pre>`);
  flushParagraph();
  closeList();
  return out.join("\n");
}

export function stripMarkdown(text) {
  return String(text || "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[#>*_`~-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function escapeRegExp(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function highlight(text, query) {
  const q = String(query || "").trim();
  if (!q) return esc(text);
  const parts = q.split(/\s+/).filter(Boolean).map(escapeRegExp);
  if (!parts.length) return esc(text);
  const re = new RegExp(`(${parts.join("|")})`, "gi");
  return esc(text).replace(re, "<mark>$1</mark>");
}

export function groupBy(items, fn) {
  return items.reduce((acc, item) => {
    const key = fn(item);
    (acc[key] ||= []).push(item);
    return acc;
  }, {});
}

export function sortBy(items, fn, dir = 1) {
  return [...items].sort((a, b) => {
    const va = fn(a);
    const vb = fn(b);
    if (va == null && vb == null) return 0;
    if (va == null) return 1;
    if (vb == null) return -1;
    if (typeof va === "string" || typeof vb === "string") return String(va).localeCompare(String(vb), "de") * dir;
    return (va - vb) * dir;
  });
}

export function randomChoice(list) {
  return list[Math.floor(Math.random() * list.length)];
}

export function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
