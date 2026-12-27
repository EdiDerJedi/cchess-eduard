// opening-mistakes.js
//
// Unterseite „Meine Eröffnungsfehler“: Liste und Training.

import { Chess } from "../vendor/chess.js";
import { el } from "../core/dom.js";
import { turnHead } from "../components/mascot.js";
import { DAY, fmtDate, fmtPercent, nowSeconds } from "../core/util.js";
import { sounds } from "../core/sounds.js";
import { figurine, lineText } from "../analysis/notation.js";
import { MISTAKE_CATEGORIES } from "../analysis/mistakes.js";
import { trainerEngine } from "../engine/engine.js";
import { store } from "../store/state.js";
import { progress } from "../store/analysis-queue.js";
import { saveOpeningFix } from "../store/progress.js";
import { Board } from "../components/board.js";
import { createLinePlayer } from "../components/line-player.js";
import { explainPly } from "../explain/explain.js";
import { whyBox } from "../components/why-box.js";
import { openingMistakes } from "../training/opening-mistakes.js";
import { courses } from "../training/opening-courses.js";
import { logTraining } from "../training/daily-plan.js";

const REVIEW_DAYS = [1, 3, 7, 16, 35];

const view = { all: false };

const fixProgress = (id) => store.opfix[id] || { level: 0, due: 0, runs: 0 };

/** Noch nie geübt, zuletzt nicht fehlerfrei oder zur Wiederholung fällig. */
export const isDue = (mistake) => {
  const progress = fixProgress(mistake.id);
  return !progress.runs || progress.level === 0 || progress.due <= nowSeconds();
};

const numberedLine = (sans) =>
  sans.map((san, index) => (index % 2 ? "" : index / 2 + 1 + ". ") + figurine(san)).join(" ");

/** z. B. „5.“ für Weiß oder „5…“ für Schwarz. */
const moveNumberText = (fen) => {
  const parts = fen.split(" ");
  return parts[5] + (parts[1] === "w" ? "." : "…");
};

/** Alle Eröffnungsfehler (list), die wiederholten (repeated) und wie viele davon fällig sind (due). */
export function openingMistakeSummary() {
  const mistakes = openingMistakes();
  return {
    list: mistakes,
    repeated: mistakes.filter((mistake) => mistake.wrong >= 2),
    due: mistakes.filter((mistake) => mistake.wrong >= 2 && isDue(mistake)).length,
  };
}

