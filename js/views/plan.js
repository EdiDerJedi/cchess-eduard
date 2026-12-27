// plan.js
//
// Startseite „Heute“: der Trainingsplan als Weg aus Schachfeldern. Dazu die Leiste über den Übungen, die den
// Fortschritt der laufenden Aufgabe zeigt.

import { el } from "../core/dom.js";
import { fmtNumber } from "../core/util.js";
import { navIcon } from "../core/icons.js";
import { MISTAKE_CATEGORIES } from "../analysis/mistakes.js";
import { store } from "../store/state.js";
import { progress } from "../store/analysis-queue.js";
import { say } from "../components/mascot.js";
import { more } from "../components/more.js";
import {
  activeTask,
  costlyMistakes,
  currentPlan,
  isTaskDone,
  nextRound,
  setActiveTask,
  taskDone,
} from "../training/daily-plan.js";

const TASK_ICONS = {
  wdh: "repeat",
  fehler: "target",
  lichess: "puzzle",
  endspiel: "games",
  sieg: "trophy",
  opfix: "book",
  kurs: "book",
};

/** Öffnet eine Aufgabe und merkt sie sich für die Leiste oben. */
const openTask = (task) => {
  setActiveTask(task);
  location.hash = task.href;
};

/** Fortschrittsbalken einer Aufgabe. */
const taskProgressBar = (task) =>
  el(
    "div",
    { class: "progress plan-prog" },
    el("i", { style: { width: (100 * taskDone(task)) / task.goal + "%" } }),
  );

/** Zeichnet die Startseite. */
export function render(page, rerender) {
  // Der erste Abgleich mit chess.com läuft noch oder hat nicht geklappt
  if (!store.games.length && store.settings.username && store.sync.state !== "idle") {
    const isError = store.sync.state === "error";
    page.append(
      say(
        isError ? "oh" : "denkt",
        el("h1", null, isError ? "Das hat nicht geklappt" : "Ich hole deine Partien …"),
        el("p", null, store.sync.msg || "Das dauert beim ersten Mal einen Moment."),
        el(
          "div",
          { class: "row" },
          isError ? el("a", { class: "btn", href: "#/einstellungen" }, "Namen prüfen") : null,
          el("a", { class: "btn ghost", href: "#/training/puzzles" }, "Solange ein Puzzle lösen"),
        ),
      ),
    );
    return;
  }

  const plan = currentPlan();
  const openTasks = plan.tasks.filter((task) => !isTaskDone(task));
  const next = openTasks[0];

  const minutesTotal = openTasks.reduce(
    (sum, task) => sum + Math.ceil((task.min * (task.goal - taskDone(task))) / task.goal),
    0,
  );

  const hasStarted = openTasks.length < plan.tasks.length || (next && taskDone(next) > 0);

  page.append(
    next
      ? say(
          "froh",
          el("h1", null, hasStarted ? "Weiter geht’s!" : "Bereit für heute?"),
          el(
            "p",
            null,
            `${next.title}. Danach ${openTasks.length > 1 ? `noch ${openTasks.length === 2 ? "eine Aufgabe" : `${openTasks.length - 1} Aufgaben`}, zusammen` : "bist du fertig, das sind"} etwa ${minutesTotal} Minuten.`,
          ),
          el(
            "button",
            { class: "btn big-btn", id: "plan-go", onclick: () => openTask(next) },
            hasStarted ? "Weiter" : "Los geht’s",
          ),
          store.settings.username
            ? null
            : el(
                "p",
                { class: "muted small" },
                "Mit deinem chess.com-Namen übst du an deinen eigenen Fehlern. ",
                el("a", { class: "link inline", href: "#/einstellungen" }, "Namen eintragen"),
              ),
        )
      : say(
          "froh",
          el("h1", null, "Alles geschafft!"),
          el("p", null, "Morgen wartet ein neuer Plan auf dich."),
          el(
            "button",
            {
              class: "btn",
              onclick: () => {
                nextRound();
                rerender();
              },
            },
            "Noch mehr Aufgaben",
          ),
        ),
  );

  // Der Weg: ein Feld je Aufgabe. Auf dem nächsten Feld steht der Springer
  page.append(
    el(
      "ol",
      { class: "path" },
      plan.tasks.map((task, index) => {
        const isDone = isTaskDone(task);
        const isNext = task === next;

        return el(
          "li",
          null,
          el(
            "button",
            {
              class: "step" + (isDone ? " ok" : isNext ? " next" : ""),
              onclick: () => openTask(task),
            },
            el(
              "span",
              { class: "step-sq " + (index % 2 ? "light" : "dark") },
              isDone
                ? el("span", { class: "step-check" }, "✓")
                : isNext
                  ? el("i", { class: "pc wN" })
                  : navIcon(TASK_ICONS[task.kind]),
            ),
            el(
              "span",
              { class: "step-text" },
              el("b", null, task.title),
              el(
                "span",
                { class: "muted small" },
                isDone ? "erledigt" : `${taskDone(task)} von ${task.goal} · ${task.min} Min.`,
              ),
            ),
          ),
        );
      }),
    ),
  );

  page.append(more("plan", "Warum genau diese Aufgaben?", reasons(plan)));

  if (next) {
    page.append(
      el(
        "button",
        {
          class: "link",
          onclick: () => {
            nextRound();
            rerender();
          },
        },
        "Andere Aufgaben vorschlagen",
      ),
    );
  }
}

