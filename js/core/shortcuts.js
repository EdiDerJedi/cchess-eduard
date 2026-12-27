// shortcuts.js
//
// Tastatur. H gibt einen Hinweis, Leertaste oder Enter geht weiter: Beide drücken den passenden Knopf auf
// der Seite. Der Knopf bekommt dafür ...HINT_KEY oder ...NEXT_KEY. Pfeiltasten regelt jede Seite mit onKeys().

import { t } from "./i18n.js";

export const HINT_KEY = { "data-key": "hint", "aria-keyshortcuts": "H", title: t("Taste H") };
export const NEXT_KEY = { "data-key": "next", "aria-keyshortcuts": "Space", title: t("Leertaste") };

/** true, wenn die Taste dem Browser oder einem Eingabefeld gehört, z. B. Cmd + Pfeil links für „Zurück“. */
const isTaken = (event) =>
  event.defaultPrevented ||
  event.ctrlKey ||
  event.metaKey ||
  event.altKey ||
  event.isComposing ||
  !!event.target.closest?.("input:not([type=checkbox]), select, textarea, [contenteditable]");

/** Meldet Tastendrücke, solange nirgends getippt wird. Gibt eine Funktion zum Abmelden zurück. */
export function onKeys(handler) {
  const onKey = (event) => {
    if (!isTaken(event)) {
      handler(event);
    }
  };

  window.addEventListener("keydown", onKey);
  return () => window.removeEventListener("keydown", onKey);
}

/** Drückt den Knopf mit dieser Kennung. Gedrückt halten zählt nur einmal. */
function press(event, name) {
  const button = document.querySelector(`[data-key="${name}"]:not(:disabled)`);
  if (button) {
    event.preventDefault();
    if (!event.repeat) {
      button.click();
    }
  }
}

/** Hinweis und Weiter für alle Seiten. Einmal beim Start aufrufen. */
export function startShortcuts() {
  onKeys((event) => {
    if (event.key === "h" || event.key === "H") {
      press(event, "hint");
    } else if (event.key === " " || event.key === "Enter") {
      // Ist ein Knopf ausgewählt, gehört ihm die Taste. Links reagieren von Haus aus nur auf Enter
      const own = "button, summary, input, [role=button]" + (event.key === "Enter" ? ", a" : "");
      if (!event.target.closest?.(own)) {
        press(event, "next");
      }
    }
  });
}
