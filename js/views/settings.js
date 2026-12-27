// settings.js
//
// Seite „Einstellungen“.

import { el } from "../core/dom.js";
import { persistent } from "../core/database.js";
import { chooseEngine, engineInfo, fullEngineAvailable } from "../engine/stockfish-loader.js";
import { store } from "../store/state.js";
import { saveSettings } from "../store/games.js";
import { backupButton, saveBackupFile } from "../store/backup.js";
import { refreshNow } from "../store/sync.js";
import {
  automaticWorkerCount,
  isRechecking,
  progress,
  recheckProgress,
  resetAnalysis,
  setRechecking,
} from "../store/analysis-queue.js";
import { autoBackupStatus } from "../components/auto-backup-status.js";
import { lookPicker } from "../components/look-picker.js";

/** Zeichnet die Einstellungen. */
export function render(page, rerender) {
  const settings = store.settings;
  const nameField = el("input", { type: "text", value: settings.username, placeholder: "chess.com-Name" });
  const classKeys = ["rapid", "blitz", "bullet", "daily"];
  const classLabels = { rapid: "Rapid", blitz: "Blitz", bullet: "Bullet", daily: "Daily" };
  const savedNote = el("span", { class: "muted small" });
  const analysisProgress = progress();
  const recheck = recheckProgress();
  const isFull = engineInfo.kind === "voll";
  const recheckOpen = isFull ? recheck.total - recheck.done : 0;

  page.append(
    el("div", { class: "head" }, el("h1", null, "Einstellungen")),
    el("div", { class: "card form" }, el("h3", null, "Look"), lookPicker()),
    el(
      "div",
      { class: "card form" },
      el("h3", null, "chess.com"),
      el(
        "label",
        null,
        "Dein Benutzername",
        el(
          "div",
          { class: "row" },
          nameField,
          el(
            "button",
            {
              class: "btn",
              onclick: async () => {
                const username = nameField.value.trim();
                if (username) {
                  await saveSettings({ username, visited: true });
                  savedNote.textContent = "Gespeichert.";
                }
              },
            },
            "Speichern",
          ),
          settings.username
            ? el("button", { class: "btn ghost", onclick: refreshNow }, "Jetzt neue Partien laden")
            : null,
          savedNote,
        ),
      ),
      el(
        "p",
        { class: "muted small" },
        "Neue Partien lädt die App von selbst: beim Öffnen und wenn du vom Spielen zu ihr zurückkommst. Ein anderer Name löscht die bisherigen Daten auf diesem Gerät.",
      ),
    ),
    el(
      "div",
      { class: "card form" },
      el("h3", null, "Brett"),
      el(
        "label",
        { class: "check" },
        el("input", {
          type: "checkbox",
          checked: settings.sound !== false,
          onchange: (event) => saveSettings({ sound: event.target.checked }),
        }),
        "Töne beim Ziehen",
      ),
    ),
    el(
      "div",
      { class: "card form" },
      el("h3", null, "Analyse mit Stockfish"),
      el(
        "p",
        { class: "muted small" },
        `${analysisProgress.done} von ${analysisProgress.total} Partien sind analysiert.`,
      ),
      fullEngineAvailable
        ? el(
            "label",
            null,
            "Stockfish-Version",
            el(
              "select",
              { onchange: (event) => chooseEngine(event.target.value) },
              [
                ["voll", "Volle Version (stärker, lädt einmalig 95 MB)"],
                ["lite", "Lite-Version (sparsam, sofort bereit)"],
              ].map(([value, label]) => el("option", { value, selected: engineInfo.kind === value }, label)),
            ),
            el(
              "span",
              { class: "muted small", style: { fontWeight: 400 } },
              "Die volle Version braucht etwa 300 MB Arbeitsspeicher pro Instanz. Beim Umschalten lädt die App kurz neu, deine Daten bleiben.",
            ),
          )
        : null,
      recheckOpen
        ? el(
            "div",
            { class: "recheck" },
            el(
              "p",
              { class: "muted small" },
              isRechecking()
                ? `Die volle Version prüft deine Partien im Hintergrund neu: ${recheck.done} von ${recheck.total} sind fertig.`
                : `${recheckOpen} Partien sind noch mit der Lite-Version geprüft. Die volle Version kann sie im Hintergrund neu prüfen. Dein Trainingsstand bleibt erhalten. Es fallen nur Puzzles weg, bei denen dein Zug doch kein Fehler war.`,
            ),
            el(
              "button",
              {
                class: "btn ghost",
                onclick: async () => {
                  await setRechecking(!isRechecking());
                  rerender();
                },
              },
              isRechecking() ? "Neu prüfen beenden" : "Alle mit der vollen Version neu prüfen",
            ),
          )
        : null,
      el(
        "label",
        null,
        "Gründlichkeit",
        el(
          "select",
          { onchange: (event) => saveSettings({ depth: +event.target.value }) },
          [
            [10, "Schnell (Tiefe 10)"],
            [12, "Normal (Tiefe 12)"],
            [14, "Gründlich (Tiefe 14, etwa dreimal so lang)"],
            [16, "Sehr gründlich (Tiefe 16, deutlich länger)"],
          ].map(([value, label]) => el("option", { value, selected: settings.depth === value }, label)),
        ),
      ),
      el(
        "label",
        null,
        "Zeitraum",
        el(
          "select",
          { onchange: (event) => saveSettings({ months: +event.target.value }) },
          [
            [3, "Letzte 3 Monate"],
            [6, "Letzte 6 Monate"],
            [12, "Letztes Jahr"],
            [0, "Alle Partien"],
          ].map(([value, label]) => el("option", { value, selected: settings.months === value }, label)),
        ),
      ),
      el(
        "label",
        null,
        "Diese Partien analysieren",
        el(
          "div",
          { class: "row" },
          classKeys.map((key) =>
            el(
              "label",
              { class: "check" },
              el("input", {
                type: "checkbox",
                checked: settings.classes.includes(key),
                onchange: (event) =>
                  saveSettings({
                    classes: event.target.checked
                      ? [...new Set([...settings.classes, key])]
                      : settings.classes.filter((timeClass) => timeClass !== key),
                  }),
              }),
              classLabels[key],
            ),
          ),
        ),
      ),
      el(
        "label",
        null,
        "Gleichzeitige Stockfish-Instanzen",
        el(
          "select",
          { onchange: (event) => saveSettings({ engines: +event.target.value }) },
          [
            [0, `Automatisch (hier ${automaticWorkerCount()})`],
            [1, "1 (schont den Rechner)"],
            [2, "2"],
            [4, isFull ? "4 (schneller, etwa 1,5 GB Speicher)" : "4"],
            [6, isFull ? "6 (etwa 2,1 GB Speicher)" : "6"],
          ].map(([value, label]) => el("option", { value, selected: settings.engines === value }, label)),
        ),
      ),
      el(
        "button",
        {
          class: "btn ghost",
          onclick: async () => {
            if (confirm("Alle Analysen und den Puzzle-Fortschritt löschen und neu analysieren?")) {
              await resetAnalysis();
              rerender();
            }
          },
        },
        "Alles neu analysieren",
      ),
    ),
    el(
      "div",
      { class: "card form" },
      el("h3", null, "Daten auf diesem Gerät"),
      el(
        "p",
        { class: "muted small" },
        persistent
          ? "Partien, Analysen und Puzzle-Fortschritt liegen in diesem Browser auf diesem Gerät. Mit einer Sicherung kannst du sie auf deinen anderen Rechner mitnehmen."
          : "Achtung: Dieser Browser erlaubt hier kein dauerhaftes Speichern. Die Daten gehen beim Schließen verloren.",
      ),
      autoBackupStatus(),
      el(
        "div",
        { class: "row" },
        el("button", { class: "btn ghost", onclick: saveBackupFile }, "Sicherung speichern"),
        backupButton("Sicherung einlesen", (error) => {
          alert(error || "Sicherung eingelesen.");
          rerender();
        }),
      ),
    ),
    el(
      "div",
      { class: "card" },
      el(
        "p",
        { class: "muted small" },
        "Schach-Trainer nutzt Stockfish (GPLv3), und chess.js (BSD). Partien kommen über die öffentliche Schnittstelle von chess.com. Die allgemeinen Puzzles stammen aus der freien Puzzle-Sammlung von Lichess (CC0). Die Vergleichswerte sind aus öffentlichen chess.com-Partien vom November 2026 berechnet.",
      ),
    ),
  );
}
