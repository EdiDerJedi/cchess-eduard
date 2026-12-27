// missed-wins.js
//
// Findet Partien mit klarer Gewinnstellung, die nicht gewonnen wurden.

import { dbPut } from "../core/database.js";
import { winPercent } from "../analysis/notation.js";
import { movesOf } from "../analysis/game-analysis.js";
import { emit, store } from "../store/state.js";

const positionCache = new Map();

/** Die letzte Stellung mit mindestens 90 % Gewinnchance. */
export function winningPosition(game, analysis) {
  if (positionCache.get(game.id)?.a === analysis) {
    return positionCache.get(game.id).out;
  }
  let out = null;
  const parity = game.color === "w" ? 0 : 1;

  for (let ply = analysis.ev.length - 2; ply >= 0; ply--) {
    if (ply % 2 === parity && !(winPercent(analysis.ev[ply], game.color) < 90)) {
      try {
        const move = movesOf(game)[ply];
        out = { ply, fen: move.before, prev: null, ev: analysis.ev[ply] };
        const previousMove = movesOf(game)[ply - 1];
        if (previousMove) {
          out.prev = previousMove.from + previousMove.to;
        }
      } catch {}
      break;
    }
  }

  positionCache.set(game.id, { a: analysis, out });

  return out;
}

/** Nicht gewonnene Partien, in denen man am Zug war und mindestens 90 % Gewinnchance hatte. */
export function missedWins() {
  const wins = [];

  for (const game of store.games) {
    if (game.result === "win") {
      continue;
    }
    const analysis = store.analysis.get(game.id);

    if (analysis && !analysis.skipped && analysis.ev?.length) {
      if (
        analysis.ev.some(
          (evaluation, index) =>
            index % 2 === (game.color === "w" ? 0 : 1) &&
            index < analysis.ev.length - 1 &&
            winPercent(evaluation, game.color) >= 90,
        )
      ) {
        wins.push(game);
      }
    }
  }

  return wins;
}

export const winProgress = (id) => {
  return (store.wins ||= {})[id] || { tries: 0, won: 0, clean: 0 };
};

/** Speichert, wie oft die Stellung geübt und gewonnen wurde. */
export async function saveWinProgress(id, progress) {
  (store.wins ||= {})[id] = progress;
  await dbPut("meta", { id: "wins", value: store.wins });
  emit("puzzles");
}
