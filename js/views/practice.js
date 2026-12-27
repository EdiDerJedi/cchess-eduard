// practice.js
//
// Seite „Üben“: Einstieg in alle drei Arten von Übungen.

import { el } from "../core/dom.js";
import { t } from "../core/i18n.js";
import { duePuzzles } from "../training/tactics.js";
import { LESSONS } from "../data/endgame-lessons.js";
import { lessonStatus } from "../training/endgame-progress.js";

const countChip = (count, unit) => (count ? `${count} ${unit}` : null);

/** Die Übungen mit einer Figur als Bild. chip = was dort gerade ansteht. */
const practices = () => [
  {
    href: "#/training/puzzles",
    piece: "Q",
    name: t("Puzzles"),
    text: t("Kurze Aufgaben, passend zu deinen Schwächen"),
    chip: countChip(duePuzzles().length, t("zum Wiederholen")),
  },
  {
    href: "#/eroeffnungen",
    piece: "B",
    name: t("Eröffnungen"),
    text: t("Varianten lernen und aus dem Kopf spielen"),
  },
  {
    href: "#/training/endspiele",
    piece: "K",
    name: t("Endspiele"),
    text: t("Erst am Beispiel, dann gegen Stockfish"),
    chip: countChip(LESSONS.filter((lesson) => lessonStatus(lesson.id).cls === "due").length, t("zu üben")),
  },
];

/** Zeichnet die Seite. */
export function render(page) {
  page.append(
    el("div", { class: "head" }, el("h1", null, t("Was möchtest du üben?"))),
    el(
      "div",
      { class: "practices" },
      practices().map(({ href, piece, name, text, chip }, index) =>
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
            chip ? el("span", { class: "duechip" }, chip) : null,
          ),
        ),
      ),
    ),
  );
}
