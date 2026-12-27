// database.js
//
// Speicher im Browser (IndexedDB) mit vier Tabellen:
//   games     geladene Partien
//   analysis  Ergebnisse von Stockfish, je Partie ein Eintrag
//   puzzles   Puzzles aus eigenen Fehlern
//   meta      Einstellungen und Trainingsstände
// Erlaubt der Browser kein IndexedDB, landet alles nur im Arbeitsspeicher.

import { t } from "./i18n.js";

const DB_NAME = "schachtrainer";
const STORES = ["games", "analysis", "puzzles", "meta"];
const NOT_EMPTY = t("Hier sind schon Daten gespeichert. Die Sicherung wurde nicht eingespielt.");
let dbPromise = null;

/** Ersatzspeicher, falls IndexedDB nicht geht. */
let memory = null;

/** false, wenn nichts dauerhaft gespeichert werden kann. */
export let persistent = true;

/** Öffnet die Datenbank einmal und legt fehlende Tabellen an. */
function openDb() {
  if (memory) {
    return Promise.resolve(null);
  }
  return (dbPromise ??= new Promise((resolve) => {
    const useMemory = () => {
      persistent = false;
      memory = Object.fromEntries(STORES.map((store) => [store, new Map()]));
      resolve(null);
    };

    try {
      const request = indexedDB.open(DB_NAME, 1);

      request.onupgradeneeded = () => {
        for (const store of STORES) {
          if (!request.result.objectStoreNames.contains(store)) {
            request.result.createObjectStore(store, { keyPath: "id" });
          }
        }
      };

      request.onsuccess = () => resolve(request.result);
      request.onerror = useMemory;
      request.onblocked = useMemory;
    } catch {
      useMemory();
    }
  }));
}

/** Führt action in einer Transaktion aus. Ohne IndexedDB bekommt action null. */
function withStore(store, mode, action) {
  return openDb().then((result) => {
    if (result) {
      return new Promise((resolve, reject) => {
        const transaction = result.transaction(store, mode);
        const request = action(transaction.objectStore(store));
        transaction.oncomplete = () => resolve(request && "result" in request ? request.result : undefined);
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error);
      });
    }
    return action(null);
  });
}

export const dbGetAll = (store) =>
  withStore(store, "readonly", (table) => (table ? table.getAll() : [...memory[store].values()]));
export const dbGet = (store, id) =>
  withStore(store, "readonly", (table) => (table ? table.get(id) : memory[store].get(id)));

/** Speichert einen Datensatz. */
export const dbPut = (store, record) =>
  withStore(store, "readwrite", (table) => {
    if (table) {
      table.put(record);
    } else {
      memory[store].set(record.id, record);
    }
  });

/** Speichert viele Datensätze in einem Vorgang. */
export const dbPutMany = (store, records) =>
  withStore(store, "readwrite", (table) => {
    for (const record of records) {
      if (table) {
        table.put(record);
      } else {
        memory[store].set(record.id, record);
      }
    }
  });

/** Löscht einen Datensatz. */
export const dbDelete = (store, id) =>
  withStore(store, "readwrite", (table) => {
    if (table) {
      table.delete(id);
    } else {
      memory[store].delete(id);
    }
  });

/** Löscht viele Datensätze in einem Vorgang. */
export const dbDeleteMany = (store, ids) =>
  withStore(store, "readwrite", (table) => {
    for (const id of ids) {
      if (table) {
        table.delete(id);
      } else {
        memory[store].delete(id);
      }
    }
  });

/** Leert einen ganzen Speicher. */
export const dbClear = (store) =>
  withStore(store, "readwrite", (table) => {
    if (table) {
      table.clear();
    } else {
      memory[store].clear();
    }
  });

/** Alle Daten als Objekt, für „Sicherung speichern“. */
export async function exportBackup() {
  const backup = { app: "schachtrainer", version: 1, exported: new Date().toISOString() };
  for (const store of STORES) {
    backup[store] = await dbGetAll(store);
  }
  return backup;
}

/** Liest eine Sicherung ein. Vorhandene Einträge mit gleicher ID werden überschrieben. */
export async function importBackup(backup) {
  if (!backup || backup.app !== "schachtrainer") {
    throw new Error(t("Das ist keine Sicherung vom Schach-Trainer."));
  }
  for (const store of STORES) {
    if (Array.isArray(backup[store])) {
      await dbPutMany(store, backup[store]);
    }
  }
}

/** Ist noch gar nichts gespeichert, auch keine Einstellung? */
export async function isDatabaseEmpty() {
  for (const store of STORES) {
    if (await withStore(store, "readonly", (table) => (table ? table.count() : memory[store].size))) {
      return false;
    }
  }
  return true;
}

/**
 * Spielt eine Sicherung in die leere Datenbank ein. Prüfen und Schreiben sind ein einziger Vorgang:
 * Steht doch schon etwas drin oder geht etwas schief, bleibt alles, wie es war.
 */
export async function restoreIntoEmpty(backup) {
  if (backup?.app !== "schachtrainer") {
    throw new Error(t("Das ist keine Sicherung vom Schach-Trainer."));
  }
  const db = await openDb();

  if (!db) {
    if (!(await isDatabaseEmpty())) {
      throw new Error(NOT_EMPTY);
    }
    return importBackup(backup);
  }

  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORES, "readwrite");
    let problem = null;
    let unchecked = STORES.length;

    const cancel = (error) => {
      problem ??= error;
      transaction.abort();
    };

    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(problem || transaction.error);

    for (const store of STORES) {
      const request = transaction.objectStore(store).count();
      request.onsuccess = () => {
        if (problem) {
          return;
        }
        if (request.result) {
          return cancel(new Error(NOT_EMPTY));
        }
        if (--unchecked) {
          return;
        }
        try {
          for (const name of STORES) {
            for (const record of backup[name] || []) {
              transaction.objectStore(name).put(record);
            }
          }
        } catch (error) {
          cancel(error);
        }
      };
    }
  });
}
