// transitions.js
//
// Ruhige Übergänge beim Seitenwechsel: Die alte Seite blendet aus, die Markierung im Menü gleitet.
// Zwischen den Bereichen schieben sich die Seiten in Richtung des neuen Menüpunkts.
// Dauer und Kurve stehen in css/layout.css und css/dock.css.

import { el } from "../core/dom.js";

/** Etwas länger als das Ausblenden in css/layout.css und css/dock.css (.leaving). */
const FADE_OUT_MS = 230;

const wantsLessMotion = matchMedia("(prefers-reduced-motion: reduce)");

/**
 * Leert den Container. Sein bisheriger Inhalt bleibt als unbedienbares Bild an derselben Stelle liegen,
 * bis er ausgeblendet ist. Die neue Seite kann sofort dazu und ist sofort bedienbar.
 * direction = 1 oder -1: Er schiebt sich dabei nach links oder rechts weg. 0 = nur ausblenden.
 */
export function fadeOutPage(container, direction) {
  const page = container.querySelector(":scope > .page");
  const { scrollTop, clientWidth } = container;
  const { left, top, height } = container.getBoundingClientRect();
  container.replaceChildren();

  if (!page || wantsLessMotion.matches || document.hidden) {
    return;
  }

  page.classList.remove("enter", "slide");

  // Statt zu scrollen nach oben gerückt: So bleibt ein feststehendes Brett auch beim Verschieben an seinem Platz
  page.style.position = "relative";
  page.style.top = -scrollTop + "px";

  // Tasten sollen nur noch die neue Seite treffen
  for (const button of page.querySelectorAll("[data-key]")) {
    button.removeAttribute("data-key");
  }

  const leaving = el(
    "div",
    {
      class: direction ? "leaving slide" : "leaving",
      inert: true,
      "aria-hidden": "true",
      style: {
        left: left + "px",
        top: top + "px",
        width: clientWidth + "px",
        height: height + "px",
        "--direction": direction,
      },
    },
    page,
  );
  container.append(leaving);
  setTimeout(() => leaving.remove(), FADE_OUT_MS);
}

/** Lässt die neue Seite aus der Richtung des neuen Menüpunkts hereingleiten. Ohne Richtung blendet sie nur ein. */
export function slideIn(page, direction) {
  if (!direction || wantsLessMotion.matches) {
    return;
  }

  page.classList.add("slide");
  page.style.setProperty("--direction", direction);
  page.addEventListener("animationend", (event) => {
    if (event.target === page) {
      page.classList.remove("enter", "slide");
    }
  });
}

/**
 * Setzt die Links in die Leiste und dahinter zwei Pillen: eine für den aktiven Link (Klasse "on"),
 * eine schwächere, die der Maus folgt. Gibt die Funktion zurück, die die erste zum jetzt aktiven Link schickt.
 */
export function slidingMark(bar, links) {
  const active = createPill("nav-mark");
  const hovered = createPill("nav-mark hover");

  bar.replaceChildren(active.element, hovered.element, ...links);

  for (const link of links) {
    link.addEventListener("pointerenter", (event) => event.pointerType === "mouse" && hovered.moveTo(link));
  }
  bar.addEventListener("pointerleave", () => hovered.moveTo(null));

  // Andere Fensterbreite, Schrift oder Zahl am Menüpunkt: ohne Bewegung an die richtige Stelle
  const observer = new ResizeObserver(() => {
    active.place(false);
    hovered.place(false);
  });
  observer.observe(bar);
  links.forEach((link) => observer.observe(link));

  return () => active.moveTo(links.find((link) => link.classList.contains("on")) || null);
}

/** Eine Pille, die sich hinter einen Link legt. Ohne Ziel ist sie unsichtbar. */
function createPill(className) {
  const element = el("span", { class: className, style: { opacity: 0 } });
  let target = null;

  const place = (slides) => {
    element.classList.toggle("slides", slides);
    element.style.opacity = target ? 1 : 0;
    if (target) {
      element.style.width = target.offsetWidth + "px";
      element.style.translate = target.offsetLeft + "px";
    }
  };

  const moveTo = (next) => {
    if (next !== target) {
      // Beim ersten Auftauchen blendet sie nur ein, statt quer durch die Leiste zu fahren
      const slides = !!target && !!next;
      target = next;
      place(slides);
    }
  };

  return { element, place, moveTo };
}
