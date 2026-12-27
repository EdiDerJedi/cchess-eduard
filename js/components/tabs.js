// tabs.js
//
// Leiste mit Reitern, zum Beispiel für die Unterseiten eines Bereichs.

import { el } from "../core/dom.js";

/** tabs = Liste aus [Adresse, Beschriftung], current = Adresse des aktiven Reiters. */
export function tabBar(tabs, current) {
  const bar = el(
    "div",
    { class: "chips subnav" },
    tabs.map(([href, ...label]) => el("a", { class: "chip" + (href === current ? " on" : ""), href }, label)),
  );

  // Am Handy passt die Leiste nicht ganz hin, der aktive Reiter soll trotzdem zu sehen sein
  requestAnimationFrame(() => {
    const active = bar.querySelector(".on");
    if (active) {
      bar.scrollLeft = active.offsetLeft - (bar.clientWidth - active.offsetWidth) / 2;
    }
  });

  return bar;
}
