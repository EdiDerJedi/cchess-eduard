// openings.js
//
// Seite „Eröffnungen“: Kurse, Varianten lernen und üben.

import { el } from "../core/dom.js";
import { DAY, fmtDate, fmtPercent, nowSeconds } from "../core/util.js";
import { sounds } from "../core/sounds.js";
import { figurine } from "../analysis/notation.js";
import { store } from "../store/state.js";
import { saveOpening, saveTrainerErrors } from "../store/progress.js";
import { summary } from "../stats/summary.js";
import { Board } from "../components/board.js";
import { courses } from "../training/opening-courses.js";
import { openingMistakeSummary, renderList, renderTrainer } from "./opening-mistakes.js";
import { logTraining } from "../training/daily-plan.js";
import { turnHead } from "../components/mascot.js";

const REVIEW_DAYS = [1, 3, 7, 16, 35];

const lineProgress = (key) => store.openings[key] || { level: 0, due: 0, runs: 0, learned: false };

/** Stand einer Variante für die Anzeige: { cls, label }. */
function lineStatus(key) {
  const progress = lineProgress(key);
  if (!progress.learned && !progress.runs) {
    return { cls: "new", label: "Neu" };
  }
  if (progress.level === 0) {
    return { cls: "due", label: "Noch üben" };
  }
  if (progress.due <= nowSeconds()) {
    return { cls: "due", label: "Wiederholen" };
  }

  return { cls: "ok", label: "★".repeat(Math.min(progress.level, 5)) + " sitzt" };
}

const gamesOfCourse = (course) =>
  store.games.filter((game) => game.color === course.side && course.families.includes(game.family));

/** Kursliste, Kurs, Variante oder Eröffnungsfehler, je nach Adresse. */
export function render(page, rerender, param, query) {
  const [courseId, lineId] = (param || "").split("/");
  if (courseId === "fehler") {
    return lineId ? renderTrainer(page, rerender, lineId) : renderList(page, rerender);
  }
  const course = courses().find((item) => item.id === courseId);
  if (!course) {
    return renderCourses(page);
  }
  const selectedLine = course.lines.find((line) => line.id === lineId);

  return selectedLine
    ? renderLine(page, course, selectedLine, query.modus === "ueben" ? "practice" : "learn", rerender)
    : renderCourse(page, course);
}

/** Welche Variante ist als Nächstes dran? Wird auch vom Trainingsplan benutzt. */
export function nextLine() {
  const ranked = courses()
    .map((course) => ({ c: course, n: gamesOfCourse(course).length }))
    .sort((a, b) => b.n - a.n);

  const candidates = ranked.flatMap(({ c: course, n: count }) =>
    course.lines.map((line) => ({
      c: course,
      l: line,
      n: count,
      st: lineStatus(line.key),
      p: lineProgress(line.key),
    })),
  );

  // Erst fällige, dann unsichere, dann neue aus Eröffnungen, die man schon spielt oder lernt
  const next =
    candidates.find((candidate) => candidate.p.level > 0 && candidate.st.cls === "due") ||
    candidates.find((candidate) => candidate.st.cls === "due") ||
    candidates.find(
      (candidate) =>
        candidate.st.cls === "new" &&
        (candidate.n >= 3 || candidate.c.lines.some((line) => lineProgress(line.key).runs)),
    ) ||
    candidates.find((candidate) => candidate.st.cls === "new");

  if (next) {
    return {
      course: next.c.name,
      name: next.l.name,
      learned: next.p.learned,
      href: `#/eroeffnungen/${next.c.id}/${next.l.id}${next.p.learned ? "?modus=ueben" : ""}`,
      why:
        next.st.cls === "due"
          ? next.p.level > 0
            ? "Diese Variante ist zur Wiederholung fällig."
            : "Diese Variante sitzt noch nicht."
          : next.n >= 3
            ? `Diese Eröffnung kam in ${next.n} deiner Partien vor.`
            : "Eine neue Variante für dein Repertoire.",
    };
  }

  return null;
}

