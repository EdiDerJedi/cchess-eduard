// peer-stats.js
//
// Kennzahlen einer Partie für den Vergleich mit ähnlich starken Spielern.

import { winPercent } from "./notation.js";
import { findMistakes, parseClocks } from "./mistakes.js";
import { accuracyFromLoss, phaseBounds } from "./grades.js";
import { endgameType } from "./endgame-types.js";

/**
 * Kennzahlen eines Spielers in einer Partie. Kurze Schlüssel, weil sie für jede Partie gespeichert werden:
 * z = [Züge, Summe der Genauigkeit] für Eröffnung, Mittelspiel und Endspiel hintereinander
 * b = [Züge ab Zug 6, davon der beste Zug]
 * o = [Fehler des Gegners, davon ausgenutzt]
 * x = 1, wenn die Stellung einmal klar gewonnen war
 * f = Anzahl je Fehlerart, p = Patzer, r = Ergebnis (1, 0.5 oder 0)
 */
function playerStats(moves, analysis, color, mistakes, result, bounds = phaseBounds(moves)) {
  const evals = analysis.ev;
  const plyCount = Math.min(moves.length, evals.length - 1);
  const chanceAt = (ply) => winPercent(evals[ply], color);
  const zones = [0, 0, 0, 0, 0, 0];
  const bestStats = [0, 0];
  const chanceStats = [0, 0];
  const mistakeCounts = {};
  let hadWinningPosition = 0;

  for (let i = 0; i < plyCount; i++) {
    const move = moves[i];

    if (move.color !== color) {
      continue;
    }
    const chanceBefore = chanceAt(i);
    const chanceAfter = chanceAt(i + 1);
    const zone = i < bounds.mid ? 0 : i < bounds.end ? 2 : 4;

    // Genauigkeit zählt nur, solange die Partie offen ist
    if (chanceBefore > 10 && chanceBefore < 90) {
      zones[zone]++;
      zones[zone + 1] += accuracyFromLoss(Math.max(0, chanceBefore - chanceAfter));
    }

    if (i >= 10) {
      bestStats[0]++;
      if (move.from + move.to + (move.promotion || "") === evals[i].b) {
        bestStats[1]++;
      }
    }

    if (i > 0) {
      // Geschenk des Gegners. Ausgenutzt heißt: Mindestens die Hälfte davon blieb erhalten
      const gift = chanceBefore - chanceAt(i - 1);
      if (gift >= 10) {
        chanceStats[0]++;
        if (chanceAfter >= chanceBefore - gift / 2) {
          chanceStats[1]++;
        }
      }
    }

    if (chanceAfter >= 90) {
      hadWinningPosition = 1;
    }
  }

  for (const mistake of mistakes) {
    mistakeCounts[mistake.cat] = (mistakeCounts[mistake.cat] || 0) + 1;
  }

  return {
    z: zones.map((zone) => Math.round(zone)),
    b: bestStats,
    o: chanceStats,
    x: hadWinningPosition,
    f: mistakeCounts,
    p: mistakes.filter((mistake) => mistake.sev === "blunder").length,
    r: result === "win" ? 1 : result === "draw" ? 0.5 : 0,
  };
}

/** Fehler des Gegners, gesucht mit denselben Regeln wie die eigenen. */
function opponentMistakes(game, moves, analysis, color) {
  const evals = analysis.ev.map((evaluation) => ({
    ...evaluation,
    pv: Array.isArray(evaluation.pv) ? evaluation.pv : evaluation.pv ? evaluation.pv.split(" ") : undefined,
  }));
  return findMistakes({ ...game, color }, moves, evals, parseClocks(game.pgn));
}

/** Endspiele der Partie und was sie an Gewinnchance gekostet haben. */
function endgameSegments(moves, analysis, color, bounds) {
  const evals = analysis.ev;
  const plyCount = Math.min(moves.length, evals.length - 1);
  const segments = [];
  let segment = null;

  /** Übernimmt ein Endspiel, wenn es mindestens 6 Halbzüge dauerte. */
  const closeSegment = () => {
    if (segment && segment.n >= 6) {
      segments.push([
        segment.name,
        segment.lesson,
        segment.side,
        Math.round(segment.from),
        Math.round(segment.loss),
      ]);
    }
  };

  for (let i = bounds.end; i < plyCount; i++) {
    const endgame = endgameType(moves[i].before, color);

    if (!endgame || !segment || endgame.name !== segment.name || endgame.side !== segment.side) {
      closeSegment();
      segment = endgame && { ...endgame, n: 0, loss: 0, from: winPercent(evals[i], color) };
    }

    if (segment) {
      segment.n++;
      if (moves[i].color === color) {
        segment.loss += Math.max(0, winPercent(evals[i], color) - winPercent(evals[i + 1], color));
      }
    }
  }

  closeSegment();

  return segments;
}

export const COMPARE_VERSION = 1;

const OPPOSITE_RESULT = { win: "loss", loss: "win", draw: "draw" };

/** Kennzahlen für beide Spieler. */
export function compareGame(game, moves, analysis) {
  const bounds = phaseBounds(moves);
  const color = game.color === "w" ? "b" : "w";

  return {
    v: COMPARE_VERSION,
    me: playerStats(moves, analysis, game.color, analysis.mistakes, game.result, bounds),
    op: playerStats(
      moves,
      analysis,
      color,
      opponentMistakes(game, moves, analysis, color),
      OPPOSITE_RESULT[game.result],
      bounds,
    ),
    e: endgameSegments(moves, analysis, game.color, bounds),
  };
}
