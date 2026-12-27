// mistake-puzzles.js
//
// Puzzles aus eigenen Fehlern: eigener Zug mit rotem Pfeil, gesucht ist der bessere. Größter Fehler zuerst.

import { Chess } from "../vendor/chess.js";
import { el } from "../core/dom.js";
import { t } from "../core/i18n.js";
import { HINT_KEY, NEXT_KEY, onKeys } from "../core/shortcuts.js";
import { fmtDate } from "../core/util.js";
import { sounds } from "../core/sounds.js";
import { figurine, lineText, PIECE_NAME, winPercent } from "../analysis/notation.js";
import { MISTAKE_CATEGORIES, mistakeText, SEVERITY_LABELS } from "../analysis/mistakes.js";
import { trainerEngine } from "../engine/engine.js";
import { on, store } from "../store/state.js";
import { savePuzzle } from "../store/progress.js";
import { Board } from "../components/board.js";
import { createExplorer } from "../components/explorer.js";
import { createLinePlayer } from "../components/line-player.js";
import { explainPly } from "../explain/explain.js";
import { whyBox } from "../components/why-box.js";
import { turnHead } from "../components/mascot.js";
import { more } from "../components/more.js";
import { factLine } from "../components/facts.js";
import { isClearPuzzle, isSolved, nextInPile, pile, pileName } from "../training/mistake-areas.js";
import { isRepeat, nextRepeat, REPEAT_LABEL, solvedText } from "../training/repeat.js";
import { emptyPile } from "./mistakes.js";

// Was gerade geübt wird, damit ein Neuzeichnen beim selben Puzzle bleibt
const session = { pileId: null, puzzleId: null, solved: 0, played: 0 };

/** Zeichnet das nächste Puzzle aus dem Stapel. ?p=… öffnet ein bestimmtes. */
export function renderPuzzles(page, rerender, pileId, query) {
  if (session.pileId !== pileId) {
    Object.assign(session, { pileId, puzzleId: null, solved: 0, played: 0 });
  }

  const wanted = store.puzzles.get(query.p);
  if (wanted && isClearPuzzle(wanted)) {
    session.puzzleId = wanted.id;
    history.replaceState(null, "", "#/fehler/" + pileId);
  }

  const puzzle = store.puzzles.get(session.puzzleId) || store.puzzles.get(nextInPile(pileId)?.id);

  page.append(el("div", { class: "head" }, el("h1", null, pileName(pileId))));

  if (!puzzle) {
    page.append(emptyPile(pileId));
    return pile(pileId).unchecked ? on("puzzles", rerender) : undefined;
  }

  session.puzzleId = puzzle.id;
  const facts = el("div");

  /** Zahlen unter dem Brett, ändern sich mit jeder gelösten Aufgabe. */
  const drawFacts = () => {
    const { list, repeats } = pile(pileId);

    facts.replaceChildren(
      factLine(
        ...(session.played ? [[t("gerade gelöst"), t`${session.solved} von ${session.played}`]] : []),
        [t("noch im Stapel"), list.length],
        ...(repeats ? [[repeats === 1 ? t("davon Wiederholung") : t("davon Wiederholungen"), repeats]] : []),
      ),
    );
  };

  const cleanUp = renderPuzzle(page, puzzle, rerender, drawFacts);
  page.append(facts);
  drawFacts();

  return cleanUp;
}

/**
 * Ein Puzzle aus einer eigenen Partie. state.phase: solve, checking (Stockfish prüft) oder done.
 * onDone wird nach dem Lösen aufgerufen.
 */
