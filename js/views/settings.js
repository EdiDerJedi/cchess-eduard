// settings.js
//
// Seite „Einstellungen“.

import { el } from "../core/dom.js";
import { language, LANGUAGES, setLanguage, t } from "../core/i18n.js";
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
  const nameField = el("input", { type: "text", value: settings.username, placeholder: t("chess.com-Name") });
  const classKeys = ["rapid", "blitz", "bullet", "daily"];
  const classLabels = { rapid: "Rapid", blitz: "Blitz", bullet: "Bullet", daily: "Daily" };
  const savedNote = el("span", { class: "muted small" });
  const analysisProgress = progress();
  const recheck = recheckProgress();
  const isFull = engineInfo.kind === "voll";
  const recheckOpen = isFull ? recheck.total - recheck.done : 0;

  page.append(
    el("div", { class: "head" }, el("h1", null, t("Einstellungen"))),
    el("div", { class: "card form" }, el("h3", null, t("Look")), lookPicker()),
    el(
      "div",
      { class: "card form" },
      el("h3", null, t("Sprache")),
      el(
        "div",
        { class: "row", role: "radiogroup", "aria-label": t("Sprache") },
        LANGUAGES.map(({ id, name }) =>
          el(
            "button",
            {
              type: "button",
              class: "chip" + (id === language ? " on" : ""),
              role: "radio",
              "aria-checked": String(id === language),
              lang: id,
              onclick: () => setLanguage(id),
            },
            name,
          ),
        ),
      ),
      el(
        "p",
        { class: "muted small" },
        t("Beim Umschalten lädt die App kurz neu. Deine Partien und dein Lernstand bleiben."),
      ),
    ),
    el(
      "div",
      { class: "card form" },
      el("h3", null, "chess.com"),
      el(
        "label",
        null,
        t("Dein Benutzername"),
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
                  savedNote.textContent = t("Gespeichert.");
                }
              },
            },
            t("Speichern"),
          ),
          settings.username
            ? el("button", { class: "btn ghost", onclick: refreshNow }, t("Jetzt neue Partien laden"))
            : null,
          savedNote,
        ),
      ),
      el(
        "p",
        { class: "muted small" },
        t(
          "Neue Partien lädt die App von selbst: beim Öffnen und wenn du vom Spielen zu ihr zurückkommst. Ein anderer Name löscht die bisherigen Daten auf diesem Gerät.",
        ),
      ),
    ),
    el(
      "div",
      { class: "card form" },
      el("h3", null, t("Brett")),
      el(
        "label",
        { class: "check" },
        el("input", {
          type: "checkbox",
          checked: settings.sound !== false,
          onchange: (event) => saveSettings({ sound: event.target.checked }),
        }),
        t("Töne beim Ziehen"),
      ),
    ),
    el(
      "div",
      { class: "card form" },
      el("h3", null, t("Analyse mit Stockfish")),
      el(
        "p",
        { class: "muted small" },
        t`${analysisProgress.done} von ${analysisProgress.total} Partien sind analysiert.`,
      ),
      fullEngineAvailable
        ? el(
            "label",
            null,
            t("Stockfish-Version"),
            el(
              "select",
              { onchange: (event) => chooseEngine(event.target.value) },
              [
                ["voll", t("Volle Version (stärker, lädt einmalig 95 MB)")],
                ["lite", t("Lite-Version (sparsam, sofort bereit)")],
              ].map(([value, label]) => el("option", { value, selected: engineInfo.kind === value }, label)),
            ),
            el(
              "span",
              { class: "muted small", style: { fontWeight: 400 } },
              t(
                "Die volle Version braucht etwa 300 MB Arbeitsspeicher pro Instanz. Beim Umschalten lädt die App kurz neu, deine Daten bleiben.",
              ),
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
                ? t`Die volle Version prüft deine Partien im Hintergrund neu: ${recheck.done} von ${recheck.total} sind fertig.`
                : t`${recheckOpen} Partien sind noch mit der Lite-Version geprüft. Die volle Version kann sie im Hintergrund neu prüfen. Dein Trainingsstand bleibt erhalten. Es fallen nur Puzzles weg, bei denen dein Zug doch kein Fehler war.`,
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
              isRechecking() ? t("Neu prüfen beenden") : t("Alle mit der vollen Version neu prüfen"),
            ),
          )
        : null,
      el(
        "label",
        null,
        t("Gründlichkeit"),
        el(
          "select",
          { onchange: (event) => saveSettings({ depth: +event.target.value }) },
          [
            [10, t("Schnell (Tiefe 10)")],
            [12, t("Normal (Tiefe 12)")],
            [14, t("Gründlich (Tiefe 14, etwa dreimal so lang)")],
            [16, t("Sehr gründlich (Tiefe 16, deutlich länger)")],
          ].map(([value, label]) => el("option", { value, selected: settings.depth === value }, label)),
        ),
      ),
      el(
        "label",
        null,
        t("Zeitraum"),
        el(
          "select",
          { onchange: (event) => saveSettings({ months: +event.target.value }) },
          [
            [3, t("Letzte 3 Monate")],
            [6, t("Letzte 6 Monate")],
            [12, t("Letztes Jahr")],
            [0, t("Alle Partien")],
          ].map(([value, label]) => el("option", { value, selected: settings.months === value }, label)),
        ),
      ),
      el(
        "label",
        null,
        t("Diese Partien analysieren"),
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
        t("Gleichzeitige Stockfish-Instanzen"),
        el(
          "select",
          { onchange: (event) => saveSettings({ engines: +event.target.value }) },
          [
            [0, t`Automatisch (hier ${automaticWorkerCount()})`],
            [1, t("1 (schont den Rechner)")],
            [2, "2"],
            [4, isFull ? t("4 (schneller, etwa 1,5 GB Speicher)") : "4"],
            [6, isFull ? t("6 (etwa 2,1 GB Speicher)") : "6"],
          ].map(([value, label]) => el("option", { value, selected: settings.engines === value }, label)),
        ),
      ),
      el(
        "button",
        {
          class: "btn ghost",
          onclick: async () => {
            if (confirm(t("Alle Analysen und den Puzzle-Fortschritt löschen und neu analysieren?"))) {
              await resetAnalysis();
              rerender();
            }
          },
        },
        t("Alles neu analysieren"),
      ),
    ),
    el(
      "div",
      { class: "card form" },
      el("h3", null, t("Daten auf diesem Gerät")),
      el(
        "p",
        { class: "muted small" },
        persistent
          ? t(
              "Partien, Analysen und Puzzle-Fortschritt liegen in diesem Browser auf diesem Gerät. Mit einer Sicherung kannst du sie auf deinen anderen Rechner mitnehmen.",
            )
          : t(
              "Achtung: Dieser Browser erlaubt hier kein dauerhaftes Speichern. Die Daten gehen beim Schließen verloren.",
            ),
      ),
      autoBackupStatus(),
      el(
        "div",
        { class: "row" },
        el("button", { class: "btn ghost", onclick: saveBackupFile }, t("Sicherung speichern")),
        backupButton(t("Sicherung einlesen"), (error) => {
          alert(error || t("Sicherung eingelesen."));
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
        t(
          "Schach-Trainer nutzt Stockfish (GPLv3), und chess.js (BSD). Partien kommen über die öffentliche Schnittstelle von chess.com. Die allgemeinen Puzzles stammen aus der freien Puzzle-Sammlung von Lichess (CC0). Die Vergleichswerte sind aus öffentlichen chess.com-Partien vom November 2026 berechnet.",
        ),
      ),
    ),
  );
}
