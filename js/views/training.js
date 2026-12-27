// training.js
//
// Verteilt die Adressen unter #/training. Die Puzzles aus eigenen Fehlern stehen in dieser Datei.

import { Chess } from "../vendor/chess.js";
import { el } from "../core/dom.js";
import { DAY, fmtDate } from "../core/util.js";
import { sounds } from "../core/sounds.js";
import { figurine, lineText, PIECE_NAME, winPercent } from "../analysis/notation.js";
import { MISTAKE_CATEGORIES, SEVERITY_LABELS } from "../analysis/mistakes.js";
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
import { renderList, renderTrainer } from "./missed-wins.js";
import { isClearPuzzle, logTraining } from "../training/daily-plan.js";
import { renderEndgames } from "./endgames.js";
import { renderTactics } from "./tactics.js";

const REVIEW_DAYS = [1, 3, 7, 16, 35, 90];
const NON_TACTICAL = new Set(["opening", "positional", "endgame"]);

const session = { cat: "tactics", currentId: null, sessionDone: 0, sessionClean: 0 };

/** Passt das Puzzle zum gewählten Filter? */
function matchesFilter(puzzle) {
  return isClearPuzzle(puzzle)
    ? session.cat === "all"
      ? true
      : session.cat === "tactics"
        ? !NON_TACTICAL.has(puzzle.cat)
        : puzzle.cat === session.cat
    : false;
}

/** Puzzles zum aktuellen Filter: fällig, neu und später. */
function sortedPuzzles() {
  const now = Date.now() / 1000;
  const puzzles = [...store.puzzles.values()].filter(matchesFilter);
  const due = puzzles.filter((puzzle) => puzzle.tries > 0 && puzzle.due <= now).sort((a, b) => a.due - b.due);
  const fresh = puzzles
    .filter((puzzle) => puzzle.tries === 0)
    .sort((a, b) => b.end - a.end || b.drop - a.drop);
  const later = puzzles
    .filter((puzzle) => puzzle.tries > 0 && puzzle.due > now)
    .sort((a, b) => a.due - b.due);

  return { list: puzzles, due, fresh, later };
}

/** Fällige zuerst, sonst zufällig eines der zwölf neuesten. */
function pickPuzzle(excludeId) {
  const { due, fresh } = sortedPuzzles();
  const nextDue = due.find((item) => item.id !== excludeId);
  if (nextDue) {
    return nextDue;
  }
  const candidates = fresh.filter((item) => item.id !== excludeId).slice(0, 12);

  return candidates.length ? candidates[Math.floor(Math.random() * candidates.length)] : null;
}

