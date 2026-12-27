// game-analysis.js
//
// Analysiert eine ganze Partie mit Stockfish und macht aus Fehlern Puzzles.

import { Chess } from "../vendor/chess.js";
import { findMistakes, parseClocks } from "./mistakes.js";
import { quickMoves } from "./quick-moves.js";

/** Wird erhöht, wenn alte Analysen nicht mehr passen und neu gerechnet werden sollen. */
export const ANALYSIS_VERSION = 1;

/** Alle Züge einer Partie, mit Stellung davor und danach. */
export function movesOf(game) {
  const moves = quickMoves(game.pgn);
  if (moves) {
    return moves;
  }
  const chess = new Chess();
  chess.loadPgn(game.pgn);
  return chess.history({ verbose: true });
}

/** Stockfish bewertet aus Sicht der Seite am Zug, gespeichert wird aus Sicht von Weiß. */
function toEval(result, turn) {
  const sign = turn === "w" ? 1 : -1;
  const evaluation = result.mate != null ? { m: result.mate * sign } : { c: result.cp * sign };
  evaluation.b = result.best;
  evaluation.pv = result.pv;

  return evaluation;
}

/** Bewertung bei Matt, Patt oder Remis, sonst null. */
function finalEval(fen) {
  const chess = new Chess(fen);
  if (chess.isCheckmate()) {
    return { m: 0, w: chess.turn() === "w" ? "b" : "w" };
  }
  return chess.isStalemate() ? { c: 0, stale: true } : chess.isDraw() ? { c: 0 } : null;
}

/** Bewertet jede Stellung, von hinten nach vorn, und sucht dann die Fehler. */
export async function analyzeGame(game, evaluate, depth, isCancelled) {
  const moves = movesOf(game);

  if (moves.length < 6) {
    return { id: game.id, v: ANALYSIS_VERSION, depth, skipped: true, ev: [], mistakes: [] };
  }
  const fens = [moves[0].before, ...moves.map((move) => move.after)];
  const evals = new Array(fens.length);

  for (let i = fens.length - 1; i >= 0; i--) {
    if (isCancelled?.()) {
      return null;
    }
    const terminal = i === fens.length - 1 ? finalEval(fens[i]) : null;
    evals[i] = terminal || toEval(await evaluate(fens[i]), fens[i].split(" ")[1]);
  }

  const mistakes = findMistakes(game, moves, evals, parseClocks(game.pgn));

  return {
    id: game.id,
    v: ANALYSIS_VERSION,
    depth,
    end: game.end,
    color: game.color,
    n: moves.length,
    ev: evals.map((item) => ({ ...item, pv: item.pv ? item.pv.join(" ") : undefined })),
    mistakes,
  };
}

/** Beste Zugfolge als Liste. */
export const pvList = (evaluation) => (evaluation && evaluation.pv ? evaluation.pv.split(" ") : []);

/** Ein Puzzle je Fehler, mit Lernstand für die Wiederholung. */
export function puzzlesFromMistakes(game, analysis, moves) {
  return analysis.mistakes.map((mistake) => ({
    id: game.id + ":" + mistake.ply,
    gameId: game.id,
    ply: mistake.ply,
    end: game.end,
    fen: moves[mistake.ply].before,
    color: game.color,
    prev: mistake.ply > 0 ? moves[mistake.ply - 1].from + moves[mistake.ply - 1].to : null,
    best: mistake.best,
    pv: pvList(analysis.ev[mistake.ply]).join(" "),
    played: mistake.played,
    cat: mistake.cat,
    sev: mistake.sev,
    text: mistake.text,
    drop: mistake.drop,
    evB: compactEval(analysis.ev[mistake.ply]),
    evA: compactEval(analysis.ev[mistake.ply + 1]),
    box: 0,
    due: 0,
    tries: 0,
    solved: 0,
    last: null,
  }));
}

const compactEval = (evaluation) =>
  evaluation.m != null ? { m: evaluation.m, w: evaluation.w } : { c: evaluation.c, stale: evaluation.stale };