/** Liste „Meine Eröffnungsfehler“. */
export function renderList(page, rerender) {
  const { list, repeated } = openingMistakeSummary();
  const shown = view.all ? list : repeated;
  const analysisProgress = progress();

  page.append(
    el(
      "div",
      { class: "head" },
      el(
        "div",
        null,
        el("h1", null, "Meine Eröffnungsfehler"),
        el(
          "div",
          { class: "muted" },
          `Fehler in den ersten 12 Zügen deiner Partien · ${analysisProgress.done} von ${analysisProgress.total} Partien analysiert`,
        ),
      ),
      el("a", { class: "btn ghost", href: "#/eroeffnungen" }, "Zurück zu Eröffnungen"),
    ),
  );

  const nextDue = repeated.find(isDue);

  page.append(
    el(
      "div",
      { class: "card" },
      el(
        "p",
        null,
        `In ${repeated.length === 1 ? "einer Stellung" : `${repeated.length} Stellungen`} hast du denselben Eröffnungsfehler mindestens zweimal gemacht. Oben stehen die, die dir am häufigsten passieren.`,
      ),
      el(
        "div",
        { class: "row" },
        nextDue
          ? el(
              "a",
              { class: "btn", href: "#/eroeffnungen/fehler/" + nextDue.id },
              "Häufigste Fehler trainieren ▸",
            )
          : el(
              "span",
              { class: "up" },
              "Alle wiederholten Fehler sind trainiert. Wiederholungen werden automatisch fällig.",
            ),
        el(
          "label",
          { class: "check" },
          el("input", {
            type: "checkbox",
            checked: view.all,
            onchange: (event) => {
              view.all = event.target.checked;
              rerender();
            },
          }),
          `Auch einmalige Fehler zeigen (${list.length - repeated.length})`,
        ),
      ),
    ),
  );

  const trainerErr = Object.entries(store.trainerErr || {})
    .filter(([, value]) => value.n > 0)
    .sort((a, b) => b[1].n - a[1].n);

  if (trainerErr.length) {
    page.append(
      el(
        "div",
        { class: "card" },
        el("h3", null, "Im Eröffnungstrainer falsch gespielt"),
        trainerErr.slice(0, 8).map(([value, label]) => {
          const [lineKey, stepIndex] = value.split("#");
          const [courseId, lineId] = lineKey.split("/");
          const course = courses().find((item) => item.id === courseId);
          const courseLine = course?.lines.find((line) => line.id === lineId);

          if (!courseLine) {
            return null;
          }
          const step = courseLine.steps[+stepIndex];

          return el(
            "div",
            { class: "linerow" },
            el("div", { class: "lineno" }, label.n + "×"),
            el(
              "div",
              { class: "linebody" },
              el("b", null, `${course.name}: ${courseLine.name}`),
              el(
                "div",
                { class: "muted small" },
                `Zug ${Math.floor(+stepIndex / 2) + 1}: richtig ist ${figurine(step.san)}. ${step.note}`,
              ),
            ),
            el("span"),
            el(
              "a",
              { class: "btn ghost", href: `#/eroeffnungen/${courseId}/${lineId}?modus=ueben` },
              "Variante üben",
            ),
          );
        }),
      ),
    );
  }

  if (!shown.length) {
    page.append(
      el(
        "div",
        { class: "card center" },
        el(
          "h2",
          null,
          analysisProgress.done ? "Noch keine wiederholten Fehler gefunden" : "Die Analyse läuft noch",
        ),
        el(
          "p",
          { class: "muted" },
          "Sobald Stockfish mehr Partien geprüft hat, erscheinen hier deine häufigsten Eröffnungsfehler.",
        ),
      ),
    );
    return;
  }

  page.append(
    el(
      "div",
      { class: "opfix-list" },
      shown.slice(0, 40).map((mistake) => {
        const miniBoard = el("div", { class: "mini" });

        new Board(miniBoard, { orientation: mistake.color }).set(mistake.fen, {
          arrows: [{ uci: mistake.played, color: "var(--bad)" }],
        });
        const progress = fixProgress(mistake.id);
        const occ = mistake.occ.slice(-8);
        const occurrence = [...mistake.occ].reverse().find((occurrence) => occurrence.bad);

        const status = progress.runs
          ? isDue(mistake)
            ? { cls: "due", label: "Wiederholen" }
            : { cls: "ok", label: "★".repeat(progress.level) + " sitzt" }
          : { cls: "new", label: "Neu" };

        return el(
          "div",
          { class: "card opfix" },
          miniBoard,
          el(
            "div",
            { class: "opfix-body" },
            el(
              "div",
              { class: "opfix-top" },
              el("b", null, mistake.sample.g.family),
              el(
                "span",
                { class: "muted small" },
                el("span", { class: "colorpip " + mistake.color }),
                mistake.color === "w" ? "mit Weiß" : "mit Schwarz",
              ),
              el("span", { class: "lstat " + status.cls }, status.label),
            ),
            el(
              "div",
              { class: "muted small" },
              mistake.sample.line.length
                ? "Nach " + numberedLine(mistake.sample.line)
                : "Gleich im ersten Zug",
            ),
            el(
              "div",
              null,
              el("span", { class: "bdg blunder" }, `${mistake.wrong}-mal falsch`),
              el(
                "span",
                { class: "muted" },
                ` bei ${mistake.reached} Partien mit dieser Stellung · danach ${fmtPercent(mistake.winrate)} gewonnen`,
              ),
            ),
            el(
              "div",
              null,
              "Meist gespielt: ",
              el(
                "b",
                { class: "down" },
                `${moveNumberText(mistake.fen)} ${figurine(lineText(mistake.fen, [mistake.played], 1).replace(/^\S+ /, ""))}`,
              ),
              el("span", { class: "muted" }, " · besser wäre ein anderer Zug"),
            ),
            el(
              "div",
              { class: "occ" },
              el("span", { class: "muted small" }, "Zuletzt: "),
              occ.map((occurrence) =>
                el("i", {
                  class: occurrence.bad ? "bad" : "ok",
                  title: fmtDate(occurrence.end) + (occurrence.bad ? ": Fehler" : ": gut gespielt"),
                }),
              ),
              el(
                "span",
                { class: "muted small" },
                occurrence ? ` letzter Fehler am ${fmtDate(occurrence.end).slice(0, 6)}` : "",
              ),
            ),
          ),
          el("a", { class: "btn", href: "#/eroeffnungen/fehler/" + mistake.id }, "Trainieren"),
        );
      }),
    ),
  );
}

