// database.js
//
// Speicher im Browser (IndexedDB) mit vier Tabellen:
//   games     geladene Partien
//   analysis  Ergebnisse von Stockfish, je Partie ein Eintrag
//   puzzles   Puzzles aus eigenen Fehlern
//   meta      Einstellungen und Trainingsstände
// Erlaubt der Browser kein IndexedDB, landet alles nur im Arbeitsspeicher.

const DB_NAME = "schachtrainer";
const STORES = ["games", "analysis", "puzzles", "meta"];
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
    throw new Error("Das ist keine Sicherung vom Schach-Trainer.");
  }
  for (const store of STORES) {
    if (Array.isArray(backup[store])) {
      await dbPutMany(store, backup[store]);
    }
  }
}