/** Alle Kurse, häufig gespielte Eröffnungen zuerst. */
function renderCourses(page) {
  page.append(
    el(
      "div",
      { class: "head" },
      el(
        "div",
        null,
        el("h1", null, "Eröffnungen"),
        el(
          "div",
          { class: "muted" },
          "Lerne deine Eröffnungen Variante für Variante: erst mit Pfeilen, dann aus dem Kopf.",
        ),
      ),
    ),
  );

  const openingFixes = openingMistakeSummary();

  page.append(
    el(
      "a",
      { class: "card opfix-teaser", href: "#/eroeffnungen/fehler" },
      el(
        "div",
        null,
        el("h3", null, "Meine Eröffnungsfehler"),
        el(
          "div",
          { class: "muted" },
          openingFixes.repeated.length
            ? `${openingFixes.repeated.length === 1 ? "Eine Stellung, in der" : `${openingFixes.repeated.length} Stellungen, in denen`} du in den ersten 12 Zügen immer wieder denselben Fehler machst.`
            : "Hier erscheinen die Fehler, die du in den ersten 12 Zügen deiner Partien immer wieder machst.",
        ),
      ),
      openingFixes.due ? el("span", { class: "duechip" }, `${openingFixes.due} zu trainieren`) : null,
      el("span", { class: "btn" }, "Ansehen ▸"),
    ),
  );

  page.append(el("h2", null, "Kurse"));
  const ranked = courses()
    .map((course) => ({ c: course, rec: summary(gamesOfCourse(course)) }))
    .sort((a, b) => b.rec.n - a.rec.n);

  page.append(
    el(
      "div",
      { class: "course-grid" },
      ranked.map(({ c: course, rec }) => {
        const learnedCount = course.lines.filter((line) => lineProgress(line.key).level >= 1).length;
        const dueCount = course.lines.filter((line) => lineStatus(line.key).cls === "due").length;
        const miniBoard = el("div", { class: "mini" });
        const steps = course.lines[0].steps;

        new Board(miniBoard, { orientation: course.side }).set(
          steps[Math.min(7, steps.length - 1)].after,
          {},
        );

        return el(
          "a",
          { class: "card course", href: "#/eroeffnungen/" + course.id },
          miniBoard,
          el(
            "div",
            { class: "course-body" },
            el(
              "div",
              { class: "course-side" },
              el("span", { class: "colorpip " + course.side }),
              course.side === "w" ? "Mit Weiß" : "Mit Schwarz",
            ),
            el("h3", null, course.name),
            el(
              "div",
              { class: "muted small" },
              rec.n >= 3
                ? `${rec.n} Partien gespielt · Winrate ${fmtPercent(rec.winrate)}`
                : "Noch nicht gespielt",
            ),
            el(
              "div",
              { class: "progress" },
              el("i", { style: { width: (100 * learnedCount) / course.lines.length + "%" } }),
            ),
            el(
              "div",
              { class: "small" },
              `${learnedCount} von ${course.lines.length} Varianten sitzen`,
              dueCount ? el("span", { class: "duechip" }, `${dueCount} fällig`) : null,
            ),
          ),
        );
      }),
    ),
  );
}

/** Ein Kurs mit seinen Varianten. */
function renderCourse(page, course) {
  const totals = summary(gamesOfCourse(course));
  const nextOpen = course.lines.find((line) => lineStatus(line.key).cls !== "ok");

  page.append(
    el(
      "div",
      { class: "head" },
      el(
        "div",
        null,
        el("h1", null, course.name),
        el(
          "div",
          { class: "muted" },
          el("span", { class: "colorpip " + course.side }),
          course.side === "w" ? "Mit Weiß" : "Mit Schwarz",
          totals.n >= 3 ? ` · ${totals.n} Partien, Winrate ${fmtPercent(totals.winrate)}` : "",
        ),
      ),
      el("a", { class: "btn ghost", href: "#/eroeffnungen" }, "Alle Eröffnungen"),
    ),
  );

  page.append(
    el(
      "div",
      { class: "card" },
      el("p", null, course.intro),
      nextOpen
        ? el(
            "a",
            {
              class: "btn",
              href: `#/eroeffnungen/${course.id}/${nextOpen.id}${lineProgress(nextOpen.key).learned ? "?modus=ueben" : ""}`,
            },
            lineProgress(nextOpen.key).learned ? "Weiter üben ▸" : "Weiter lernen ▸",
          )
        : el("span", { class: "up" }, "Alle Varianten sitzen. Wiederholungen werden automatisch fällig."),
    ),
  );

  page.append(
    el(
      "div",
      { class: "card" },
      el("h3", null, "Varianten"),
      course.lines.map((line, index) => {
        const status = lineStatus(line.key);
        const progress = lineProgress(line.key);

        return el(
          "div",
          { class: "linerow" },
          el("div", { class: "lineno" }, index + 1),
          el(
            "div",
            { class: "linebody" },
            el("b", null, line.name),
            el("div", { class: "muted small" }, line.intro),
            el(
              "div",
              { class: "muted small" },
              line.steps
                .slice(0, 10)
                .map((step, index) => (index % 2 ? "" : index / 2 + 1 + ". ") + figurine(step.san))
                .join(" ") + (line.steps.length > 10 ? " …" : ""),
            ),
          ),
          el(
            "span",
            { class: "lstat " + status.cls },
            status.label,
            status.cls === "ok"
              ? el("span", { class: "muted small" }, ` bis ${fmtDate(progress.due).slice(0, 6)}`)
              : null,
          ),
          el(
            "div",
            { class: "row" },
            el("a", { class: "btn ghost", href: `#/eroeffnungen/${course.id}/${line.id}` }, "Lernen"),
            el(
              "a",
              {
                class: "btn" + (progress.learned ? "" : " ghost"),
                href: `#/eroeffnungen/${course.id}/${line.id}?modus=ueben`,
              },
              "Üben",
            ),
          ),
        );
      }),
    ),
  );
}