/** Prüft mit Stockfish, ob ein anderer Zug praktisch genauso gut ist. */
async function isGoodEnough(fen, playedUci, bestUci) {
  const engine = trainerEngine();
  const searchDepth = Math.max(12, store.settings.depth);

  /** Gewinnchance der Seite, für die Stockfish gerechnet hat. */
  const chanceOf = (result) =>
    result.mate != null
      ? result.mate > 0
        ? 100
        : 0
      : 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * result.cp)) - 1);

  const afterPlayed = await engine.evaluate(fen, searchDepth, playedUci);
  const afterBest = await engine.evaluate(fen, searchDepth, bestUci);

  return chanceOf(afterPlayed) - chanceOf(afterBest) <= 5;
}

/** Trainer: Die Eröffnung läuft bis zur Fehlerstelle, dann ist der bessere Zug gefragt. */
export function renderTrainer(page, rerender, id) {
  const { list, repeated } = openingMistakeSummary();
  const mistake = list.find((entry) => entry.id === id);

  if (!mistake) {
    page.append(
      el(
        "div",
        { class: "card center" },
        el("h2", null, "Diesen Fehler gibt es nicht mehr"),
        el("a", { class: "link", href: "#/eroeffnungen/fehler" }, "Zur Liste"),
      ),
    );
    return;
  }

  const { g: game, m: original, line } = mistake.sample;

  // Lösung: bis zu fünf Halbzüge, der letzte ist immer ein eigener
  const steps = [];

  {
    const solutionChess = new Chess(mistake.fen);

    for (const uci of mistake.sample.pv.slice(0, 5)) {
      try {
        const fen = solutionChess.fen();
        const move = solutionChess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });

        steps.push({
          before: fen,
          uci,
          san: move.san,
          after: solutionChess.fen(),
          mine: move.color === mistake.color,
        });
      } catch {
        break;
      }
    }

    while (steps.length && !steps.at(-1).mine) {
      steps.pop();
    }
  }

  // Stellungen der Eröffnung bis zur Fehlerstelle
  const replay = [];

  {
    const replayChess = new Chess();
    replay.push({ fen: replayChess.fen(), last: null });

    for (const item of line) {
      const move = replayChess.move(item);
      replay.push({ fen: replayChess.fen(), last: move.from + move.to });
    }
  }

  const state = {
    phase: "replay",
    ri: 0,
    idx: 0,
    errors: 0,
    counted: false,
    hints: 0,
    show: false,
    msg: null,
    busy: false,
  };

  let isClosed = false;
  let timer = null;
  const boardBox = el("div", { class: "board-wrap" });
  const board = new Board(boardBox, { orientation: mistake.color, onMove });
  const linePlayer = createLinePlayer({ board, onExit: () => draw() });
  const sideColumn = el("div", { class: "side-col" });

  page.append(
    el(
      "div",
      { class: "head" },
      el(
        "div",
        null,
        el("h1", null, "Eröffnungsfehler trainieren"),
        el("div", { class: "muted" }, `${game.family} · ${mistake.wrong}-mal falsch gespielt`),
      ),
      el("a", { class: "btn ghost", href: "#/eroeffnungen/fehler" }, "Zurück zur Liste"),
    ),
    el(
      "div",
      { class: "review" },
      el("div", { class: "board-col" }, el("div", { class: "board-row" }, boardBox)),
      sideColumn,
    ),
  );

  const wrongText = lineText(mistake.fen, [mistake.played], 1);

  /** Zeichnet die aktuelle Phase: replay, solve oder done. */
  function draw() {
    sideColumn.replaceChildren();

    const playedLine = el(
      "div",
      { class: "line" },
      numberedLine(
        line
          .slice(0, state.phase === "replay" ? state.ri : line.length)
          .concat(state.phase === "replay" ? [] : steps.slice(0, state.idx).map((step) => step.san)),
      ) || el("span", { class: "muted" }, "Grundstellung"),
    );

    if (state.phase === "replay") {
      const frame = replay[state.ri];
      board.set(frame.fen, { lastMove: frame.last });

      sideColumn.append(
        el(
          "div",
          { class: "card" },
          el("h2", { style: { margin: 0 } }, "So kam es zu der Stellung"),
          el("p", { class: "muted" }, "Die Eröffnung läuft bis zu deiner Fehlerstelle."),
          playedLine,
          el(
            "button",
            {
              class: "link",
              onclick: () => {
                clearTimeout(timer);
                state.ri = replay.length - 1;
                startSolving();
              },
            },
            "Überspringen",
          ),
        ),
      );

      return;
    }

    const step = steps[state.idx];

    if (state.phase === "solve") {
      const isFirst = state.idx === 0;
      const marks = {};

      if (state.hints >= 1) {
        marks[step.uci.slice(0, 2)] = "hint";
      }
      if (state.hints >= 2) {
        marks[step.uci.slice(2, 4)] = "hint2";
      }

      const arrows = state.show
        ? [{ uci: step.uci }]
        : isFirst
          ? [{ uci: mistake.played, color: "var(--bad)" }]
          : [];

      board.set(step.before, {
        lastMove: isFirst ? replay.at(-1).last : steps[state.idx - 1].uci,
        movable: !state.busy,
        arrows,
        marks,
      });

      sideColumn.append(
        el(
          "div",
          { class: "card" },
          el(
            "div",
            { class: "dots" },
            steps
              .filter((step) => step.mine)
              .map((step) => el("i", { class: steps.indexOf(step) < state.idx ? "on" : "" })),
          ),
          turnHead(
            mistake.color,
            isFirst ? "Finde den besseren Zug" : "Und wie geht es weiter?",
            isFirst
              ? "Hier geht deine Eröffnung meistens schief."
              : "Spiel noch ein paar Züge der besten Fortsetzung.",
          ),
          isFirst
            ? el(
                "div",
                { class: "msg bad" },
                `Dein Fehler: ${wrongText} (roter Pfeil), ${mistake.wrong}-mal gespielt.`,
              )
            : null,
          state.msg ? el("div", { class: "msg " + state.msg.cls }, state.msg.text) : null,
          playedLine,
          el(
            "div",
            { class: "row puzzle-btns" },
            el(
              "button",
              {
                class: "btn ghost",
                disabled: state.hints >= 2 || state.show || state.busy,
                onclick: () => {
                  state.hints++;
                  markWrong();
                  state.msg = null;
                  draw();
                },
              },
              state.hints ? "Noch ein Hinweis" : "Hinweis geben",
            ),
            el(
              "button",
              {
                class: "btn ghost",
                disabled: state.show || state.busy,
                onclick: () => {
                  state.show = true;
                  markWrong();
                  state.msg = null;
                  draw();
                },
              },
              "Lösen",
            ),
          ),
        ),
      );

      return;
    }

    if (!linePlayer.active) {
      board.set(steps.at(-1).after, { lastMove: steps.at(-1).uci, quiet: true });
    }
    const explanation = explainPly(game, original.ply);

    /** Spielt eine Zugfolge aus der Erklärung auf dem Brett ab. */
    const play = (playLine, title, color) =>
      linePlayer.start(playLine, {
        title,
        color,
        last: playLine.fen === mistake.fen ? replay.at(-1).last : mistake.played,
      });

    const isClean = state.errors === 0;
    const progress = fixProgress(mistake.id);
    const nextMistake = repeated.find((item) => item.id !== mistake.id && isDue(item));

    sideColumn.append(
      linePlayer.el,
      el(
        "div",
        { class: "card result " + (isClean ? "ok" : "warn") },
        el(
          "h2",
          null,
          isClean
            ? "✓ Richtig gespielt!"
            : `Geschafft, mit ${state.errors} ${state.errors === 1 ? "Fehler" : "Fehlern"}`,
        ),
        el(
          "div",
          { class: "solution" },
          "Richtig ist: ",
          el("b", null, lineText(mistake.fen, [mistake.best], 1)),
        ),
        el(
          "div",
          { class: "mist-head" },
          el("b", null, MISTAKE_CATEGORIES[original.cat].label),
          el("span", { class: "muted small" }, `Dein Zug: ${wrongText}`),
        ),
        explanation
          ? whyBox(explanation, { play, arrows: false })
          : [
              el("p", null, original.text),
              el(
                "div",
                { class: "line" },
                el("span", { class: "muted small" }, "Beste Fortsetzung: "),
                lineText(mistake.fen, mistake.sample.pv, 7),
              ),
            ],
        el(
          "p",
          { class: "muted small" },
          isClean
            ? progress.level <= 1
              ? "Kommt morgen zur Wiederholung."
              : `Kommt in ${REVIEW_DAYS[progress.level - 1]} Tagen zur Wiederholung.`
            : "Bleibt fällig, bis es ohne Hilfe klappt.",
        ),
        el(
          "div",
          { class: "row" },
          isClean
            ? nextMistake
              ? el(
                  "a",
                  { class: "btn", href: "#/eroeffnungen/fehler/" + nextMistake.id },
                  "Nächster Fehler ▸",
                )
              : null
            : el("button", { class: "btn", onclick: rerender }, "Nochmal ▸"),
          isClean ? el("button", { class: "btn ghost", onclick: rerender }, "Nochmal") : null,
          el(
            "a",
            { class: "btn ghost", href: `#/partie/${encodeURIComponent(game.id)}?ply=${original.ply}` },
            "Partie ansehen",
          ),
        ),
      ),
    );
  }

  /** Zählt je Zug höchstens einen Fehler. */
  function markWrong() {
    if (!state.counted) {
      state.errors++;
      state.counted = true;
    }
  }

  /** Fehlerstelle erreicht: Jetzt ist man selbst dran. */
  function startSolving() {
    state.phase = steps.length ? "solve" : "done";
    draw();
  }

  /** Spielt die Eröffnung Zug für Zug vor. */
  function playReplay() {
    if (!isClosed) {
      if (state.ri >= replay.length - 1) {
        return startSolving();
      }
      state.ri++;
      draw();
      timer = setTimeout(playReplay, 420);
    }
  }

  /** Richtig: weiter zum nächsten Zug. Der Gegner antwortet von selbst. */
  function nextStep() {
    state.idx++;
    state.hints = 0;
    state.show = false;
    state.counted = false;
    state.msg = null;
    if (state.idx >= steps.length) {
      return finish();
    }
    draw();

    if (!steps[state.idx].mine) {
      timer = setTimeout(() => {
        if (!isClosed) {
          nextStep();
        }
      }, 550);
    }
  }

  /** Eigener Zug: Lösung, praktisch gleich guter Zug oder Fehler. */
  async function onMove(move) {
    const step = steps[state.idx];

    if (state.phase !== "solve" || !step?.mine || state.busy) {
      return;
    }
    const lastMove = move.from + move.to + (move.promotion || "");

    if (lastMove === step.uci) {
      return nextStep();
    }
    let isAccepted = false;

    if (!(state.idx === 0 && mistake.wrongMoves[lastMove])) {
      state.busy = true;
      state.msg = { cls: "info", text: "Stockfish prüft deinen Zug …" };
      const chessAfter = new Chess(step.before);

      chessAfter.move(move);
      board.set(chessAfter.fen(), { lastMove });
      draw();
      board.set(chessAfter.fen(), { lastMove, quiet: true });

      try {
        isAccepted = await isGoodEnough(step.before, lastMove, step.uci);
      } catch {
        isAccepted = false;
      }

      state.busy = false;
      if (isClosed) {
        return;
      }
    }

    if (isAccepted) {
      state.msg = null;
      return acceptOtherMove();
    }

    sounds.bad();
    markWrong();

    state.msg = {
      cls: "bad",
      text:
        state.idx === 0 && mistake.wrongMoves[lastMove]
          ? "Genau diesen Zug spielst du in deinen Partien. Es gibt einen besseren."
          : "Das ist nicht der beste Zug. Versuch es noch einmal.",
    };

    draw();
  }

  /** Ein anderer Zug war praktisch genauso gut. */
  function acceptOtherMove() {
    finish();
  }

  /** Speichert den Lernstand und zeigt das Ergebnis. */
  async function finish() {
    state.phase = "done";
    const progress = { ...fixProgress(mistake.id) };

    progress.runs++;

    if (state.errors === 0) {
      progress.level = Math.min(progress.level + 1, REVIEW_DAYS.length);
      progress.due = nowSeconds() + REVIEW_DAYS[progress.level - 1] * DAY;
    } else {
      progress.level = 0;
      progress.due = nowSeconds();
    }

    await saveOpeningFix(mistake.id, progress);
    await logTraining("opfix", mistake.id);

    if (!isClosed) {
      draw();
      setTimeout(state.errors === 0 ? sounds.done : sounds.good, 150);
    }
  }

  window.__zug = () => (state.phase === "solve" ? steps[state.idx]?.uci : null);
  draw();
  timer = setTimeout(playReplay, 600);

  return () => {
    isClosed = true;
    clearTimeout(timer);
    linePlayer.exit(true);
  };
}
