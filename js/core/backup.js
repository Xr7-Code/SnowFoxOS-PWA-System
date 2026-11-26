// Backup: alle oder ausgewählte localStorage-Module als JSON sichern.
// Große Dateien aus IndexedDB sind bewusst nicht enthalten – sie werden
// einzeln in der Ablage heruntergeladen.

import { Store, MODULES } from "./store.js";
import { downloadFile, todayKey } from "./util.js";

export function validateBackup(payload) {
  if (!payload || typeof payload !== "object") {
    return { valid: false, error: "Die Datei enthält kein gültiges JSON-Objekt." };
  }
  if (payload.app !== "SnowFox" || !payload.modules || typeof payload.modules !== "object") {
    return { valid: false, error: "Das ist kein SnowFox-Backup (App-Kennung oder »modules« fehlt)." };
  }
  const modules = Object.keys(payload.modules).filter((name) => MODULES[name]);
  if (!modules.length) return { valid: false, error: "Das Backup enthält keine bekannten Module." };
  return {
    valid: true,
    modules,
    exportedAt: payload.exportedAt || "",
    version: payload.version || 1
  };
}

export function exportBackup(names = Object.keys(MODULES)) {
  const payload = Store.exportSelection(names);
  downloadFile(`snowfox-backup-${todayKey()}.json`, JSON.stringify(payload, null, 2), "application/json");
  Store.markBackup();
  return payload;
}

export function exportModule(name) {
  if (!MODULES[name]) throw new Error("Unbekanntes Modul.");
  const payload = Store.exportSelection([name]);
  downloadFile(`snowfox-${name}-${todayKey()}.json`, JSON.stringify(payload, null, 2), "application/json");
  return payload;
}

export async function readBackupFile(file) {
  if (!file) throw new Error("Keine Datei ausgewählt.");
  if (file.size > 12 * 1024 * 1024) throw new Error("Die Datei ist größer als 12 MB. Das sieht nicht nach einem SnowFox-Backup aus.");
  const text = await file.text();
  let payload;
  try {
    payload = JSON.parse(text);
  } catch {
    throw new Error("Die Datei ist kein gültiges JSON.");
  }
  const check = validateBackup(payload);
  if (!check.valid) throw new Error(check.error);
  return { payload, ...check };
}

export function importBackup(payload, { mode = "replace", names = null } = {}) {
  const check = validateBackup(payload);
  if (!check.valid) throw new Error(check.error);
  const allowed = names ? names.filter((name) => check.modules.includes(name)) : check.modules;
  const count = Store.importSelection(payload, { mode, names: allowed });
  return { count, modules: allowed };
}

export function backupAgeText(lastBackup) {
  if (!lastBackup) return "Noch kein Backup";
  const diff = Date.now() - new Date(lastBackup).getTime();
  if (diff < 3600_000) return "vor wenigen Minuten";
  if (diff < 86400_000) return `vor ${Math.round(diff / 3600_000)} Stunden`;
  return `vor ${Math.round(diff / 86400_000)} Tagen`;
}
