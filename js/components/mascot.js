// mascot.js
//
// Der Springer, der durch die App führt. Farben und Strichstärke bestimmt der Look (css/looks).

import { el, svg } from "../core/dom.js";

const MOUTHS = {
  froh: "M89 71C94 77 101 76 104 70",
  denkt: "M91 73L102 72",
  oh: "M97 70a3.500 4 0 1 0 .1 0z",
};

/** Blickrichtung der Pupille je Stimmung. */
const PUPILS = { froh: [75, 45], denkt: [73, 40], oh: [76, 46] };

/** Der Springer allein. mood: "froh", "denkt" oder "oh". */
export function mascot(mood = "froh") {
  const [x, y] = PUPILS[mood];

  return svg(
    "svg",
    { viewBox: "0 0 120 120", class: "mascot " + mood, "aria-hidden": "true" },
    svg("path", {
      class: "m-body",
      d: "M20 114C15 70 28 34 57 25L61 7L75 22C86 26 93 35 98 46L109 59C115 68 109 80 98 79C89 79 84 74 76 73C75 86 92 92 95 114Z",
    }),
    svg("path", { class: "m-mane", d: "M53 29C34 40 26 62 28 90" }),
    svg("circle", { class: "m-eye", cx: 72, cy: 44, r: 9.5 }),
    svg("circle", { class: "m-line m-pupil", cx: x, cy: y, r: 4.6 }),
    svg("circle", { class: "m-line", cx: 103, cy: 60, r: 2.4 }),
    svg("path", { class: "m-mouth", d: MOUTHS[mood] }),
  );
}

/** Springer mit Sprechblase. content: Überschriften, Texte, Knöpfe. */
export const say = (mood, ...content) =>
  el("div", { class: "say" }, mascot(mood), el("div", { class: "bubble" }, content));

/** Kopf einer Übung: wer ist am Zug und was ist zu tun? color = "w" oder "b". */
export const turnHead = (color, title, text, mood = "froh") =>
  el(
    "div",
    { class: "turn" },
    mascot(mood),
    el(
      "div",
      null,
      el("h2", null, el("span", { class: "colorpip " + color }), title),
      el("div", { class: "muted" }, text),
    ),
  );
