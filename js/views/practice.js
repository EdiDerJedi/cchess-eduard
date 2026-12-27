// practice.js
//
// Seite „Üben“: Einstieg in alle fünf Arten von Übungen.

import { el } from "../core/dom.js";
import { nowSeconds } from "../core/util.js";
import { store } from "../store/state.js";
import { isClearPuzzle } from "../training/daily-plan.js";
import { duePuzzles } from "../training/tactics.js";
import { missedWins, winProgress } from "../training/missed-wins.js";
import { LESSONS } from "../data/endgame-lessons.js";
import { lessonStatus } from "../training/endgame-progress.js";
import { openingMistakeSummary } from "./opening-mistakes.js";

/** Die Übungen mit einer Figur als Bild. count = Zahl der offenen Aufgaben, die gerade dran sind. */
const practices = () => [
  {
    href: "#/training/puzzles",
    piece: "Q",
    name: "Puzzles",
    text: "Kurze Aufgaben, passend zu deinen Schwächen",
    count: duePuzzles().length,
    unit: "zum Wiederholen",
  },
  {
    href: "#/training/fehler",
    piece: "P",
    name: "Eigene Fehler",
    text: "Stellungen aus deinen Partien, diesmal richtig",
    count: [...store.puzzles.values()].filter(
      (puzzle) => isClearPuzzle(puzzle) && puzzle.tries > 0 && puzzle.due <= nowSeconds(),
    ).length,
    unit: "zum Wiederholen",
  },
  {
    href: "#/eroeffnungen",
    piece: "B",
    name: "Eröffnungen",
    text: "Varianten lernen und typische Patzer abstellen",
    count: openingMistakeSummary().due,
    unit: "zu korrigieren",
  },
  {
    href: "#/training/endspiele",
    piece: "K",
    name: "Endspiele",
    text: "Erst am Beispiel, dann gegen Stockfish",
    count: LESSONS.filter((lesson) => lessonStatus(lesson.id).cls === "due").length,
    unit: "zu üben",
  },
  {
    href: "#/training/siege",
    piece: "R",
    name: "Verpasste Siege",
    text: "Gewonnene Stellungen doch noch gewinnen",
    count: missedWins().filter((win) => !winProgress(win.id).won).length,
    unit: "offen",
  },
];

/** Zeichnet die Seite. */
export function render(page) {
  page.append(
    el("div", { class: "head" }, el("h1", null, "Was möchtest du üben?")),
    el(
      "div",
      { class: "practices" },
      practices().map(({ href, piece, name, text, count, unit }, index) =>
        el(
          "a",
          { class: "practice", href },
          el(
            "span",
            { class: "practice-sq " + (index % 2 ? "light" : "dark") },
            el("i", { class: "pc " + (index % 2 ? "b" : "w") + piece }),
          ),
          el(
            "span",
            { class: "practice-text" },
            el("b", null, name),
            el("span", { class: "muted" }, text),
            count ? el("span", { class: "duechip" }, `${count} ${unit}`) : null,
          ),
        ),
      ),
    ),
  );
}