/** Begründung des Plans: Schwerpunkt, Grund je Aufgabe und die teuersten Fehler. */
function reasons(plan) {
  const focus = plan.focus;
  const { games, list } = costlyMistakes();
  const topMistakes = list.filter((entry) => entry.n > 0).slice(0, 6);
  const highestLoss = Math.max(1, ...topMistakes.map((mistake) => mistake.loss));
  const { done, total } = progress();

  return [
    focus
      ? el(
          "p",
          null,
          "Schwerpunkt heute: ",
          el("b", null, MISTAKE_CATEGORIES[focus.cat].label),
          `, ${focus.n}-mal in deinen letzten ${focus.games} Partien. Das kostet dich im Schnitt ${fmtNumber(focus.loss, 1)} % Gewinnchance pro Partie${focus.peer == null ? "." : focus.n >= focus.peer * 1.2 + 2 ? `, und es passiert dir öfter als deinen Gegnern (${focus.peer}-mal).` : `. Deinen Gegnern ist es in denselben Partien ${focus.peer}-mal passiert.`}`,
        )
      : el(
          "p",
          null,
          done && done >= total
            ? "Für einen eigenen Schwerpunkt fehlen noch Fehler aus analysierten Partien."
            : "Sobald Stockfish deine Partien geprüft hat, richtet sich der Plan nach deinen Fehlern.",
        ),
    el(
      "ul",
      { class: "plan-why" },
      plan.tasks.map((task) => el("li", null, el("b", null, task.title), ": ", task.why)),
    ),
    topMistakes.length
      ? [
          el("h3", null, "Was dich am meisten kostet"),
          el(
            "p",
            { class: "muted small" },
            `Verlorene Gewinnchance pro Partie, aus deinen letzten ${games} Partien.`,
          ),
          el(
            "div",
            { class: "pairs" },
            topMistakes.map((mistake) =>
              el(
                "div",
                { class: "pair" },
                el(
                  "div",
                  { class: "dot-name" },
                  el(
                    "a",
                    { href: "#/training/fehler?cat=" + mistake.cat },
                    MISTAKE_CATEGORIES[mistake.cat].label,
                  ),
                  el(
                    "span",
                    { class: "r" },
                    el("b", null, fmtNumber(mistake.loss, 1) + " %"),
                    el(
                      "span",
                      { class: "muted small" },
                      ` ${mistake.n}-mal${mistake.peer != null ? ` · Gegner ${mistake.peer}-mal` : ""}`,
                    ),
                  ),
                ),
                el(
                  "div",
                  { class: "pair-plot" },
                  el("i", { class: "one", style: { width: (100 * mistake.loss) / highestLoss + "%" } }),
                ),
              ),
            ),
          ),
          el("a", { class: "link", href: "#/vergleich" }, "Mit deinen Gegnern vergleichen"),
        ]
      : null,
  ];
}

let strip = null;

/** Leiste über einer Übung, die zur laufenden Aufgabe gehört. */
export function addPlanStrip(page) {
  strip = null;
  if (activeTask(location.hash)) {
    strip = el("div", { class: "plan-strip" });
    page.prepend(strip);
    page.classList.add("has-strip");
    updatePlanStrip();
  }
}

/** Aktualisiert die Leiste, wenn etwas erledigt wurde. */
export function updatePlanStrip() {
  const active = strip?.isConnected && activeTask(location.hash);
  if (!active) {
    return;
  }
  const { t: task, i: index, n: count, next } = active;
  const isDone = isTaskDone(task);
  strip.classList.toggle("ok", isDone);

  strip.replaceChildren(
    ...[
      el("a", { class: "btn ghost", href: "#/heute" }, "◂ Plan"),
      el(
        "div",
        { class: "plan-body" },
        el("b", null, isDone ? "Aufgabe erledigt" : task.title),
        el(
          "span",
          { class: "muted small" },
          isDone
            ? next
              ? `Als Nächstes: ${next.title}`
              : "Das war die letzte Aufgabe für heute."
            : `Aufgabe ${index + 1} von ${count}`,
        ),
      ),
      isDone
        ? null
        : el(
            "div",
            { class: "plan-state" },
            el("b", { class: "small" }, `${taskDone(task)} von ${task.goal}`),
            taskProgressBar(task),
          ),
      isDone && next
        ? el("button", { class: "btn", id: "plan-next", onclick: () => openTask(next) }, "Nächste Aufgabe ▸")
        : null,
    ].filter(Boolean),
  );
}
