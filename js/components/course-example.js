// course-example.js
//
// Ausrufezeichen neben der Überschrift „Eröffnungen“ und die Karte dahinter: Sie zeigt an einem erfundenen Beispiel,
// was in den eigenen Partien steht, sobald man eine Variante gelernt hat.

import { el, svg } from "../core/dom.js";
import { t } from "../core/i18n.js";
import { figurine } from "../analysis/notation.js";
import { courses } from "../training/opening-courses.js";
import { courseHead, courseLine, courseSplit } from "./course-notes.js";

/** Die Beispielpartie: fünf Züge nach Kurs, dann schlägt Weiß mit dem Springer statt mit dem Bauern. */
const MOVES = ["e4", "e5", "Nf3", "Nc6", "Bc4", "Bc5", "c3", "Nf6", "d4", "exd4", "Nxd4", "Nxe4"];

/** Ergebnis im Format von compareWithCourse(). */
function exampleComparison() {
  const course = courses().find((item) => item.id === "italienisch");

  return {
    kind: "me",
    course,
    line: course.lines.find((line) => line.id === "c3d4"),
    isLineLearned: true,
    ply: 10,
    ownMoves: 5,
    expected: ["cxd4"],
    played: "Nxd4",
    rating: "mistake",
  };
}

/** Eine Zeile der Zugliste. */
const moveRow = (index, { ply }) =>
  el(
    "div",
    { class: "mrow" },
    el("span", { class: "no" }, index / 2 + 1),
    [index, index + 1].map((item) =>
      el("span", { class: "mv" + (item < ply ? " on-course" : "") }, figurine(MOVES[item])),
    ),
  );

/** Die Karte mit Erklärung und Beispiel. */
function exampleCard() {
  const comparison = exampleComparison();
  const rows = [];

  for (let i = 0; i < MOVES.length; i += 2) {
    if (i === comparison.ply) {
      rows.push(courseSplit(comparison));
    }
    rows.push(moveRow(i, comparison));
  }

  return el(
    "div",
    { class: "card course-example", id: "course-example", hidden: true },
    el(
      "div",
      null,
      el("h3", null, t("Üben lohnt sich auch für deine Partien")),
      el(
        "p",
        null,
        t(
          "Lerne oder übe hier eine Variante. Danach vergleicht die App deine Partien mit diesem Kurs und zeigt dir, ab welchem Zug du oder dein Gegner abgewichen ist.",
        ),
      ),
      el(
        "ul",
        null,
        el(
          "li",
          null,
          el("b", null, t("In der Partie")),
          t(" sind die Züge nach Kurs markiert. Ein Kasten zeigt die Abweichung."),
        ),
        el("li", null, el("b", null, t("In der Partienliste")), t(" steht es kurz unter der Eröffnung.")),
      ),
      el("p", { class: "muted" }, t("Das gilt auch für Partien, die du schon gespielt hast.")),
    ),
    // Nur zum Ansehen: Die Links und Züge im Beispiel führen nirgendwohin
    el(
      "div",
      { inert: true },
      el("div", { class: "muted small" }, t("Beispiel: in der Partie")),
      el(
        "div",
        { class: "example-box movescard" },
        courseHead(comparison),
        el("div", { class: "moves" }, rows),
      ),
      el("div", { class: "muted small" }, t("Beispiel: in der Partienliste")),
      el(
        "div",
        { class: "example-box example-game" },
        el("span", { class: "res loss" }, t("Niederlage")[0]),
        el("div", null, el("div", { class: "muted" }, "Italian Game"), courseLine(comparison)),
      ),
    ),
  );
}

/** Liefert { button, card }. Der Knopf klappt die Karte auf und zu. */
export function courseExample() {
  const card = exampleCard();

  const button = el(
    "button",
    {
      type: "button",
      class: "info-button",
      title: t("Was bringt mir das für meine Partien?"),
      "aria-label": t("Was bringt mir das für meine Partien?"),
      "aria-expanded": "false",
      "aria-controls": card.id,
      onclick: () => {
        card.hidden = !card.hidden;
        button.setAttribute("aria-expanded", String(!card.hidden));
      },
    },
    svg(
      "svg",
      { viewBox: "0 0 24 24", "aria-hidden": "true" },
      svg("circle", { cx: 12, cy: 12, r: 10 }),
      svg("path", { d: "M12 6.8v6.4M12 16.9v.1" }),
    ),
  );

  return { button, card };
}
