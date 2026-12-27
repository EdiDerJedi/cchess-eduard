// endgames.js
//
// Unterseite „Endspiele“: Lektionen am Beispiel lernen und gegen Stockfish üben.

import { Chess } from "../vendor/chess.js";
import { el } from "../core/dom.js";
import { t } from "../core/i18n.js";
import { NEXT_KEY, onKeys } from "../core/shortcuts.js";
import { fmtDate } from "../core/util.js";
import { sounds } from "../core/sounds.js";
import { figurine } from "../analysis/notation.js";
import { Board } from "../components/board.js";
import { LESSON_GROUPS, LESSONS } from "../data/endgame-lessons.js";
import { createEngineTrainer } from "../components/engine-trainer.js";
import {
  dueLessons,
  endgameExperience,
  lessonById,
  lessonProgress,
  lessonStatus,
  markLearned,
  recordLesson,
  REVIEW_DAYS,
} from "../training/endgame-progress.js";
import { HELP_LABELS, helpMarks } from "../training/endgame-marks.js";
import { buildRound, GOAL_TEXTS, lessonRules } from "../training/endgame-rules.js";
import { turnHead } from "../components/mascot.js";
import { factLine } from "../components/facts.js";

const view = { round: null, help: true };

const lessonUrl = (id, practice) => `#/training/endspiele/${id}${practice ? "?modus=ueben" : ""}`;

/** Nächste Lektion: erst fällige, dann unsichere, dann neue. */
function nextLesson(excludeId) {
  const others = LESSONS.filter((lesson) => lesson.id !== excludeId);
  return (
    dueLessons().find((item) => item.id !== excludeId) ||
    others.find((other) => lessonStatus(other.id).cls === "due") ||
    others.find((other) => lessonStatus(other.id).cls === "new") ||
    null
  );
}

/** Übersicht, Beispiel oder Übung, je nach Adresse. */
export function renderEndgames(page, rerender, id, query) {
  const lesson = lessonById(id);
  return lesson
    ? query.modus === "ueben"
      ? renderPractice(page, lesson, rerender)
      : renderDemo(page, lesson)
    : renderOverview(page);
}

