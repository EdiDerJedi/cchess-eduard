// facts.js
//
// Kleine Zeile mit Zahlen, zum Beispiel unter einer Übung.

import { el } from "../core/dom.js";

/** Jeder Eintrag ist [Bezeichnung, Wert]. Angezeigt wird zuerst der Wert: „3 von 5 heute gelöst“. */
export const factLine = (...facts) =>
  el(
    "div",
    { class: "facts" },
    facts.map(([label, value]) => el("span", null, el("b", null, value), " " + label)),
  );