/** Verteilt auf die Übungen. „Eigene Fehler“ zeichnet diese Datei selbst. */
export function render(page, rerender, param, query) {
  const [tab, id] = (param || "").split("/");

  if (tab === "endspiele") {
    return renderEndgames(page, rerender, id, query);
  }
  if (tab === "puzzles") {
    return renderTactics(page, rerender, query);
  }
  if (tab === "siege") {
    return id ? renderTrainer(page, rerender, id) : renderList(page, rerender);
  }

  if (query.cat && (MISTAKE_CATEGORIES[query.cat] || query.cat === "all" || query.cat === "tactics")) {
    session.cat = query.cat;
    session.currentId = null;
    history.replaceState(null, "", "#/training/fehler");
  }

  if (query.p && store.puzzles.has(query.p) && isClearPuzzle(store.puzzles.get(query.p))) {
    session.currentId = query.p;
    session.cat = "all";
    history.replaceState(null, "", "#/training/fehler");
  }

  const { later } = sortedPuzzles();
  const counts = {};
  let uncheckedCount = 0;

  for (const puzzle of store.puzzles.values()) {
    if (puzzle.gap == null) {
      uncheckedCount++;
    }
    if (isClearPuzzle(puzzle)) {
      counts[puzzle.cat] = (counts[puzzle.cat] || 0) + 1;
    }
  }

  const select = el(
    "select",
    {
      onchange: (event) => {
        session.cat = event.target.value;
        session.currentId = null;
        rerender();
      },
    },
    el("option", { value: "tactics", selected: session.cat === "tactics" }, "Alle taktischen Fehler"),
    el("option", { value: "all", selected: session.cat === "all" }, "Alle Fehler"),
    Object.keys(MISTAKE_CATEGORIES)
      .filter((category) => counts[category])
      .map((category) =>
        el(
          "option",
          { value: category, selected: session.cat === category },
          `${MISTAKE_CATEGORIES[category].label} (${counts[category]})`,
        ),
      ),
  );

  page.append(el("div", { class: "head" }, el("h1", null, "Eigene Fehler"), select));

  let puzzle = session.currentId ? store.puzzles.get(session.currentId) : null;

  if (!puzzle || !matchesFilter(puzzle)) {
    puzzle = pickPuzzle(null);
  }

  if (puzzle) {
    session.currentId = puzzle.id;
    const facts = el("div");

    /** Zahlen unter dem Brett, ändern sich mit jeder gelösten Aufgabe. */
    const drawFacts = () => {
      const { list, due, fresh } = sortedPuzzles();
      facts.replaceChildren(
        factLine(
          ["heute gelöst", `${session.sessionClean} von ${session.sessionDone}`],
          ["zum Wiederholen", due.length],
          ["neu", fresh.length],
          ["sitzen schon", list.filter((entry) => entry.box >= 3).length],
        ),
      );
    };

    const cleanUp = renderPuzzle(page, puzzle, rerender, drawFacts);
    page.append(facts);
    drawFacts();
    return cleanUp;
  }

  page.append(
    el(
      "div",
      { class: "card center" },
      el(
        "h2",
        null,
        uncheckedCount
          ? "Puzzles werden vorbereitet …"
          : store.puzzles.size
            ? "Alles erledigt"
            : "Noch keine Puzzles",
      ),
      el(
        "p",
        { class: "muted" },
        uncheckedCount
          ? `Stockfish prüft gerade ${uncheckedCount} Stellungen darauf, ob es einen klar besten Zug gibt. Das dauert ein paar Minuten.`
          : store.puzzles.size
            ? later.length
              ? `Die nächste Wiederholung ist am ${fmtDate(later[0].due)} fällig. Neue Puzzles kommen mit neuen Partien.`
              : "Für dieses Thema gibt es gerade keine Puzzles."
            : "Sobald Stockfish Fehler in deinen Partien findet, entstehen daraus Puzzles.",
      ),
    ),
  );

  return uncheckedCount ? on("puzzles", rerender) : undefined;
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
  const explorer = createExplorer({ board, backLabel: "Zurück zur Lösung", onExit: () => draw() });
  const linePlayer = createLinePlayer({ board, onExit: () => draw() });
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
    const colorName = puzzle.color === "w" ? "Weiß" : "Schwarz";
    const origin = game
      ? `Aus deiner Partie gegen ${game.opp} vom ${fmtDate(game.end)}, Zug ${Math.floor(puzzle.ply / 2) + 1}`
      : "";

    if (state.phase !== "done") {
      const mover = chess.get(solution.from);

      sideColumn.append(
        el(
          "div",
          { class: "card" },
          turnHead(
            puzzle.color,
            `${colorName} am Zug`,
            `Hier hast du ${lineText(puzzle.fen, [puzzle.played], 1)} gespielt (roter Pfeil). Was ist besser?`,
            state.phase === "checking" ? "denkt" : state.msg?.cls === "bad" ? "oh" : "froh",
          ),
          el("p", { class: "muted small" }, origin),
          puzzle.tries
            ? el(
                "p",
                { class: "muted small" },
                `Wiederholung · bisher ${puzzle.solved} von ${puzzle.tries} Mal sauber gelöst`,
              )
            : null,
          state.msg ? el("div", { class: "msg " + state.msg.cls }, state.msg.text) : null,
          state.hints === 1
            ? el(
                "div",
                { class: "msg hintmsg" },
                `Hinweis: Zieh mit ${mover ? (mover.type === "q" ? "der Dame" : mover.type === "p" ? "dem Bauern" : "dem " + PIECE_NAME[mover.type]) : "der markierten Figur"} (markiert).`,
              )
            : null,
          state.hints >= 2
            ? el("div", { class: "msg hintmsg" }, "Hinweis: Figur und Zielfeld sind markiert.")
            : null,
          el(
            "div",
            { class: "row puzzle-btns" },
            el(
              "button",
              {
                class: "btn ghost",
                disabled: state.hints >= 2 || state.phase === "checking",
                onclick: () => {
                  state.hints++;
                  state.msg = null;
                  draw();
                },
              },
              state.hints === 0 ? "Hinweis geben" : "Noch ein Hinweis",
            ),
            el(
              "button",
              { class: "btn ghost", disabled: state.phase === "checking", onclick: reveal },
              "Lösen",
            ),
          ),
        ),
      );

      return;
    }

    const outcome = state.revealed ? "revealed" : state.hints || state.wrong ? "helped" : "clean";

    const heading = {
      clean: ["✓ Richtig!", "ok"],
      helped: ["Gelöst, mit Hilfe", "warn"],
      revealed: ["Aufgelöst", "bad"],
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
                  "Partie ansehen",
                )
              : null,
            el("button", { class: "btn", id: "next-puzzle", onclick: nextPuzzle }, "Nächstes Puzzle ▸"),
          ),
        ),
        el(
          "div",
          { class: "solution" },
          "Bester Zug: ",
          el("b", null, lineText(puzzle.fen, [puzzle.best], 1)),
        ),
        state.alt
          ? el(
              "p",
              { class: "muted small" },
              `Dein Zug ${figurine(state.alt)} ist praktisch genauso gut und zählt als richtig.`,
            )
          : null,
        el(
          "div",
          { class: "mist-head" },
          el("span", { class: "bdg " + puzzle.sev }, SEVERITY_LABELS[puzzle.sev]),
          el("b", null, MISTAKE_CATEGORIES[puzzle.cat].label),
          el("span", { class: "muted small" }, `In der Partie: ${lineText(puzzle.fen, [puzzle.played], 1)}`),
        ),
        explanation
          ? whyBox(explanation, { play, arrows: false, betterLine: false })
          : el("p", null, puzzle.text),
        more(
          "zugfolge",
          "Zugfolge durchspielen",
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
            "Du kannst auch selbst weiterspielen: Zieh auf dem Brett für beide Seiten und Stockfish bewertet jede Stellung.",
          ),
        ),
        el(
          "p",
          { class: "muted small" },
          outcome === "clean"
            ? puzzle.box <= 1
              ? "Kommt morgen wieder."
              : `Kommt in ${REVIEW_DAYS[puzzle.box - 1]} Tagen wieder.`
            : outcome === "helped"
              ? "Kommt morgen wieder."
              : "Zählt als nicht gelöst und kommt gleich noch einmal dran.",
        ),
      ),
    );
  }

  /** Speichert das Ergebnis und plant die Wiederholung. */
  async function finish() {
    const lastAt = Date.now() / 1000;
    const outcomeKind = state.revealed ? "revealed" : state.hints || state.wrong ? "helped" : "clean";
    const isReview = puzzle.tries > 0;

    puzzle.tries++;
    puzzle.last = outcomeKind;
    puzzle.lastAt = lastAt;

    if (outcomeKind === "clean") {
      puzzle.box = Math.min(puzzle.box + 1, REVIEW_DAYS.length);
      puzzle.solved++;
      puzzle.due = lastAt + REVIEW_DAYS[puzzle.box - 1] * DAY;
      session.sessionClean++;
    } else if (outcomeKind === "helped") {
      puzzle.due = lastAt + DAY;
    } else {
      puzzle.box = 0;
      puzzle.due = lastAt + 600;
    }

    session.sessionDone++;
    state.phase = "done";
    state.lineIdx = state.revealed ? 0 : 1;
    state.msg = null;
    if (!state.revealed) {
      setTimeout(sounds.good, 120);
    }
    draw();
    onDone();
    await savePuzzle(puzzle);

    if (!state.revealed) {
      await logTraining("fehler", puzzle.cat);
      if (isReview) {
        await logTraining("wdh");
      }
    }
  }

  function reveal() {
    state.revealed = true;
    finish();
  }

  function nextPuzzle() {
    const next = pickPuzzle(puzzle.id);
    session.currentId = next ? next.id : null;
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
    state.msg = { cls: "info", text: "Stockfish prüft deinen Zug …" };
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
          ? `${figurine(played.san)} hast du auch in der Partie gespielt. Es gibt etwas Besseres, versuch es noch einmal.`
          : `${figurine(played.san)} ist nicht der beste Zug. Versuch es noch einmal.`,
    };

    drawPanel();

    setTimeout(() => {
      if (!isClosed && state.phase === "solve") {
        draw();
      }
    }, 700);
  }

  /** Enter oder Leertaste: nächstes Puzzle. Pfeiltasten: Lösung durchgehen. */
  const onKey = (event) => {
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

      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        nextPuzzle();
      } else if (event.key === "ArrowRight") {
        state.lineIdx = Math.min(state.lineIdx + 1, linePositions().length - 1);
        draw();
      } else if (event.key === "ArrowLeft") {
        state.lineIdx = Math.max(state.lineIdx - 1, 0);
        draw();
      }
    }
  };

  window.addEventListener("keydown", onKey);
  draw();

  return () => {
    isClosed = true;
    explorer.exit(true);
    linePlayer.exit(true);
    window.removeEventListener("keydown", onKey);
  };
}