/** Alle Lektionen mit Lernstand. */
function renderOverview(page) {
  const lessonCount = LESSONS.filter((lesson) => lessonStatus(lesson.id).cls === "ok").length;
  const dueCount = LESSONS.filter((lesson) => lessonStatus(lesson.id).cls === "due").length;
  const next = nextLesson();

  page.append(
    el(
      "div",
      { class: "head" },
      el(
        "div",
        null,
        el("h1", null, t("Endspiele")),
        el("div", { class: "muted" }, t("Erst am Beispiel lernen, dann gegen Stockfish üben, bis es sitzt.")),
      ),
      next
        ? el(
            "a",
            { class: "btn", href: lessonUrl(next.id, lessonProgress(next.id).learned) },
            t`Weiter mit: ${next.name}`,
          )
        : null,
    ),
  );

  page.append(
    factLine(
      [t`von ${LESSONS.length} Lektionen sitzen`, lessonCount],
      [t("zu üben"), dueCount],
      [t("neu"), LESSONS.length - lessonCount - dueCount],
    ),
  );

  const experience = Object.values(endgameExperience())
    .filter((item) => item.n >= 2 && lessonById(item.id))
    .sort((a, b) => b.loss - a.loss)
    .slice(0, 3);

  if (experience.length) {
    page.append(
      el(
        "div",
        { class: "card" },
        el("h3", null, t("Aus deinen Partien")),
        el(
          "p",
          { class: "muted small" },
          t(
            "Diese Endspiele hattest du schon auf dem Brett. Oben steht, wo du insgesamt am meisten Gewinnchance verloren hast.",
          ),
        ),
        el(
          "table",
          { class: "tbl" },
          el(
            "thead",
            null,
            el(
              "tr",
              null,
              el("th", null, t("Passende Lektion")),
              el("th", { class: "r" }, t("Partien")),
              el("th", { class: "r" }, t("Verlorene Gewinnchance")),
              el("th", null, t("Stand")),
              el("th"),
            ),
          ),
          el(
            "tbody",
            null,
            experience.map((item) => {
              const lesson = lessonById(item.id);
              const status = lessonStatus(item.id);

              return el(
                "tr",
                null,
                el("td", null, el("b", null, lesson.name)),
                el("td", { class: "r" }, item.n),
                el("td", { class: "r" }, t`im Schnitt ${Math.round(item.loss / item.n)} %`),
                el("td", null, el("span", { class: "lstat " + status.cls }, status.label)),
                el(
                  "td",
                  { class: "r" },
                  el(
                    "a",
                    { class: "btn ghost", href: lessonUrl(item.id, lessonProgress(item.id).learned) },
                    lessonProgress(item.id).learned ? t("Üben") : t("Lernen"),
                  ),
                ),
              );
            }),
          ),
        ),
      ),
    );
  }

  for (const lessonGroup of LESSON_GROUPS) {
    page.append(
      el(
        "div",
        { class: "eg-group" },
        el("h2", null, lessonGroup.name),
        el("p", { class: "muted" }, lessonGroup.text),
      ),
    );
    page.append(
      el(
        "div",
        { class: "course-grid" },
        LESSONS.filter((lesson) => lesson.group === lessonGroup.id).map((lesson) => {
          const status = lessonStatus(lesson.id);
          const progress = lessonProgress(lesson.id);
          const miniBoard = el("div", { class: "mini" });
          const demo = lesson.demos[0];
          new Board(miniBoard, { orientation: demo.me || lesson.me }).set(demo.fen, {});

          return el(
            "div",
            { class: "card course" },
            el("a", { href: lessonUrl(lesson.id, progress.learned), class: "mini-link" }, miniBoard),
            el(
              "div",
              { class: "course-body" },
              el(
                "div",
                { class: "course-side" },
                el("span", { class: "colorpip " + lesson.me }),
                lesson.goal === "remis" ? t("Remis halten") : t("Gewinnen"),
              ),
              el("h3", null, lesson.name),
              el("div", { class: "muted small" }, lesson.idea),
              el(
                "div",
                null,
                el(
                  "span",
                  { class: "lstat " + status.cls },
                  status.label,
                  status.cls === "ok"
                    ? el("span", { class: "muted small" }, t` bis ${fmtDate(progress.due).slice(0, 6)}`)
                    : null,
                ),
              ),
              el(
                "div",
                { class: "row" },
                el(
                  "a",
                  { class: "btn" + (progress.learned ? " ghost" : ""), href: lessonUrl(lesson.id) },
                  t("Lernen"),
                ),
                el(
                  "a",
                  { class: "btn" + (progress.learned ? "" : " ghost"), href: lessonUrl(lesson.id, true) },
                  t("Üben"),
                ),
              ),
            ),
          );
        }),
      ),
    );
  }
}

/** Karte mit den Merksätzen. */
const rulesCard = (lesson) =>
  el(
    "div",
    { class: "card rules" },
    el("h3", null, t("Merksätze")),
    el(
      "ol",
      null,
      lesson.rules.map((rule) => el("li", null, rule)),
    ),
  );

/** Kopf einer Lektion mit dem Umschalter „Lernen / Üben“. */
const lessonHead = (lesson, subtitle, practice) =>
  el(
    "div",
    { class: "head" },
    el("div", null, el("h1", null, lesson.name), el("div", { class: "muted" }, subtitle)),
    el(
      "div",
      { class: "row" },
      el(
        "div",
        { class: "chips" },
        el("a", { class: "chip" + (practice ? "" : " on"), href: lessonUrl(lesson.id) }, t("Lernen")),
        el("a", { class: "chip" + (practice ? " on" : ""), href: lessonUrl(lesson.id, true) }, t("Üben")),
      ),
      el("a", { class: "btn ghost", href: "#/training/endspiele" }, t("Alle Endspiele")),
    ),
  );

