// turn-head.js
//
// Kopf einer Übung: Der König auf einem Brettfeld zeigt, wer am Zug ist, daneben steht, was zu tun ist.

import { el } from "../core/dom.js";

/** color = "w" oder "b". */
export const turnHead = (color, title, text) =>
  el(
    "div",
    { class: "turn" },
    el("span", { class: "practice-sq dark", "aria-hidden": "true" }, el("i", { class: `pc ${color}K` })),
    el(
      "div",
      null,
      el("h2", null, el("span", { class: "colorpip " + color }), title),
      el("div", { class: "muted" }, text),
    ),
  );
