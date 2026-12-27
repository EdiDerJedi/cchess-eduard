// winrate-switch.js
//
// Winrate als eine große Zahl mit Umschalter für den Zeitraum. Der Zeitraum wechselt alle paar Sekunden von selbst.
// Zu sehen nur in Looks, die .wr-switch einblenden (css/components.css), die anderen zeigen alle Zeiträume nebeneinander.

import { el } from "../core/dom.js";
import { t } from "../core/i18n.js";
import { fmtPercent } from "../core/util.js";

const SWITCH_MS = 5000;
const COUNT_MS = 600;

const wantsLessMotion = matchMedia("(prefers-reduced-motion: reduce)");

// Überlebt das Neuzeichnen: Während der Analyse zeichnet sich die Übersicht ständig neu
let selected = 0;
let isPinned = false; // nach einem Klick bleibt der Zeitraum stehen
let nextSwitch = 0;

/**
 * periods = Liste aus summaryByPeriod(), isNewPage = Seite frisch geöffnet statt nur neu gezeichnet.
 * Gibt das Element und stop() zum Aufräumen zurück.
 */
export function winrateSwitch(periods, isNewPage) {
  let timer = 0;
  let frame = 0;
  let shown = 0;

  if (isNewPage) {
    isPinned = false;
    selected = Math.max(
      0,
      periods.findIndex((period) => period.n),
    );
    nextSwitch = Date.now() + SWITCH_MS;
  }

  const pill = el("i", { class: "wr-pill" });
  const buttons = periods.map((period, index) =>
    el(
      "button",
      {
        onclick: () => {
          isPinned = true;
          clearTimeout(timer);
          show(index, true);
        },
      },
      period.label,
    ),
  );
  const number = el("div", { class: "wr-number" });
  const counts = el("dl");
  const element = el(
    "div",
    { class: "wr-switch" },
    el("div", { class: "wr-periods", role: "group", "aria-label": t("Winrate") }, pill, buttons),
    el("div", { class: "wr-now" }, number, counts),
  );

  /** Zählt zur neuen Zahl. Ohne Partien im Zeitraum steht dort ein Strich. */
  function countTo(target, animated) {
    cancelAnimationFrame(frame);
    const from = shown;
    const start = performance.now();

    const step = (now) => {
      const progress = animated ? Math.min(1, Math.max(0, now - start) / COUNT_MS) : 1;
      shown = from + (target - from) * (1 - (1 - progress) ** 3);
      number.textContent = fmtPercent(shown);
      if (progress < 1) {
        frame = requestAnimationFrame(step);
      }
    };
    step(start);
  }

  function show(index, animated) {
    const period = periods[index];
    selected = index;
    element.dataset.tone = !period.n ? "" : period.winrate >= 52 ? "hi" : period.winrate >= 45 ? "mid" : "lo";
    pill.style.translate = index * 100 + "%";
    buttons.forEach((button, i) => button.setAttribute("aria-pressed", String(i === index)));
    counts.replaceChildren(
      ...[
        [t("Siege"), period.win],
        [t("Remis"), period.draw],
        [t("Niederlagen"), period.loss],
      ].flatMap(([label, count]) => [el("dt", null, label), el("dd", null, count)]),
    );

    if (period.n) {
      countTo(period.winrate, animated && !wantsLessMotion.matches);
    } else {
      cancelAnimationFrame(frame);
      shown = 0;
      number.textContent = "–";
    }
  }

  function wait() {
    clearTimeout(timer);
    if (!isPinned && !wantsLessMotion.matches) {
      timer = setTimeout(goOn, Math.max(0, nextSwitch - Date.now()));
    }
  }

  /** Weiter zum nächsten Zeitraum mit Partien, außer jemand liest gerade oder die Zahl ist nicht zu sehen. */
  function goOn() {
    const isBusy = document.hidden || !element.offsetParent || element.matches(":hover, :has(:focus-visible)");

    if (!isBusy) {
      const order = periods.map((_, i) => (selected + 1 + i) % periods.length);
      const next = order.find((index) => periods[index].n) ?? selected;
      if (next !== selected) {
        show(next, true);
      }
    }
    nextSwitch = Date.now() + SWITCH_MS;
    wait();
  }

  element.addEventListener("pointerleave", () => {
    nextSwitch = Date.now() + SWITCH_MS;
    wait();
  });

  show(selected, false);
  wait();

  return {
    element,
    stop: () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
    },
  };
}
