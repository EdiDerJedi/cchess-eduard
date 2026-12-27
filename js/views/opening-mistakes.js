// opening-mistakes.js
//
// Übung zu „Eröffnungsfehler“ unter „Fehler“: Die Eröffnung läuft bis zur Fehlerstelle, dann ist man dran.

import { Chess } from "../vendor/chess.js";
import { el } from "../core/dom.js";
import { t } from "../core/i18n.js";
import { HINT_KEY, NEXT_KEY, onKeys } from "../core/shortcuts.js";
import { turnHead } from "../components/turn-head.js";
import { nowSeconds } from "../core/util.js";
import { sounds } from "../core/sounds.js";
import { figurine, lineText } from "../analysis/notation.js";
import { MISTAKE_CATEGORIES, mistakeText } from "../analysis/mistakes.js";
import { trainerEngine } from "../engine/engine.js";
import { store } from "../store/state.js";
import { saveOpeningFix } from "../store/progress.js";
import { Board } from "../components/board.js";
import { createLinePlayer } from "../components/line-player.js";
import { explainPly } from "../explain/explain.js";
import { whyBox } from "../components/why-box.js";
import { fixProgress, isFixed, openingMistakes } from "../training/opening-mistakes.js";
import { isRepeat, nextRepeat, REPEAT_LABEL, solvedText } from "../training/repeat.js";
import { nextInPile } from "../training/mistake-areas.js";

