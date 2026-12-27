// auto-backup-status.js
//
// Zeile in den Einstellungen: wann zuletzt automatisch gesichert wurde und wo die Dateien liegen.

import { el } from "../core/dom.js";
import { t } from "../core/i18n.js";
import { fmtClock } from "../core/util.js";
import { autoBackup, canAutoBackup, loadBackupStatus } from "../store/auto-backup.js";
import { on } from "../store/state.js";

export function autoBackupStatus() {
  const box = el("div", { class: "auto-backup" });
  const line = (text, isProblem) => el("p", { class: (isProblem ? "down" : "muted") + " small" }, text);

  if (!canAutoBackup) {
    box.append(
      line(
        t(
          "Auf dieser Webseite wird nichts automatisch gesichert. Speichere deshalb ab und zu selbst eine Sicherung.",
        ),
      ),
    );
    return box;
  }

  const draw = () => {
    const { checked, folder, savedAt, error } = autoBackup;
    const isToday = savedAt && new Date(savedAt).toDateString() === new Date().toDateString();

    box.replaceChildren(
      ...[
        error && line(t`Die automatische Sicherung klappt gerade nicht. ${t(error)}`, true),
        savedAt && line(t`Zuletzt automatisch gesichert: ${isToday ? t("heute, ") : ""}${fmtClock(savedAt)}`),
        !savedAt &&
          !error &&
          line(checked ? t("Noch keine automatische Sicherung.") : t("Automatische Sicherung: prüfe …")),
        folder &&
          line(
            t`Die App sichert einmal am Tag von selbst und behält 7 Sicherungen. Sie liegen im Ordner ${folder}`,
          ),
      ].filter(Boolean),
    );
  };

  // Die Seite meldet sich nicht ab, wenn sie verschwindet. Deshalb hört die Zeile selbst auf, sobald sie weg ist
  const stop = on("backup", () => (box.isConnected ? draw() : stop()));

  draw();
  loadBackupStatus();
  return box;
}
