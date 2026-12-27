// opening-mistakes.js
//
// Findet Stellungen aus der Eröffnung, in denen immer wieder derselbe Fehler passiert.

import { Chess } from "../vendor/chess.js";
import { DAY } from "../core/util.js";
import { quickMoves } from "../analysis/quick-moves.js";
import { store } from "../store/state.js";

const OPENING_PLIES = 24;
const positionsCache = new Map();

const positionKey = (fen) => fen.split(" ").slice(0, 3).join(" ");

/** Kurze Kennung aus einem Text. */
function hashText(text) {
  let hash = 5381;
  for (let i = 0; i < text.length; i++) {
    hash = ((hash * 33) ^ text.charCodeAt(i)) >>> 0;
  }
  return hash.toString(36);
}

/** Die ersten zwölf Züge. Ist einer unlesbar, nur die Züge davor. */
function openingMoves(game) {
  const quick = quickMoves(game.pgn, OPENING_PLIES);
  if (quick) {
    return quick;
  }
  const moves = [];

  try {
    const sans = game.pgn
      .slice(game.pgn.indexOf("\n\n") + 2)
      .replace(/\{[^}]*\}/g, " ")
      .split(/\s+/)
      .filter((part) => part && !/^\d+\.+$/.test(part) && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(part))
      .slice(0, OPENING_PLIES);

    const chess = new Chess();
    for (const san of sans) {
      moves.push(chess.move(san));
    }
  } catch {}

  return moves;
}

/** Stellungen der ersten zwölf Züge, in denen man selbst am Zug war. */
function openingPositions(game) {
  let positions = positionsCache.get(game.id);
  if (positions) {
    return positions;
  }
  const moves = openingMoves(game);
  const sans = moves.map((move) => move.san);
  positions = [];

  for (const [ply, move] of moves.entries()) {
    if (move.color === game.color) {
      positions.push({
        ply,
        fen: move.before,
        key: positionKey(move.before),
        uci: move.from + move.to + (move.promotion || ""),
        line: sans.slice(0, ply),
      });
    }
  }

  positionsCache.set(game.id, positions);

  return positions;
}

let mistakesCache = null;
let mistakesCacheRev = -1;

/** Alle Eröffnungsfehler, nach Stellung zusammengefasst, häufigste zuerst. */
export function openingMistakes() {
  if (mistakesCache && mistakesCacheRev === store.rev) {
    return mistakesCache;
  }
  const groups = new Map();

  for (const game of store.games) {
    const analysis = store.analysis.get(game.id);
    if (!analysis || analysis.skipped || !analysis.ev?.length) {
      continue;
    }

    const mistakesByPly = new Map(
      analysis.mistakes
        .filter((mistake) => mistake.ply < OPENING_PLIES)
        .map((mistake) => [mistake.ply, mistake]),
    );

    for (const position of openingPositions(game)) {
      const mistake = mistakesByPly.get(position.ply);
      let entry = groups.get(position.key);

      if (!entry) {
        if (mistake) {
          groups.set(position.key, (entry = { reached: 0, occ: [] }));
        } else {
          groups.set(position.key, (entry = { reached: 0, occ: [], pending: true }));
        }
      }

      entry.reached++;
      entry.occ.push({ end: game.end, bad: !!mistake });

      if (mistake) {
        if (!entry.wrong) {
          Object.assign(entry, {
            pending: false,
            key: position.key,
            id: hashText(position.key),
            fen: position.fen,
            color: game.color,
            wrong: 0,
            drop: 0,
            wrongMoves: {},
            bestMoves: {},
            results: { win: 0, draw: 0, loss: 0 },
            samples: [],
          });
        }

        entry.wrong++;
        entry.drop += mistake.drop;
        entry.wrongMoves[mistake.played] = (entry.wrongMoves[mistake.played] || 0) + 1;
        entry.bestMoves[mistake.best] = (entry.bestMoves[mistake.best] || 0) + 1;
        entry.results[game.result]++;

        entry.samples.push({
          g: game,
          m: mistake,
          line: position.line,
          pv: analysis.ev[position.ply]?.pv ? analysis.ev[position.ply].pv.split(" ") : [mistake.best],
        });
      }
    }
  }

  const mostFrequent = (counts) => Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];

  mistakesCache = [...groups.values()]
    .filter((group) => group.wrong)
    .map((group) => {
      const best = mostFrequent(group.bestMoves);
      const sample = group.samples.find((sample) => sample.m.best === best) || group.samples[0];
      group.occ.sort((a, b) => a.end - b.end);

      return {
        ...group,
        best,
        played: mostFrequent(group.wrongMoves),
        sample,
        winrate: (100 * group.results.win) / group.wrong,
      };
    })
    .sort((a, b) => b.wrong - a.wrong || b.drop - a.drop);

  mistakesCacheRev = store.rev;

  return mistakesCache;
}

/** Lernstand einer Stellung: solvedAt = zuletzt selbst gelöst, runs = Durchgänge. */
export const fixProgress = (id) => store.opfix[id] || { runs: 0 };

// Bis Dezember 2026 gab es Wiederholungen nach festen Abständen. Daraus lässt sich ablesen, wann gelöst wurde
const OLD_REVIEW_DAYS = [1, 3, 7, 16, 35];

const solvedAt = ({ solvedAt, level, due }) =>
  solvedAt || (level > 0 ? due - OLD_REVIEW_DAYS[level - 1] * DAY : 0);

/** Selbst gelöst, und seitdem ist der Fehler in keiner Partie mehr passiert. */
export function isFixed(mistake) {
  const time = solvedAt(fixProgress(mistake.id));
  return time > 0 && !mistake.occ.some((occurrence) => occurrence.bad && occurrence.end > time);
}
