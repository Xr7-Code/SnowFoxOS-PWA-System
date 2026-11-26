// IndexedDB für Dateien und lokale Medien. Metadaten und Blobs getrennt,
// damit Listen schnell bleiben und große Dateien nicht unnötig geladen werden.

const DB_NAME = "snowfox";
const DB_VERSION = 1;
let dbPromise = null;

function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) {
      reject(new Error("IndexedDB wird von diesem Browser nicht unterstützt."));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("files")) {
        const files = db.createObjectStore("files", { keyPath: "id", autoIncrement: true });
        files.createIndex("kind", "kind", { unique: false });
        files.createIndex("createdAt", "createdAt", { unique: false });
      }
      if (!db.objectStoreNames.contains("blobs")) {
        db.createObjectStore("blobs");
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    req.onerror = () => reject(req.error || new Error("IndexedDB konnte nicht geöffnet werden."));
    req.onblocked = () => reject(new Error("IndexedDB ist blockiert. Bitte andere SnowFox-Tabs schließen."));
  });
  return dbPromise;
}

function requestToPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("Transaktion abgebrochen"));
  });
}

export async function addFile({ name, type = "", size = 0, kind = "file", blob, source = "upload", note = "" }) {
  if (!(blob instanceof Blob)) throw new Error("Keine gültige Datei übergeben.");
  const db = await openDB();
  const meta = {
    name: name || "Unbenannt",
    type: type || blob.type || "",
    size: size || blob.size || 0,
    kind,
    source,
    note,
    createdAt: new Date().toISOString()
  };
  const tx = db.transaction(["files", "blobs"], "readwrite");
  const id = await requestToPromise(tx.objectStore("files").add(meta));
  tx.objectStore("blobs").put(blob, id);
  await txDone(tx);
  return { ...meta, id };
}

export async function getFileMeta(id) {
  const db = await openDB();
  return requestToPromise(db.transaction("files", "readonly").objectStore("files").get(Number(id)));
}

export async function getFileBlob(id) {
  const db = await openDB();
  return requestToPromise(db.transaction("blobs", "readonly").objectStore("blobs").get(Number(id)));
}

export async function getObjectUrl(id) {
  const blob = await getFileBlob(id);
  if (!blob) throw new Error("Datei nicht gefunden.");
  return URL.createObjectURL(blob);
}

export async function listFiles() {
  const db = await openDB();
  const all = await requestToPromise(db.transaction("files", "readonly").objectStore("files").getAll());
  return all.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

export async function updateFileMeta(id, patch) {
  const db = await openDB();
  const tx = db.transaction("files", "readwrite");
  const store = tx.objectStore("files");
  const meta = await requestToPromise(store.get(Number(id)));
  if (!meta) {
    await txDone(tx);
    return null;
  }
  const next = { ...meta, ...patch, id: Number(id) };
  store.put(next);
  await txDone(tx);
  return next;
}

export async function deleteFile(id) {
  const db = await openDB();
  const tx = db.transaction(["files", "blobs"], "readwrite");
  tx.objectStore("files").delete(Number(id));
  tx.objectStore("blobs").delete(Number(id));
  await txDone(tx);
}

export async function clearFiles() {
  const db = await openDB();
  const tx = db.transaction(["files", "blobs"], "readwrite");
  tx.objectStore("files").clear();
  tx.objectStore("blobs").clear();
  await txDone(tx);
}

export async function fileUsage() {
  const files = await listFiles();
  return {
    count: files.length,
    bytes: files.reduce((sum, f) => sum + (f.size || 0), 0),
    files
  };
}

export async function storageEstimate() {
  if (navigator.storage?.estimate) {
    try {
      const est = await navigator.storage.estimate();
      return { usage: est.usage || 0, quota: est.quota || 0 };
    } catch {
      return { usage: 0, quota: 0 };
    }
  }
  return { usage: 0, quota: 0 };
}

export async function persistStorage() {
  if (navigator.storage?.persist) {
    try { return await navigator.storage.persist(); } catch { return false; }
  }
  return false;
}

export async function persisted() {
  if (navigator.storage?.persisted) {
    try { return await navigator.storage.persisted(); } catch { return false; }
  }
  return false;
}
