// stage.js
//
// Bühne: Bei Looks mit stage: true (js/core/look.js) steht auf Übersichten ein großes Brett, daneben das Wichtigste.
// Die übrigen Karten der Seite klappen erst auf Klick dort auf, wo das Brett steht. Es sind dieselben Karten wie in den
// anderen Looks, sie werden nur umgehängt. Der Aufbau dazu steht in css/layout-stage.css.
//
// Eine Seite macht mit, indem ihr Modul stage(page, param) anbietet. Rückgabe null = Seite bleibt normal, sonst:
//   { puzzle, solution, text, href, label, cards }
//   puzzle = Stellung mit eigenem Fehler, solution = besten Zug zeigen, cards = Karten zum Aufklappen (brauchen ein <h3>)

import { el } from "../core/dom.js";
import { t } from "../core/i18n.js";
import { currentLook, LOOKS } from "../core/look.js";
import { Board } from "./board.js";

/** Darunter ist neben dem Brett kein Platz. Dieselbe Breite steht in css/layout-stage.css. */
const wideEnough = window.matchMedia("(min-width: 1100px)");

/** Aufgeklappte Karte und wie weit in ihr gescrollt ist. Bleibt, wenn sich die Seite von selbst neu zeichnet. */
const open = { title: null, scrollTop: 0 };

/** Ruft callback auf, wenn das Fenster breit genug für die Bühne wird oder es nicht mehr ist. */
export const onStageChange = (callback) => wideEnough.addEventListener("change", callback);

/** Baut die Seite um, falls der Look das will. isRefresh = dieselbe Seite wurde nur neu gezeichnet. */
export function setUpStage(page, view, param, isRefresh) {
  const hasStage = LOOKS.find((look) => look.id === currentLook())?.stage && wideEnough.matches;
  const content = hasStage && view.stage?.(page, param);

  if (!content) {
    return;
  }
  if (!isRefresh) {
    open.title = null;
  }

  const boardWrap = el("div", { class: "board-wrap" });
  const boardRow = el("a", { class: "board-row", href: content.href, "aria-label": content.label }, boardWrap);
  const stage = el("div", { class: "stage" }, boardRow);
  const list = el("div", { class: "stage-list" });

  const panels = content.cards.map((card) => {
    const title = card.querySelector("h3").textContent;
    const button = el(
      "button",
      { type: "button", class: "stage-button", onclick: () => show(open.title === title ? null : title) },
      title,
    );
    const panel = el(
      "div",
      { class: "stage-panel" },
      el("button", { type: "button", class: "btn ghost", onclick: () => show(null) }, t("Zurück zum Brett")),
      card,
    );

    panel.addEventListener("scroll", () => (open.scrollTop = panel.scrollTop));
    stage.append(panel);
    list.append(button);
    return { title, button, panel };
  });

  /** Zeigt eine Karte oder mit null das Brett. */
  function show(title, scrollTop = 0) {
    open.title = title;
    boardRow.hidden = panels.some((item) => item.title === title);

    for (const item of panels) {
      const isOpen = item.title === title;
      item.panel.hidden = !isOpen;
      item.button.setAttribute("aria-expanded", String(isOpen));
      if (isOpen) {
        item.panel.scrollTop = scrollTop;
      }
    }
  }

  page.classList.add("with-stage");
  page.append(
    list,
    el(
      "div",
      { class: "stage-note" },
      el("div", { class: "muted" }, t("Auf dem Brett")),
      el("p", null, content.text),
      el("a", { class: "btn", href: content.href }, content.label),
    ),
    stage,
  );
  page.querySelector(".cols:empty")?.remove();

  const { puzzle } = content;
  const arrows = [{ uci: puzzle.played, color: "var(--bad)" }];
  if (content.solution) {
    arrows.push({ uci: puzzle.best, color: "var(--good)" });
  }
  new Board(boardWrap, { orientation: puzzle.color }).set(puzzle.fen, { lastMove: puzzle.prev, arrows });

  const { title, scrollTop } = open;
  show(title, scrollTop);
}