/** Schalter für die eingefärbten Hilfsfelder. */
const helpToggle = (lesson, redraw) => {
  if (lesson.hilfe) {
    return el(
      "label",
      { class: "check small" },
      el("input", {
        type: "checkbox",
        checked: view.help,
        onchange: (event) => {
          view.help = event.target.checked;
          redraw();
        },
      }),
      t` ${HELP_LABELS[lesson.hilfe]} einfärben`,
    );
  }
  return null;
};

/** Lernen: Beispiele nachspielen. Der Gegner zieht von selbst. */
function renderDemo(page, lesson) {
  let demoIndex = 0;
  let stepIndex = 0;
  let isClosed = false;
  let timer = 0;
  let message = null;
  let board = null;
  const boardBox = el("div", { class: "board-wrap" });
  const sideColumn = el("div", { class: "side-col" });

  page.append(
    lessonHead(lesson, t("Lernen am Beispiel"), false),
    el(
      "div",
      { class: "review" },
      el("div", { class: "board-col" }, el("div", { class: "board-row" }, boardBox)),
      sideColumn,
    ),
  );

  const demo = () => lesson.demos[demoIndex];
  const color = () => demo().me || lesson.me;
  let steps = [];

  /** Öffnet ein Beispiel und rechnet alle Stellungen vor. */
  function openDemo(index) {
    demoIndex = index;
    stepIndex = 0;
    message = null;
    const chess = new Chess(demo().fen);

    steps = demo().steps.map(([san, note]) => {
      const fen = chess.fen();
      const move = chess.move(san);

      return {
        before: fen,
        after: chess.fen(),
        san: move.san,
        uci: move.from + move.to + (move.promotion || ""),
        mine: move.color === color(),
        note,
      };
    });

    boardBox.replaceChildren();
    board = new Board(boardBox, { orientation: color(), onMove });
    draw(true);
    playOpponent();
  }

  /** Spielt den Zug des Gegners nach einer kurzen Pause. */
  const playOpponent = () => {
    clearTimeout(timer);
    if (steps[stepIndex] && !steps[stepIndex].mine) {
      timer = setTimeout(() => {
        if (!isClosed) {
          go(1);
        }
      }, 750);
    }
  };

  /** Geht vor oder zurück. Ist das letzte Beispiel zu Ende, gilt die Lektion als gelernt. */
  function go(delta) {
    stepIndex = Math.max(0, Math.min(steps.length, stepIndex + delta));
    message = null;

    if (
      stepIndex === steps.length &&
      demoIndex === lesson.demos.length - 1 &&
      !lessonProgress(lesson.id).learned
    ) {
      markLearned(lesson.id);
    }

    draw();
    playOpponent();
  }

  /** Zurück bis zum letzten eigenen Zug. */
  const goBack = () => {
    let target = stepIndex - 1;
    while (target > 0 && !steps[target].mine) {
      target--;
    }
    go(target - stepIndex);
  };

  /** Nur der Zug aus dem Beispiel zählt. */
  function onMove(move) {
    const step = steps[stepIndex];
    if (step?.mine) {
      if (move.from + move.to + (move.promotion || "") === step.uci) {
        return go(1);
      }
      sounds.bad();
      message = t("Spiel bitte den Zug, den der Pfeil zeigt.");
      draw(true);
    }
  }

  /** Zeichnet Brett und Text. */
  function draw(quiet) {
    const step = steps[stepIndex];
    const previous = steps[stepIndex - 1];
    const isFinished = !step;
    const fen = step ? step.before : steps.at(-1).after;

    board.set(fen, {
      lastMove: previous?.uci,
      movable: !!step?.mine,
      arrows: step?.mine ? [{ uci: step.uci }] : [],
      marks: view.help ? helpMarks(lesson, new Chess(fen), color()) : {},
      quiet,
    });

    const movesLine = el(
      "div",
      { class: "line" },
      stepIndex
        ? steps
            .slice(0, stepIndex)
            .map((step) => figurine(step.san))
            .join("  ")
        : el("span", { class: "muted" }, t("Ausgangsstellung")),
    );

    const dots = el(
      "div",
      { class: "dots" },
      steps
        .filter((step) => step.mine)
        .map((step) => el("i", { class: steps.indexOf(step) < stepIndex ? "on" : "" })),
    );

    const nextDemo = lesson.demos[demoIndex + 1];

    sideColumn.replaceChildren(
      el(
        "div",
        { class: "card" + (isFinished ? " result ok" : "") },
        lesson.demos.length > 1
          ? el(
              "div",
              { class: "muted small" },
              t`Beispiel ${demoIndex + 1} von ${lesson.demos.length}${demo().title ? ": " + demo().title : ""}`,
            )
          : null,
        isFinished ? el("h2", null, nextDemo ? t("Beispiel verstanden?") : t("Das ist die Methode")) : dots,
        isFinished ? el("p", null, demo().end || lesson.idea) : null,
        !isFinished && stepIndex === 0 ? el("p", { class: "muted" }, lesson.idea) : null,
        isFinished
          ? null
          : step.mine
            ? turnHead(
                color(),
                t`Spiele ${figurine(step.san)}`,
                t("Zieh die Figur entlang des Pfeils."),
                message ? "oh" : "froh",
              )
            : el("div", { class: "muted" }, t("Der Gegner zieht …")),
        !isFinished && step.mine && step.note ? el("div", { class: "note" }, step.note) : null,
        message ? el("div", { class: "msg bad" }, message) : null,
        movesLine,
        el(
          "div",
          { class: "row" },
          el("button", { class: "btn ghost", disabled: !stepIndex, onclick: goBack }, t("◀ Zurück")),
          isFinished
            ? null
            : el("button", { class: "btn ghost", disabled: !step.mine, onclick: () => go(1) }, t("Weiter ▸")),
          isFinished && nextDemo
            ? el(
                "button",
                { class: "btn", ...NEXT_KEY, onclick: () => openDemo(demoIndex + 1) },
                t("Nächstes Beispiel ▸"),
              )
            : null,
          isFinished && !nextDemo
            ? el("a", { class: "btn", ...NEXT_KEY, href: lessonUrl(lesson.id, true) }, t("Jetzt üben ▸"))
            : null,
          isFinished
            ? el("button", { class: "btn ghost", onclick: () => openDemo(demoIndex) }, t("Noch einmal"))
            : null,
        ),
        helpToggle(lesson, () => draw(true)),
      ),
      rulesCard(lesson),
    );
  }

  /** Pfeiltasten. */
  const offKeys = onKeys((event) => {
    if (event.key === "ArrowRight" && steps[stepIndex]?.mine) {
      go(1);
    } else if (event.key === "ArrowLeft" && stepIndex) {
      goBack();
    }
  });

  openDemo(0);
  window.__zug = () => steps[stepIndex]?.uci;

  return () => {
    isClosed = true;
    clearTimeout(timer);
    offKeys();
  };
}