function renderPuzzle(page, puzzle, rerender, onDone) {
  const game = store.byId.get(puzzle.gameId);
  const chess = new Chess(puzzle.fen);
  const solutionMoves = puzzle.pv ? puzzle.pv.split(" ") : [puzzle.best];
  const solution = { from: puzzle.best.slice(0, 2), to: puzzle.best.slice(2, 4), promotion: puzzle.best[4] };
  const state = { phase: "solve", hints: 0, wrong: 0, revealed: false, lineIdx: 0, msg: null, alt: null };
  let isClosed = false;
  const boardBox = el("div", { class: "board-wrap" });
  const board = new Board(boardBox, { orientation: puzzle.color, onMove });
  const sideColumn = el("div", { class: "side-col" });
  const explorer = createExplorer({ board, backLabel: t("Zurück zur Lösung"), onExit: () => draw() });
  const linePlayer = createLinePlayer({ board, onExit: () => draw() });
  const repeat = isRepeat(puzzle, isSolved(puzzle));
  let explanation;

  page.append(
    el(
      "div",
      { class: "review" },
      el("div", { class: "board-col" }, el("div", { class: "board-row" }, boardBox)),
      sideColumn,
    ),
  );

  /** Stellungen der Lösung, bis zu acht Halbzüge. */
  function linePositions() {
    const lineChess = new Chess(puzzle.fen);
    const positions = [{ fen: puzzle.fen, last: puzzle.prev }];

    for (const move of solutionMoves.slice(0, 8)) {
      try {
        lineChess.move({ from: move.slice(0, 2), to: move.slice(2, 4), promotion: move[4] });
        positions.push({ fen: lineChess.fen(), last: move });
      } catch {
        break;
      }
    }

    return positions;
  }

  /** Zeichnet Brett und Text. */
  function draw() {
    if (state.phase === "solve") {
      const marks = {};
      if (state.hints >= 1) {
        marks[solution.from] = "hint";
      }
      if (state.hints >= 2) {
        marks[solution.to] = "hint2";
      }

      board.set(puzzle.fen, {
        lastMove: puzzle.prev,
        movable: true,
        marks,
        arrows: [{ uci: puzzle.played, color: "var(--bad)" }],
      });
    } else if (state.phase === "done") {
      if (explorer.active || linePlayer.active) {
        return;
      }
      const positions = linePositions();
      const position = positions[Math.min(state.lineIdx, positions.length - 1)];

      board.set(position.fen, {
        lastMove: position.last,
        movable: true,
        arrows: state.lineIdx === 0 ? [{ uci: puzzle.best }] : [],
        marks: state.lineIdx === 1 ? { [solution.to]: "good" } : {},
      });
    }
    drawPanel();
  }

  /** Zeichnet nur den Text rechts. */
  function drawPanel() {
    sideColumn.replaceChildren();
    const colorName = puzzle.color === "w" ? t("Weiß") : t("Schwarz");
    const origin = game
      ? t`Aus deiner Partie gegen ${game.opp} vom ${fmtDate(game.end)}, Zug ${Math.floor(puzzle.ply / 2) + 1}`
      : "";

    if (state.phase !== "done") {
      const mover = chess.get(solution.from);

      sideColumn.append(
        el(
          "div",
          { class: "card" },
          turnHead(
            puzzle.color,
            t`${colorName} am Zug`,
            t`Hier hast du ${lineText(puzzle.fen, [puzzle.played], 1)} gespielt (roter Pfeil). Was ist besser?`,
            state.phase === "checking" ? "denkt" : state.msg?.cls === "bad" ? "oh" : "froh",
          ),
          el("p", { class: "muted small" }, origin),
          repeat ? el("div", { class: "note" }, REPEAT_LABEL) : null,
          puzzle.tries && !repeat
            ? el(
                "p",
                { class: "muted small" },
                puzzle.tries === 1 ? t("Schon einmal versucht") : t`Schon ${puzzle.tries}-mal versucht`,
              )
            : null,
          state.msg ? el("div", { class: "msg " + state.msg.cls }, state.msg.text) : null,
          state.hints === 1
            ? el(
                "div",
                { class: "msg hintmsg" },
                t`Hinweis: Zieh mit ${mover ? (mover.type === "q" ? t("der Dame") : mover.type === "p" ? t("dem Bauern") : t("dem ") + t(PIECE_NAME[mover.type])) : t("der markierten Figur")} (markiert).`,
              )
            : null,
          state.hints >= 2
            ? el("div", { class: "msg hintmsg" }, t("Hinweis: Figur und Zielfeld sind markiert."))
            : null,
          el(
            "div",
            { class: "row puzzle-btns" },
            el(
              "button",
              {
                class: "btn ghost",
                ...HINT_KEY,
                disabled: state.hints >= 2 || state.phase === "checking",
                onclick: () => {
                  state.hints++;
                  state.msg = null;
                  draw();
                },
              },
              state.hints === 0 ? t("Hinweis geben") : t("Noch ein Hinweis"),
            ),
            el(
              "button",
              { class: "btn ghost", disabled: state.phase === "checking", onclick: reveal },
              t("Lösen"),
            ),
          ),
        ),
      );

      return;
    }

    const outcome = state.revealed ? "revealed" : state.hints || state.wrong ? "helped" : "clean";

    const heading = {
      clean: [t("✓ Richtig!"), "ok"],
      helped: [t("Gelöst, mit Hilfe"), "warn"],
      revealed: [t("Aufgelöst"), "bad"],
    }[outcome];

    const positions = linePositions();

    explanation ??= game ? explainPly(game, puzzle.ply) : null;

    /** Spielt eine Zugfolge aus der Erklärung auf dem Brett ab. */
    const play = (playLine, title, color) => {
      explorer.exit(true);
      linePlayer.start(playLine, {
        title,
        color,
        last: playLine.fen === puzzle.fen ? puzzle.prev : puzzle.played,
      });
    };

    sideColumn.append(
      explorer.el,
      linePlayer.el,
      el(
        "div",
        { class: "card result " + heading[1] },
        el(
          "div",
          { class: "res-head" },
          el("h2", null, heading[0]),
          el(
            "div",
            { class: "row" },
            game
              ? el(
                  "a",
                  { class: "btn ghost", href: `#/partie/${encodeURIComponent(game.id)}?ply=${puzzle.ply}` },
                  t("Partie ansehen"),
                )
              : null,
            el(
              "button",
              { class: "btn", id: "next-puzzle", ...NEXT_KEY, onclick: nextPuzzle },
              t("Nächstes Puzzle ▸"),
            ),
          ),
        ),
        el(
          "div",
          { class: "solution" },
          t("Bester Zug: "),
          el("b", null, lineText(puzzle.fen, [puzzle.best], 1)),
        ),
        state.alt
          ? el(
              "p",
              { class: "muted small" },
              t`Dein Zug ${figurine(state.alt)} ist praktisch genauso gut und zählt als richtig.`,
            )
          : null,
        el(
          "div",
          { class: "mist-head" },
          el("span", { class: "bdg " + puzzle.sev }, SEVERITY_LABELS[puzzle.sev]),
          el("b", null, MISTAKE_CATEGORIES[puzzle.cat].label),
          el("span", { class: "muted small" }, t`In der Partie: ${lineText(puzzle.fen, [puzzle.played], 1)}`),
        ),
        explanation
          ? whyBox(explanation, { play, arrows: false, betterLine: false })
          : el("p", null, mistakeText(puzzle)),
        more(
          "zugfolge",
          t("Zugfolge durchspielen"),
          el("div", { class: "line" }, lineText(puzzle.fen, solutionMoves, 8)),
          el(
            "div",
            { class: "nav" },
            el(
              "button",
              {
                disabled: state.lineIdx === 0,
                onclick: () => {
                  state.lineIdx--;
                  explorer.exit(true);
                  linePlayer.exit(true);
                  draw();
                },
              },
              "◀",
            ),
            el(
              "button",
              {
                disabled: state.lineIdx >= positions.length - 1,
                onclick: () => {
                  state.lineIdx++;
                  explorer.exit(true);
                  linePlayer.exit(true);
                  draw();
                },
              },
              "▶",
            ),
          ),
          el(
            "p",
            { class: "muted small" },
            t(
              "Du kannst auch selbst weiterspielen: Zieh auf dem Brett für beide Seiten und Stockfish bewertet jede Stellung.",
            ),
          ),
        ),
        el(
          "p",
          { class: "muted small" },
          outcome === "revealed" ? t("Bleibt im Stapel, bis du den Zug selbst findest.") : solvedText(puzzle),
        ),
      ),
    );
  }

  /** Speichert das Ergebnis. Selbst gelöst heißt: Es kommt nach einer Woche noch einmal. */
  async function finish() {
    puzzle.repeatAt = nextRepeat(puzzle, isSolved(puzzle), !state.revealed);
    puzzle.tries++;
    puzzle.last = state.revealed ? "revealed" : state.hints || state.wrong ? "helped" : "clean";
    puzzle.lastAt = Date.now() / 1000;
    session.played++;

    if (!state.revealed) {
      puzzle.solved++;
      session.solved++;
      // Sonst käme es noch einmal, wenn man den Stapel verlässt und zurückkehrt
      session.puzzleId = null;
    }

    state.phase = "done";
    state.lineIdx = state.revealed ? 0 : 1;
    state.msg = null;
    if (!state.revealed) {
      setTimeout(sounds.good, 120);
    }
    draw();
    onDone();
    await savePuzzle(puzzle);
  }

  function reveal() {
    state.revealed = true;
    finish();
  }

  function nextPuzzle() {
    session.puzzleId = nextInPile(session.pileId, puzzle.id)?.id ?? null;
    rerender();
  }

  /**
   * Prüft den Zug. Weicht er von der Lösung ab, entscheidet Stockfish:
   * Bis 5 Prozentpunkte Gewinnchance Unterschied gelten als richtig.
   */
  async function onMove(move) {
    if (state.phase === "done") {
      if (explorer.active) {
        return explorer.push(move);
      }

      if (linePlayer.active) {
        const current = linePlayer.current();
        linePlayer.exit(true);
        return explorer.start(current.fen, { last: current.last, move });
      }

      const positions = linePositions();
      const position = positions[Math.min(state.lineIdx, positions.length - 1)];

      return explorer.start(position.fen, { last: position.last, move });
    }

    if (state.phase !== "solve") {
      return;
    }
    const uci = move.from + move.to + (move.promotion || "");
    const chess = new Chess(puzzle.fen);
    let played;

    try {
      played = chess.move(move);
    } catch {
      return;
    }

    if (uci === puzzle.best || chess.isCheckmate()) {
      return finish();
    }
    board.set(chess.fen(), { lastMove: uci });
    if (chess.isGameOver()) {
      return rejectMove(uci, played);
    }
    state.phase = "checking";
    state.msg = { cls: "info", text: t("Stockfish prüft deinen Zug …") };
    drawPanel();
    let isGood = false;

    try {
      const result = await trainerEngine().evaluate(chess.fen(), Math.max(12, store.settings.depth));

      if (isClosed) {
        return;
      }
      const opponentColor = puzzle.color === "w" ? "b" : "w";

      const evaluation =
        result.mate != null
          ? { m: result.mate * (opponentColor === "w" ? 1 : -1) }
          : { c: result.cp * (opponentColor === "w" ? 1 : -1) };

      const chanceUser = winPercent(evaluation, puzzle.color);
      const chanceBest = winPercent(puzzle.evB, puzzle.color);

      isGood =
        puzzle.evB.m != null && chanceBest === 100
          ? evaluation.m != null && chanceUser === 100 && Math.abs(evaluation.m) <= Math.abs(puzzle.evB.m) + 1
          : chanceBest - chanceUser <= 5;
    } catch {
      isGood = false;
    }

    if (!isClosed) {
      if (isGood) {
        state.alt = played.san;
        return finish();
      }
      rejectMove(uci, played);
    }
  }

  /** Falscher Zug: Hinweis zeigen und die Stellung zurücksetzen. */
  function rejectMove(uci, played) {
    state.wrong++;
    state.phase = "solve";
    sounds.bad();

    state.msg = {
      cls: "bad",
      text:
        uci === puzzle.played
          ? t`${figurine(played.san)} hast du auch in der Partie gespielt. Es gibt etwas Besseres, versuch es noch einmal.`
          : t`${figurine(played.san)} ist nicht der beste Zug. Versuch es noch einmal.`,
    };

    drawPanel();

    setTimeout(() => {
      if (!isClosed && state.phase === "solve") {
        draw();
      }
    }, 700);
  }

  /** Pfeiltasten: Lösung durchgehen. */
  const offKeys = onKeys((event) => {
    if (state.phase === "done") {
      if (explorer.active) {
        if (event.key === "ArrowLeft") {
          explorer.back();
        } else if (event.key === "Escape") {
          explorer.exit();
        }
        return;
      }

      if (linePlayer.active) {
        if (event.key === "ArrowLeft") {
          linePlayer.step(-1);
        } else if (event.key === "ArrowRight") {
          linePlayer.step(1);
        } else if (event.key === "Escape") {
          linePlayer.exit();
        }
        return;
      }

      if (event.key === "ArrowRight") {
        state.lineIdx = Math.min(state.lineIdx + 1, linePositions().length - 1);
        draw();
      } else if (event.key === "ArrowLeft") {
        state.lineIdx = Math.max(state.lineIdx - 1, 0);
        draw();
      }
    }
  });

  draw();

  return () => {
    isClosed = true;
    explorer.exit(true);
    linePlayer.exit(true);
    offKeys();
  };
}
