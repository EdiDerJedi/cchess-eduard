// course-notes.js
//
// Zeigt den Vergleich mit dem Eröffnungskurs in der Zugliste einer Partie und in der Partienliste.

import { el } from "../core/dom.js";
import { figurine } from "../analysis/notation.js";
import { compareWithCourse } from "../training/course-compare.js";

const RATING_CLASS = { good: "info", inaccuracy: "warn", mistake: "bad" };

const REPLY_TEXT = { good: "war gut", inaccuracy: "war etwas ungenau", mistake: "war ein Fehler" };

/** Farbe der Abweichung. Weicht der Gegner ab oder fehlt die Analyse, bleibt sie neutral. */
const toneOf = ({ kind, rating }) =>
  kind === "end" || kind === "over" ? "good" : (kind === "me" && RATING_CLASS[rating]) || "neutral";

const lamp = (tone) => el("i", { class: "course-lamp tone-" + tone });

/** „cxd4“ oder „d4 oder d3“. */
const moveNames = (sans) => sans.map(figurine).join(" oder ");

/** Kopf der Zugliste: zu welchem Kurs die Partie passt. */
export function courseHead(comparison) {
  const { kind, course } = comparison;

  if (kind === "none") {
    return el("div", { class: "course-head muted" }, "Zu dieser Eröffnung gibt es keinen Kurs.");
  }

  return el(
    "div",
    { class: "course-head" },
    kind === "unlearned"
      ? el("span", { class: "muted" }, `Kurs „${course.name}“ noch nicht gelernt`)
      : [lamp("good"), el("b", null, "Nach Kurs"), el("span", { class: "muted" }, course.name)],
    kind === "unlearned"
      ? el("a", { class: "link inline", href: "#/eroeffnungen/" + course.id }, "Zum Kurs")
      : null,
  );
}

/** Kasten an der Stelle, an der die Partie den Kurs verlässt. */
export function courseSplit(comparison) {
  const { kind, course, line, rating, expected, played, reply } = comparison;
  const fact = (label, value, tone) =>
    el("span", null, el("span", { class: "muted" }, label + " "), el("b", { class: tone }, value));

  const title = {
    me:
      rating === "good"
        ? "Anders als im Kurs, aber gut"
        : rating === "inaccuracy"
          ? "Hier bist du abgewichen, etwas ungenau"
          : "Hier bist du vom Kurs abgewichen",
    opponent: "Hier ist dein Gegner abgewichen",
    end: "Hier endet der Kurs, alles gespielt wie gelernt",
  }[kind];

  if (!title) {
    return null;
  }

  return el(
    "div",
    { class: "course-split tone-" + toneOf(comparison) },
    el("div", { class: "course-title" }, lamp(toneOf(comparison)), title),
    kind === "end"
      ? null
      : el(
          "div",
          { class: "course-facts" },
          fact("Kurs", moveNames(expected), "up"),
          fact(kind === "me" ? "Du" : "Gegner", figurine(played), "course-played"),
          kind === "opponent" && rating
            ? el("span", { class: "muted" }, `Deine Antwort ${figurine(reply)} ${REPLY_TEXT[rating]}.`)
            : null,
          kind === "me"
            ? el(
                "a",
                {
                  class: "link inline",
                  href: `#/eroeffnungen/${course.id}/${line.id}${comparison.isLineLearned ? "?modus=ueben" : ""}`,
                },
                comparison.isLineLearned ? "Variante üben" : "Variante lernen",
              )
            : null,
        ),
  );
}

/** Kurze Zeile für die Partienliste. */
export const courseSummary = (game) => courseLine(compareWithCourse(game));

/** Die Zeile zu einem Vergleich: ein Punkt je eigenem Kurszug, dann wer abgewichen ist. */
export function courseLine(comparison) {
  const { kind, ply, ownMoves, rating } = comparison;

  if (kind === "none") {
    return el("div", { class: "course-line muted" }, "Kein Kurs");
  }
  if (kind === "unlearned") {
    return null;
  }
  const moveNumber = Math.floor(ply / 2) + 1;

  const text = {
    me:
      rating === "good" ? `Ab Zug ${moveNumber} anders, aber gut` : `Du bist ab Zug ${moveNumber} abgewichen`,
    opponent: `Gegner weicht in Zug ${moveNumber} ab`,
    end: "Kurs bis zum Ende gespielt",
    over: "Bis zum Schluss nach Kurs",
  }[kind];

  return el(
    "div",
    { class: "course-line" },
    el(
      "span",
      { class: "course-dots", "aria-hidden": "true" },
      Array.from({ length: ownMoves }, () => lamp("good")),
      kind === "me" || kind === "opponent" ? lamp(toneOf(comparison)) : null,
    ),
    text,
  );
}
