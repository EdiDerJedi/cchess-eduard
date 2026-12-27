// course-compare.js
//
// Vergleicht eine Partie mit den Eröffnungskursen: Wie lange lief sie nach Kurs, und wer ist zuerst abgewichen?
//
// Verglichen werden Stellungen, nicht Zugfolgen. Wer auf anderem Weg in eine Kursstellung kommt, ist wieder im Kurs.

import { Chess } from "../vendor/chess.js";
import { winLoss } from "../analysis/grades.js";
import { quickMoves } from "../analysis/quick-moves.js";
import { store } from "../store/state.js";
import { courses } from "./opening-courses.js";

/** Figuren, Seite am Zug und Rochaderechte. */
const positionKey = (fen) => fen.split(" ").slice(0, 3).join(" ");

let indexCache = null;

/** Je Kurs alle Stellungen: welche Varianten gehen dort wie weiter, und endet dort eine? */
function courseIndex() {
  indexCache ??= courses().map((course) => {
    const positions = new Map();

    const entry = (fen) => {
      const key = positionKey(fen);
      if (!positions.has(key)) {
        positions.set(key, { next: [], isEnd: false });
      }
      return positions.get(key);
    };

    for (const line of course.lines) {
      for (const step of line.steps) {
        entry(step.before).next.push({ line, step });
      }
      entry(line.steps.at(-1).after).isEnd = true;
    }

    return { course, positions, maxPlies: Math.max(...course.lines.map((line) => line.steps.length)) };
  });
  return indexCache;
}

/** So viele Halbzüge ansehen: der längste Kurs, etwas Luft für Umwege und die Antwort nach einer Abweichung. */
const pliesToCheck = () => Math.max(...courseIndex().map((item) => item.maxPlies)) + 4;

/** Die ersten Züge einer Partie. Das ganze PGN zu lesen wäre für die Partienliste zu langsam. */
function firstMoves(game) {
  const quick = quickMoves(game.pgn, pliesToCheck());
  if (quick) {
    return quick;
  }

  const sans = game.pgn
    .replace(/^\s*\[.*\]\s*$/gm, " ")
    .replace(/\{[^}]*\}/g, " ")
    .replace(/\d+\.+/g, " ")
    .split(/\s+/)
    .filter((part) => part && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(part))
    .slice(0, pliesToCheck());

  const chess = new Chess();
  return sans.map((san) => chess.move(san));
}

const matchCache = new WeakMap();

/**
 * Der Kurs, dem die Partie am längsten folgt, oder null. Hängt nur von den Zügen ab.
 * Kurse können in dieselbe Stellung münden. Dann zählt der, in dem mehr Züge der Partie vorkommen.
 */
function findMatch(game) {
  if (matchCache.has(game)) {
    return matchCache.get(game);
  }
  let match = null;

  try {
    const moves = firstMoves(game);

    for (const { course, positions } of courseIndex()) {
      if (course.side !== game.color) {
        continue;
      }
      const onCourse = moves.map((move) => positions.has(positionKey(move.after)));
      const reached = onCourse.lastIndexOf(true) + 1;
      const hits = onCourse.filter(Boolean).length;
      const isBetter = reached > (match?.reached ?? 0) || (reached === match?.reached && hits > match.hits);

      // Erst wenn beide einmal gezogen haben, steht die Eröffnung fest
      if (reached >= 2 && isBetter) {
        match = {
          course,
          moves,
          onCourse,
          reached,
          hits,
          position: positions.get(positionKey(moves[reached - 1].after)),
        };
      }
    }
  } catch {} // Unlesbares PGN: kein Vergleich

  matchCache.set(game, match);

  return match;
}

const isLearned = (line) => {
  const progress = store.openings[line.key];
  return !!progress && (progress.learned || progress.runs > 0);
};

/** Einstufung eines eigenen Zugs: good, inaccuracy oder mistake. null, solange die Analyse fehlt. */
function rateMove(game, ply) {
  const evals = store.analysis.get(game.id)?.ev;
  if (!evals?.[ply] || !evals[ply + 1]) {
    return null;
  }
  const loss = winLoss(evals, ply);
  return loss >= 10 ? "mistake" : loss >= 5 ? "inaccuracy" : "good";
}

/**
 * Vergleicht eine Partie mit den Kursen.
 *
 * kind:
 *   none       kein Kurs passt
 *   unlearned  ein Kurs passt, aber daraus ist noch keine Variante gelernt
 *   me         man selbst ist abgewichen, rating = Einstufung des eigenen Zugs
 *   opponent   der Gegner ist abgewichen, rating = Einstufung der eigenen Antwort
 *   end        der Kurs wurde bis zum Ende gespielt
 *   over       die Partie war vorbei, bevor jemand abwich
 *
 * ply = Halbzug der Abweichung, onCourse[ply] = Halbzug führt in eine Kursstellung,
 * ownMoves = eigene Züge bis zur Abweichung, expected = Kurszüge an dieser Stelle, line = Variante zum Üben.
 */
export function compareWithCourse(game) {
  const match = findMatch(game);
  if (!match) {
    return { kind: "none" };
  }
  const { course, moves, onCourse, reached, position } = match;

  if (!course.lines.some(isLearned)) {
    return { kind: "unlearned", course };
  }
  const ownMoves = moves.slice(0, reached).filter((move) => move.color === game.color).length;
  const result = { course, onCourse, ply: reached, ownMoves, expected: [], line: null, rating: null };

  if (position.isEnd) {
    return { ...result, kind: "end" };
  }

  if (reached >= moves.length) {
    return { ...result, kind: "over" };
  }

  // Gelernte Varianten gehen vor, sonst stünden hier Züge, die man noch nie gesehen hat
  const learned = position.next.filter(({ line }) => isLearned(line));
  const next = learned.length ? learned : position.next;
  result.played = moves[reached].san;
  result.expected = [...new Set(next.map(({ step }) => step.san))];

  if (moves[reached].color === game.color) {
    return {
      ...result,
      kind: "me",
      line: next[0].line,
      isLineLearned: learned.length > 0,
      rating: rateMove(game, reached),
    };
  }

  return {
    ...result,
    kind: "opponent",
    reply: moves[reached + 1]?.san ?? null,
    rating: moves[reached + 1] ? rateMove(game, reached + 1) : null,
  };
}
