// look-picker.js
//
// Auswahl des Looks, mit einem kleinen Brett als Vorschau. Steht im Willkommen und in den Einstellungen.

import { el } from "../core/dom.js";
import { currentLook, LOOKS, setLook } from "../core/look.js";

/** Figuren auf der Vorschau, vier Spalten und zwei Reihen. */
const PREVIEW = ["bK", "", "bN", "", "", "wQ", "", "wR"];

/** Ein Ausschnitt aus dem Brett in den Farben des Looks, unabhängig vom gerade aktiven. */
const preview = (look) =>
  el(
    "span",
    { class: "look-board", style: { background: look.colors.page, borderColor: look.colors.ink } },
    PREVIEW.map((piece, index) =>
      el(
        "span",
        { style: { background: (index + (index >> 2)) % 2 ? look.colors.dark : look.colors.light } },
        piece ? el("img", { src: `assets/pieces/${look.id}/${piece}.svg`, alt: "" }) : null,
      ),
    ),
  );

/** Baut die Auswahl. */
export function lookPicker() {
  const box = el("div", { class: "looks", role: "radiogroup", "aria-label": "Look" });

  const draw = () =>
    box.replaceChildren(
      ...LOOKS.map((look) =>
        el(
          "button",
          {
            type: "button",
            class: "look" + (look.id === currentLook() ? " on" : ""),
            role: "radio",
            "aria-checked": String(look.id === currentLook()),
            onclick: (event) => {
              setLook(look.id);
              draw();
              // Der alte Knopf ist weg, der Tastaturfokus soll auf dem neuen bleiben
              if (event.detail === 0) {
                box.querySelector(".on").focus();
              }
            },
          },
          preview(look),
          el("b", null, look.name),
          el("span", { class: "muted small" }, look.text),
        ),
      ),
    );

  draw();
  return box;
}
