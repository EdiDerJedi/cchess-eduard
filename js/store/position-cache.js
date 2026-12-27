// position-cache.js
//
// Merkt sich bewertete Stellungen aus den ersten Zügen, denn dort gleichen sich viele Partien.
// Übernommen wird ein Ergebnis nur bei genau derselben Stellung und derselben Rechnung, siehe keyOf().
// Der Speicher lebt nur, solange die App offen ist. Beim Start füllt er sich aus den fertigen Analysen.

import { movesOf } from "../analysis/game-analysis.js";
import { quickMoves } from "../analysis/quick-moves.js";
import { sleep } from "../core/util.js";

/** Nur bis zu diesem Zug merken. Danach wiederholt sich fast nichts mehr. */
const LAST_MOVE = 12;

let results = new Map();

/** Leert den Speicher, zum Beispiel für „Alles neu analysieren“. */
export const clearPositions = () => {
  results = new Map();
};

/**
 * Schlüssel einer Stellung: Version von Stockfish, Suchtiefe, Figuren, wer am Zug ist, Rochaderechte,
 * en passant und Halbzüge seit dem letzten Schlagen oder Bauernzug (50-Züge-Regel).
 * Nur die Zugnummer fehlt, sie ändert an der Bewertung nichts. null heißt: nicht merken.
 */
function keyOf(fen, kind, depth) {
  const parts = fen.split(" ");
  return +parts[5] > LAST_MOVE ? null : [kind, depth, ...parts.slice(0, 5)].join(" ");
}

/** Bewertet eine Stellung und nimmt dafür ein gemerktes Ergebnis, falls es eines gibt. */
export async function evaluateOnce(engine, fen, depth) {
  await engine.ready; // Erst jetzt steht fest, welche Version rechnet
  const key = keyOf(fen, engine.kind, depth);
  const known = key && results.get(key);

  if (known) {
    return known;
  }
  const result = await engine.evaluate(fen, depth);
  if (key) {
    results.set(key, result);
  }
  return result;
}

/** Übernimmt die Bewertungen aus einer gespeicherten Analyse. */
function learnFrom(game, analysis) {
  const moves = quickMoves(game.pgn, 2 * LAST_MOVE) || movesOf(game);

  for (const [index, evaluation] of analysis.ev.entries()) {
    const fen = index ? moves[index - 1]?.after : moves[0]?.before;
    const key = fen && keyOf(fen, analysis.sf, analysis.depth);

    if (!key) {
      break;
    }
    // Ohne besten Zug ist es Matt oder Remis, das hat nicht Stockfish bewertet
    if (!evaluation.b || !evaluation.pv || results.has(key)) {
      continue;
    }

    // Gespeichert ist aus Sicht von Weiß, Stockfish antwortet aus Sicht der Seite am Zug
    const sign = fen.split(" ")[1] === "w" ? 1 : -1;
    results.set(key, {
      cp: evaluation.m == null ? evaluation.c * sign : undefined,
      mate: evaluation.m == null ? undefined : evaluation.m * sign,
      best: evaluation.b,
      pv: evaluation.pv.split(" "),
    });
  }
}

/** So lange am Stück rechnen (ms), dann kommt die Seite dran, damit sie nicht ruckelt. */
const WORK_MS = 8;

/** Füllt den Speicher aus fertigen Analysen. */
export async function learnPositions(pairs) {
  const target = results;
  let startedAt = performance.now();

  for (const [game, analysis] of pairs) {
    if (results !== target) {
      return; // Inzwischen geleert
    }
    if (analysis.sf && !analysis.skipped) {
      try {
        learnFrom(game, analysis);
      } catch (error) {
        console.warn("Analyse nicht lesbar", game.url, error);
      }
      if (performance.now() - startedAt > WORK_MS) {
        await sleep(0);
        startedAt = performance.now();
      }
    }
  }
}
