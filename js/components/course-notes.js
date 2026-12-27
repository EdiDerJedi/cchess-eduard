// course-notes.js
//
// Zeigt den Vergleich mit dem Eröffnungskurs in der Zugliste einer Partie und in der Partienliste.

import { el } from "../core/dom.js";
import { t } from "../core/i18n.js";
import { figurine } from "../analysis/notation.js";
import { compareWithCourse } from "../training/course-compare.js";

const RATING_CLASS = { good: "info", inaccuracy: "warn", mistake: "bad" };

const REPLY_TEXT = { good: t("war gut"), inaccuracy: t("war etwas ungenau"), mistake: t("war ein Fehler") };

/** Farbe der Abweichung. Weicht der Gegner ab oder fehlt die Analyse, bleibt sie neutral. */
const toneOf = ({ kind, rating }) =>
  kind === "end" || kind === "over" ? "good" : (kind === "me" && RATING_CLASS[rating]) || "neutral";

const lamp = (tone) => el("i", { class: "course-lamp tone-" + tone });

/** „cxd4“ oder „d4 oder d3“. */
const moveNames = (sans) => sans.map(figurine).join(t(" oder "));

/** Kopf der Zugliste: zu welchem Kurs die Partie passt. */
export function courseHead(comparison) {
  const { kind, course } = comparison;

  if (kind === "none") {
    return el("div", { class: "course-head muted" }, t("Zu dieser Eröffnung gibt es keinen Kurs."));
  }

  return el(
    "div",
    { class: "course-head" },
    kind === "unlearned"
      ? el("span", { class: "muted" }, t`Kurs „${course.name}“ noch nicht gelernt`)
      : [lamp("good"), el("b", null, t("Nach Kurs")), el("span", { class: "muted" }, course.name)],
    kind === "unlearned"
      ? el("a", { class: "link inline", href: "#/eroeffnungen/" + course.id }, t("Zum Kurs"))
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
        ? t("Anders als im Kurs, aber gut")
        : rating === "inaccuracy"
          ? t("Hier bist du abgewichen, etwas ungenau")
          : t("Hier bist du vom Kurs abgewichen"),
    opponent: t("Hier ist dein Gegner abgewichen"),
    end: t("Hier endet der Kurs, alles gespielt wie gelernt"),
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
          fact(t("Kurs"), moveNames(expected), "up"),
          fact(kind === "me" ? t("Du") : t("Gegner"), figurine(played), "course-played"),
          kind === "opponent" && rating
            ? el("span", { class: "muted" }, t`Deine Antwort ${figurine(reply)} ${REPLY_TEXT[rating]}.`)
            : null,
          kind === "me"
            ? el(
                "a",
                {
                  class: "link inline",
                  href: `#/eroeffnungen/${course.id}/${line.id}${comparison.isLineLearned ? "?modus=ueben" : ""}`,
                },
                comparison.isLineLearned ? t("Variante üben") : t("Variante lernen"),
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
    return el("div", { class: "course-line muted" }, t("Kein Kurs"));
  }
  if (kind === "unlearned") {
    return null;
  }
  const moveNumber = Math.floor(ply / 2) + 1;

  const text = {
    me:
      rating === "good"
        ? t`Ab Zug ${moveNumber} anders, aber gut`
        : t`Du bist ab Zug ${moveNumber} abgewichen`,
    opponent: t`Gegner weicht in Zug ${moveNumber} ab`,
    end: t("Kurs bis zum Ende gespielt"),
    over: t("Bis zum Schluss nach Kurs"),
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