/** Üben gegen Stockfish oder die Tabelle. Eine Runde hat eine oder mehrere Stellungen. */
function renderPractice(page, lesson, rerender) {
  let round = view.round;

  if (!round || round.id !== lesson.id || round.done) {
    round = view.round = { id: lesson.id, list: buildRound(lesson), i: 0, clean: true, done: false };
  }
  const position = round.list[round.i];
  const rules = lessonRules(lesson, position);
  const isSeries = round.list.length > 1;
  const redraw = () => trainer.draw(true);

  const trainer = createEngineTrainer({
    fen: position.fen,
    me: position.me,
    depth: 16,
    bar: false,
    restart: () => {
      round.clean = false;
      rerender();
    },
    ...rules,
    marks: (chess) => (view.help ? helpMarks(lesson, chess, position.me) : {}),
    head: (state) =>
      el(
        "div",
        null,
        isSeries
          ? el(
              "div",
              { class: "dots" },
              round.list.map((entry, index) => el("i", { class: index < round.i ? "on" : "" })),
            )
          : null,
        turnHead(
          position.me,
          state.busy ? t("Der Gegner überlegt …") : t("Du bist am Zug"),
          t("Ziel: ") + GOAL_TEXTS[position.goal][0],
          state.busy ? "denkt" : "froh",
        ),
      ),
    note: (state) => {
      if (state.moves && !state.msg) {
        return el(
          "div",
          { class: "note dim" },
          position.goal === "remis"
            ? t`Noch remis. Zug ${state.moves}.`
            : t`Noch gewonnen. Zug ${state.moves}.`,
        );
      }

      if (position.best && !state.moves) {
        return el("div", { class: "note dim" }, t`Bestes Spiel: Matt in ${position.best} Zügen.`);
      }
      return null;
    },
    side: () =>
      [el("div", { class: "card slim" }, helpToggle(lesson, redraw)), rulesCard(lesson)].reduce(
        (sum, item) => {
          if (item.firstChild) {
            sum.append(item);
          }
          return sum;
        },
        el("div", { class: "side-stack" }),
      ),
    after(outcome, state) {
      if (!outcome.win) {
        return null;
      }

      if (!round.done) {
        return el(
          "p",
          { class: "muted small" },
          t`Stellung ${round.i + 1} von ${round.list.length}${state.helped || state.failed ? t(", mit Hilfe") : ""}.`,
        );
      }

      const progress = lessonProgress(lesson.id);

      return el(
        "p",
        { class: "muted small" },
        round.clean
          ? t`${isSeries ? t("Runde ohne Fehler. ") : t("Ohne Hilfe. ")}Kommt ${progress.level <= 1 ? t("morgen") : t`in ${REVIEW_DAYS[progress.level - 1]} Tagen`} zur Wiederholung.`
          : t("Mit Hilfe geschafft. Spiel gleich noch eine Runde, bis es ohne klappt."),
      );
    },
    buttons(outcome) {
      const nextOne = round.done ? nextLesson(lesson.id) : null;
      return [
        outcome.win ? null : el("button", { class: "btn ghost", onclick: rerender }, t("⟲ Von vorn")),
        outcome.win && !round.done
          ? el(
              "button",
              {
                class: "btn",
                id: "eg-next",
                ...NEXT_KEY,
                onclick: () => {
                  round.i++;
                  rerender();
                },
              },
              t("Nächste Stellung ▸"),
            )
          : null,
        round.done
          ? el(
              "button",
              { class: "btn" + (round.clean ? " ghost" : ""), onclick: rerender },
              t("Noch eine Runde"),
            )
          : null,
        round.done && round.clean && nextOne
          ? el(
              "a",
              { class: "btn", ...NEXT_KEY, href: lessonUrl(nextOne.id, lessonProgress(nextOne.id).learned) },
              t`Weiter: ${nextOne.name} ▸`,
            )
          : null,
        el("a", { class: "btn ghost", href: lessonUrl(lesson.id) }, t("Beispiel ansehen")),
      ];
    },
    async onEnd(outcome, state) {
      if (state.helped || state.failed) {
        round.clean = false;
      }
      if (outcome.win && round.i === round.list.length - 1 && !round.done) {
        round.done = true;
        await recordLesson(lesson.id, round.clean);
      }
    },
  });

  page.append(
    lessonHead(
      lesson,
      isSeries ? t`Üben · Stellung ${round.i + 1} von ${round.list.length}` : t("Üben gegen Stockfish"),
      true,
    ),
    trainer.el,
  );

  return trainer.stop;
}
