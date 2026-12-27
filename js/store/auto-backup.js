// auto-backup.js
//
// Sichert den Stand einmal am Tag von selbst. Die Datei schreibt der kleine Server, siehe backup-files.mjs.
// Auf einer Webseite ohne diesen Server (GitHub Pages) ist das ausgeschaltet.

import { t } from "../core/i18n.js";
import { exportBackup, isDatabaseEmpty, persistent, restoreIntoEmpty } from "../core/database.js";
import { sleep } from "../core/util.js";
import { reloadApp } from "./backup.js";
import { emit, hasAccount, store } from "./state.js";

/** Läuft die App auf dem eigenen Rechner? Nur dort gibt es den Server, der sichern kann. */
export const canAutoBackup = ["localhost", "127.0.0.1"].includes(location.hostname);

/** Stand für die Anzeige. error = Text, wenn der letzte Versuch nicht geklappt hat. */
export const autoBackup = { checked: false, folder: "", savedAt: null, error: "" };

const FIRST_CHECK = 20000;
const CHECK_EVERY = 10 * 60000;
const NO_SERVER = t(
  "Das Startprogramm antwortet nicht oder ist veraltet. Schließ sein Fenster und starte den Schach-Trainer neu.",
);

/** Fragt den Server. Wirft einen Fehler mit lesbarem Text. */
async function ask(path = "", options = {}) {
  let response;
  let content;

  try {
    response = await fetch("/api/sicherung" + path, {
      ...options,
      headers: { "X-Schach-Trainer": "1", ...options.headers },
      cache: "no-store",
      signal: AbortSignal.timeout(60000),
    });
    content = await response.json();
  } catch {
    // Auch ein älterer Server ohne Sicherung landet hier, er antwortet nicht mit JSON
    throw new Error(NO_SERVER);
  }
  if (!response.ok) {
    throw new Error(content?.error || NO_SERVER);
  }
  return content;
}

function setStatus(patch) {
  Object.assign(autoBackup, patch, { checked: true });
  emit("backup");
}

/** Gibt es schon etwas, das sich zu sichern lohnt? Die Beispielpartie allein zählt nicht. */
const hasContent = () =>
  (hasAccount() && store.games.length) ||
  [store.openings, store.opfix, store.endgames, store.tactics].some((value) => Object.keys(value || {}).length);

/** Sichert, falls es heute noch nicht passiert ist. Fehler stören die App nicht, sie stehen in den Einstellungen. */
async function backUpToday() {
  try {
    let status = await ask();
    if (!status.savedToday && persistent && hasContent()) {
      status = await ask("", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(await exportBackup()),
      });
    }
    setStatus({ folder: status.folder, savedAt: status.savedAt, error: "" });
  } catch (error) {
    setStatus({ error: error.message || String(error) });
  }
}

/** Startet die tägliche Sicherung. Der erste Versuch wartet kurz, damit er den Start nicht bremst. */
export async function startAutoBackup() {
  if (!canAutoBackup) {
    return;
  }
  await sleep(FIRST_CHECK);
  for (;;) {
    if (!document.hidden) {
      await backUpToday();
    }
    await sleep(CHECK_EVERY);
  }
}

/** Fragt nur den Stand ab, ohne zu sichern. Für die Einstellungen kurz nach dem Start. */
export async function loadBackupStatus() {
  try {
    const { folder, savedAt } = await ask();
    // Ein Fehler beim Sichern bleibt stehen, bis es wieder klappt. Dass der Server fehlte, ist hiermit erledigt
    setStatus({ folder, savedAt, error: autoBackup.error === NO_SERVER ? "" : autoBackup.error });
  } catch (error) {
    setStatus({ error: error.message });
  }
}

/** Sicherung zum Wiederherstellen: { name, day, username, games }. null, wenn es keine gibt oder schon Daten da sind. */
export async function findBackup() {
  if (!canAutoBackup) {
    return null;
  }
  try {
    return (await isDatabaseEmpty()) ? await ask("/angebot") : null;
  } catch {
    return null;
  }
}

/** Spielt die Sicherung ein. Vorhandene Daten überschreibt das nie. */
export async function restoreBackup(name) {
  await restoreIntoEmpty(await ask("/datei/" + name));
  await reloadApp();
}