const numberedLine = (sans) =>
  sans.map((san, index) => (index % 2 ? "" : index / 2 + 1 + ". ") + figurine(san)).join(" ");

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
  const mistake = openingMistakes().find((entry) => entry.id === id);

  if (!mistake) {
    page.append(
      el(
        "div",
        { class: "card center" },
        el("h2", null, t("Diesen Fehler gibt es nicht mehr")),
        el("a", { class: "link", href: "#/fehler" }, t("Zu deinen Fehlern")),
      ),
    );
    return;
  }

  const { g: game, m: original, line } = mistake.sample;
  const repeat = isRepeat(fixProgress(mistake.id), isFixed(mistake));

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
    revealed: false,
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
        el("h1", null, t("Eröffnungsfehler trainieren")),
        el("div", { class: "muted" }, t`${t(game.family)} · ${mistake.wrong}-mal falsch gespielt`),
      ),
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
      ) || el("span", { class: "muted" }, t("Grundstellung")),
    );

    if (state.phase === "replay") {
      const frame = replay[state.ri];
      board.set(frame.fen, { lastMove: frame.last });

      sideColumn.append(
        el(
          "div",
          { class: "card" },
          el("h2", { style: { margin: 0 } }, t("So kam es zu der Stellung")),
          el("p", { class: "muted" }, t("Die Eröffnung läuft bis zu deiner Fehlerstelle.")),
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
            t("Überspringen"),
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
            isFirst ? t("Finde den besseren Zug") : t("Und wie geht es weiter?"),
            isFirst
              ? t("Hier geht deine Eröffnung meistens schief.")
              : t("Spiel noch ein paar Züge der besten Fortsetzung."),
          ),
          isFirst && repeat ? el("div", { class: "note" }, REPEAT_LABEL) : null,
          isFirst
            ? el(
                "div",
                { class: "msg bad" },
                t`Dein Fehler: ${wrongText} (roter Pfeil), ${mistake.wrong}-mal gespielt.`,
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
                ...HINT_KEY,
                disabled: state.hints >= 2 || state.show || state.busy,
                onclick: () => {
                  state.hints++;
                  markWrong();
                  state.msg = null;
                  draw();
                },
              },
              state.hints ? t("Noch ein Hinweis") : t("Hinweis geben"),
            ),
            el(
              "button",
              {
                class: "btn ghost",
                disabled: state.show || state.busy,
                onclick: () => {
                  state.show = true;
                  state.revealed = true;
                  markWrong();
                  state.msg = null;
                  draw();
                },
              },
              t("Lösen"),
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
    const nextMistake = nextInPile("eroeffnung", mistake.id);
    const hasNext = nextMistake && nextMistake.id !== mistake.id;

    sideColumn.append(
      linePlayer.el,
      el(
        "div",
        { class: "card result " + (isClean ? "ok" : "warn") },
        el(
          "h2",
          null,
          isClean
            ? t("✓ Richtig gespielt!")
            : t`Geschafft, mit ${state.errors} ${state.errors === 1 ? t("Fehler##Einzahl") : t("Fehlern")}`,
        ),
        el(
          "div",
          { class: "solution" },
          t("Richtig ist: "),
          el("b", null, lineText(mistake.fen, [mistake.best], 1)),
        ),
        el(
          "div",
          { class: "mist-head" },
          el("b", null, MISTAKE_CATEGORIES[original.cat].label),
          el("span", { class: "muted small" }, t`Dein Zug: ${wrongText}`),
        ),
        explanation
          ? whyBox(explanation, { play, arrows: false })
          : [
              el("p", null, mistakeText(original)),
              el(
                "div",
                { class: "line" },
                el("span", { class: "muted small" }, t("Beste Fortsetzung: ")),
                lineText(mistake.fen, mistake.sample.pv, 7),
              ),
            ],
        el(
          "p",
          { class: "muted small" },
          state.revealed
            ? t("Bleibt im Stapel, bis du die Züge selbst findest.")
            : t`${solvedText(fixProgress(mistake.id))} Passiert dir der Fehler in einer Partie wieder, liegt sie sofort wieder drin.`,
        ),
        el(
          "div",
          { class: "row" },
          hasNext
            ? el(
                "a",
                { class: "btn", ...NEXT_KEY, href: "#/fehler/eroeffnung/" + nextMistake.id },
                t("Nächster Fehler ▸"),
              )
            : null,
          el("button", { class: hasNext ? "btn ghost" : "btn", onclick: rerender }, t("Nochmal")),
          el(
            "a",
            { class: "btn ghost", href: `#/partie/${encodeURIComponent(game.id)}?ply=${original.ply}` },
            t("Partie ansehen"),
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

  /**
   * Eigener Zug: Nur die Lösung bringt weiter. Ein fast gleich guter Zug zählt nicht als Fehler, löst die
   * Aufgabe aber auch nicht, sonst stünde „Richtig“ neben einem anderen Zug als Lösung.
   */
  async function onMove(move) {
    const step = steps[state.idx];

    if (state.phase !== "solve" || !step?.mine || state.busy) {
      return;
    }
    const lastMove = move.from + move.to + (move.promotion || "");

    if (lastMove === step.uci) {
      return nextStep();
    }
    let isClose = false;
    let playedSan = "";

    if (!(state.idx === 0 && mistake.wrongMoves[lastMove])) {
      state.busy = true;
      state.msg = { cls: "info", text: t("Stockfish prüft deinen Zug …") };
      const chessAfter = new Chess(step.before);

      playedSan = chessAfter.move(move).san;
      board.set(chessAfter.fen(), { lastMove });
      draw();
      board.set(chessAfter.fen(), { lastMove, quiet: true });

      try {
        isClose = await isGoodEnough(step.before, lastMove, step.uci);
      } catch {
        isClose = false;
      }

      state.busy = false;
      if (isClosed) {
        return;
      }
    }

    if (isClose) {
      state.msg = {
        cls: "info",
        text: t`${figurine(playedSan)} ist fast genauso gut. Gesucht ist hier aber der beste Zug, versuch es noch einmal.`,
      };
      return draw();
    }

    sounds.bad();
    markWrong();

    state.msg = {
      cls: "bad",
      text:
        state.idx === 0 && mistake.wrongMoves[lastMove]
          ? t("Genau diesen Zug spielst du in deinen Partien. Es gibt einen besseren.")
          : t("Das ist nicht der beste Zug. Versuch es noch einmal."),
    };

    draw();
  }

  /** Speichert den Lernstand und zeigt das Ergebnis. */
  async function finish() {
    state.phase = "done";
    const progress = { ...fixProgress(mistake.id) };

    progress.repeatAt = nextRepeat(progress, isFixed(mistake), !state.revealed);
    progress.runs++;

    if (!state.revealed) {
      progress.solvedAt = nowSeconds();
    }

    await saveOpeningFix(mistake.id, progress);

    if (!isClosed) {
      draw();
      setTimeout(state.errors === 0 ? sounds.done : sounds.good, 150);
    }
  }

  window.__zug = () => (state.phase === "solve" ? steps[state.idx]?.uci : null);
  draw();
  timer = setTimeout(playReplay, 600);

  /** Pfeiltasten und Esc für die Zugfolge aus der Erklärung. */
  const offKeys = onKeys((event) => {
    if (linePlayer.active) {
      if (event.key === "ArrowLeft") {
        linePlayer.step(-1);
      } else if (event.key === "ArrowRight") {
        linePlayer.step(1);
      } else if (event.key === "Escape") {
        linePlayer.exit();
      }
    }
  });

  return () => {
    isClosed = true;
    clearTimeout(timer);
    offKeys();
    linePlayer.exit(true);
  };
}
