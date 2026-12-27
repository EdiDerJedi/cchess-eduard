// backup.js
//
// Sicherung als Datei speichern und wieder einlesen.

import { el } from "../core/dom.js";
import { t } from "../core/i18n.js";
import { exportBackup, importBackup } from "../core/database.js";
import { emit } from "./state.js";
import { loadAll } from "./games.js";
import { startWorkers } from "./analysis-queue.js";
import { wake } from "./sync.js";

/** Bietet alle Daten als Datei zum Herunterladen an. */
export async function saveBackupFile() {
  const blob = new Blob([JSON.stringify(await exportBackup())], { type: "application/json" });

  const link = el("a", {
    href: URL.createObjectURL(blob),
    download: `schach-trainer-sicherung-${new Date().toISOString().slice(0, 10)}.json`,
  });

  document.body.append(link);
  link.click();
  link.remove();
}

/** Liest eine Sicherungsdatei ein. Wirft einen Fehler mit lesbarem Text, wenn sie nicht passt. */
async function loadBackupFile(file) {
  let backup;

  try {
    backup = JSON.parse(await file.text());
  } catch {
    throw new Error(t("Die Datei konnte nicht gelesen werden."));
  }

  await importBackup(backup);
  await reloadApp();
}

/** Übernimmt frisch eingelesene Daten in die laufende App. */
export async function reloadApp() {
  await loadAll();
  emit("games");
  emit("analysis");
  startWorkers();
  wake(0);
}

/** Knopf zum Auswählen einer Sicherung. onDone(null) nach Erfolg, sonst onDone(Fehlertext). */
export const backupButton = (label, onDone, className = "btn ghost") =>
  el(
    "label",
    { class: className },
    label,
    el("input", {
      type: "file",
      accept: ".json,application/json",
      class: "hidden-input",
      onchange: async (event) => {
        const file = event.target.files[0];
        event.target.value = "";

        if (file) {
          try {
            await loadBackupFile(file);
            onDone(null);
          } catch (error) {
            onDone(error.message || String(error));
          }
        }
      },
    }),
  );
