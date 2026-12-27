// more.js
//
// Aufklappbarer Bereich für alles, was nicht jeder sofort lesen will.

import { el } from "../core/dom.js";

const openState = {};

/**
 * key merkt sich, ob der Bereich offen ist. So bleibt er offen, wenn sich die Seite neu zeichnet oder das
 * nächste Puzzle kommt.
 */
export const more = (key, label, ...content) =>
  el(
    "details",
    {
      class: "more",
      open: !!openState[key],
      ontoggle: (event) => {
        openState[key] = event.target.open;
      },
    },
    el("summary", null, label),
    el("div", { class: "more-body" }, content),
  );