/** Eine Variante lernen (mit Pfeilen) oder üben (aus dem Kopf). */
function renderLine(page, course, line, mode, rerender) {
  const steps = line.steps;

  const state = {
    idx: 0,
    errors: 0,
    wrongHere: 0,
    show: mode === "learn",
    hint: false,
    msg: null,
    done: false,
  };

  let isClosed = false;
  let timer = null;
  const boardBox = el("div", { class: "board-wrap" });
  const board = new Board(boardBox, { orientation: course.side, onMove });
  const sideColumn = el("div", { class: "side-col" });

  page.append(
    el(
      "div",
      { class: "head" },
      el(
        "div",
        null,
        el("h1", null, line.name),
        el(
          "div",
          { class: "muted" },
          `${course.name} · ${mode === "learn" ? "Lernen mit Pfeilen" : "Üben aus dem Kopf"}`,
        ),
      ),
      el("a", { class: "btn ghost", href: "#/eroeffnungen/" + course.id }, "Zurück zum Kurs"),
    ),
    el(
      "div",
      { class: "review" },
      el("div", { class: "board-col" }, el("div", { class: "board-row" }, boardBox)),
      sideColumn,
    ),
  );

  /** Zeichnet Brett und Text. */
  function draw() {
    const step = steps[state.idx];
    const previous = steps[state.idx - 1];
    const before = step ? step.before : steps.at(-1).after;
    const movable = step && step.mine && !state.done;
    const marks = {};

    if (movable && state.hint && !state.show) {
      marks[step.uci.slice(0, 2)] = "hint";
    }

    board.set(before, {
      lastMove: previous ? previous.uci : null,
      movable,
      arrows: movable && state.show ? [{ uci: step.uci }] : [],
      marks,
    });

    sideColumn.replaceChildren();
    const lastOwnStep = [...steps.slice(0, state.idx)].reverse().find((step) => step.mine);

    const dots = el(
      "div",
      { class: "dots" },
      steps
        .filter((step) => step.mine)
        .map((step) => el("i", { class: steps.indexOf(step) < state.idx ? "on" : "" })),
    );

    const playedLine = el(
      "div",
      { class: "line" },
      state.idx
        ? steps
            .slice(0, state.idx)
            .map((step, index) => (index % 2 ? "" : index / 2 + 1 + ". ") + figurine(step.san))
            .join(" ")
        : el("span", { class: "muted" }, "Grundstellung"),
    );

    if (state.done) {
      const isClean = state.errors === 0;
      const progress = lineProgress(line.key);
      const nextCourseLine = course.lines[course.lines.indexOf(line) + 1];

      sideColumn.append(
        el(
          "div",
          { class: "card result " + (mode === "learn" || isClean ? "ok" : "warn") },
          el(
            "h2",
            null,
            mode === "learn"
              ? "Variante durchgespielt"
              : isClean
                ? "✓ Fehlerfrei!"
                : `Geschafft, mit ${state.errors} ${state.errors === 1 ? "Fehler" : "Fehlern"}`,
          ),
          el(
            "p",
            null,
            mode === "learn"
              ? "Jetzt ohne Pfeile: Spiel die Variante aus dem Kopf nach."
              : isClean
                ? `Die Variante sitzt. Sie kommt ${progress.level <= 1 ? "morgen" : "in " + REVIEW_DAYS[progress.level - 1] + " Tagen"} zur Wiederholung.`
                : "Spiel sie gleich noch einmal, bis sie ohne Fehler klappt.",
          ),
          playedLine,
          el(
            "div",
            { class: "row" },
            mode === "learn"
              ? el(
                  "a",
                  { class: "btn", href: `#/eroeffnungen/${course.id}/${line.id}?modus=ueben` },
                  "Jetzt üben ▸",
                )
              : isClean
                ? nextCourseLine
                  ? el(
                      "a",
                      {
                        class: "btn",
                        href: `#/eroeffnungen/${course.id}/${nextCourseLine.id}${lineProgress(nextCourseLine.key).learned ? "?modus=ueben" : ""}`,
                      },
                      "Nächste Variante ▸",
                    )
                  : null
                : el("button", { class: "btn", onclick: rerender }, "Nochmal ▸"),
            mode === "practice" && isClean
              ? el("button", { class: "btn ghost", onclick: rerender }, "Nochmal")
              : null,
            el("a", { class: "btn ghost", href: "#/eroeffnungen/" + course.id }, "Zum Kurs"),
          ),
        ),
      );

      return;
    }

    sideColumn.append(
      el(
        "div",
        { class: "card" },
        dots,
        state.idx === 0 ? el("p", { class: "muted" }, line.intro) : null,
        movable
          ? turnHead(
              course.side,
              state.show ? `Spiele ${figurine(step.san)}` : "Dein Zug",
              state.show ? "Zieh die Figur entlang des Pfeils." : "Wie geht die Variante weiter?",
              state.msg ? "oh" : "froh",
            )
          : el("div", { class: "muted" }, "Der Gegner zieht …"),
        movable && state.show && step.note ? el("div", { class: "note" }, step.note) : null,
        !state.show && lastOwnStep?.note && state.idx > 0
          ? el(
              "div",
              { class: "note dim" },
              el("b", null, figurine(lastOwnStep.san) + ": "),
              lastOwnStep.note,
            )
          : null,
        state.msg ? el("div", { class: "msg bad" }, state.msg) : null,
        playedLine,
        mode === "practice" && movable
          ? el(
              "div",
              { class: "row puzzle-btns" },
              el(
                "button",
                {
                  class: "btn ghost",
                  disabled: state.hint || state.show,
                  onclick: () => {
                    state.hint = true;
                    markError();
                    draw();
                  },
                },
                "Hinweis geben",
              ),
              el(
                "button",
                {
                  class: "btn ghost",
                  disabled: state.show,
                  onclick: () => {
                    state.show = true;
                    markError();
                    draw();
                  },
                },
                "Lösen",
              ),
            )
          : null,
      ),
    );
  }

  /** Zählt je Zug höchstens einen Fehler. */
  function markError() {
    if (!state.counted) {
      state.errors++;
      state.counted = true;
    }
  }

  /** Weiter zum nächsten Zug. Der Gegner zieht von selbst. */
  function advance() {
    state.idx++;
    state.wrongHere = 0;
    state.hint = false;
    state.msg = null;
    state.counted = false;
    state.show = mode === "learn";
    if (state.idx >= steps.length) {
      return finish();
    }
    draw();

    if (!steps[state.idx].mine) {
      timer = setTimeout(() => {
        if (!isClosed) {
          advance();
        }
      }, 550);
    }
  }

  /** Vergleicht den Zug mit der Variante. Nach zwei Fehlversuchen erscheint der Pfeil. */
  function onMove(move) {
    const step = steps[state.idx];
    if (step && step.mine && !state.done) {
      if (move.from + move.to + (move.promotion || "") === step.uci) {
        return advance();
      }
      sounds.bad();

      if (mode === "practice") {
        if (!state.wrongHere) {
          const errorKey = line.key + "#" + state.idx;
          (store.trainerErr[errorKey] ??= { n: 0 }).n++;
          saveTrainerErrors();
        }

        markError();
        state.wrongHere++;

        state.msg =
          state.wrongHere >= 2
            ? "Das war es nicht. Der Pfeil zeigt den richtigen Zug."
            : "Das ist nicht der Zug aus dieser Variante. Versuch es noch einmal.";

        if (state.wrongHere >= 2) {
          state.show = true;
        }
      } else {
        state.msg = "Spiel bitte den Zug, den der Pfeil zeigt.";
      }

      draw();
    }
  }

  /** Speichert den Lernstand. Fehlerfrei steigt die Stufe, sonst sinkt sie. */
  async function finish() {
    state.done = true;
    const progress = { ...lineProgress(line.key) };

    if (mode === "learn") {
      progress.learned = true;
    } else {
      progress.runs++;
      progress.learned = true;
      if (state.errors === 0) {
        progress.level = Math.min(progress.level + 1, REVIEW_DAYS.length);
        progress.due = nowSeconds() + REVIEW_DAYS[progress.level - 1] * DAY;

        for (const item of Object.keys(store.trainerErr)) {
          if (item.startsWith(line.key + "#")) {
            delete store.trainerErr[item];
          }
        }

        saveTrainerErrors();
      } else {
        progress.level = Math.max(0, progress.level - 1);
        progress.due = nowSeconds();
      }
    }

    await saveOpening(line.key, progress);
    if (mode === "practice") {
      await logTraining("kurs", line.key);
    }

    if (!isClosed) {
      draw();
      setTimeout(mode === "practice" && state.errors === 0 ? sounds.done : sounds.good, 200);
    }
  }

  window.__zug = () => steps[state.idx]?.uci;
  draw();

  if (!steps[0].mine) {
    timer = setTimeout(() => {
      if (!isClosed) {
        advance();
      }
    }, 700);
  }

  return () => {
    isClosed = true;
    clearTimeout(timer);
  };
}
