// grades.js
//
// Bewertung einzelner Züge (brillant bis Patzer), Genauigkeit und geschätzte Spielstärke.
// Das sind eigene Schätzungen, sie weichen von chess.com ab.

import { t } from "../core/i18n.js";
import { Chess } from "../vendor/chess.js";
import { PIECE_VALUE, winPercent } from "./notation.js";

/** Name, Zeichen und Farbe jeder Bewertung. */
export const GRADES = {
  brilliant: { label: t("Brillant"), sym: "!!" },
  great: { label: t("Großartig"), sym: "!" },
  best: { label: t("Bester Zug"), sym: "★" },
  excellent: { label: t("Ausgezeichnet"), sym: "👍" },
  good: { label: t("Gut"), sym: "✓" },
  book: { label: t("Theorie"), sym: "📖" },
  inaccuracy: { label: t("Ungenauigkeit"), sym: "?!" },
  mistake: { label: t("Fehler##Einzahl"), sym: "?" },
  miss: { label: t("Verpasste Chance"), sym: "✗" },
  blunder: { label: t("Patzer"), sym: "??" },
};

export const GRADE_KEYS = Object.keys(GRADES);

/** Diese Bewertungen bekommen in der Zugliste ein Symbol. */
export const MARKED_GRADES = new Set(["brilliant", "great", "inaccuracy", "mistake", "miss", "blunder"]);

/** So viele Prozentpunkte muss der zweitbeste Zug schlechter sein, damit ein Zug „großartig“ heißt. */
const GREAT_GAP = 12;

const colorAtPly = (ply) => (ply % 2 === 0 ? "w" : "b");

/** Wie viel Gewinnchance ein Zug gekostet hat. */
export const winLoss = (evals, ply) =>
  Math.max(0, winPercent(evals[ply], colorAtPly(ply)) - winPercent(evals[ply + 1], colorAtPly(ply)));

/** Genauigkeit eines Zugs (0 bis 100) aus dem Verlust an Gewinnchance. */
export const accuracyFromLoss = (loss) =>
  Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * loss) - 3.1669));

/** Mittel aus arithmetischem und harmonischem Mittel, damit grobe Fehler stärker zählen. */
function averageAccuracy(values) {
  if (!values.length) {
    return null;
  }
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const harmonic = values.length / values.reduce((sum, value) => sum + 1 / Math.max(value, 1), 0);
  return (mean + harmonic) / 2;
}

/** Genauigkeit in einem Abschnitt der Partie. */
export function accuracyRange(analysis, color, from, to) {
  const values = [];

  for (let ply = Math.max(0, from); ply < Math.min(to, analysis.ev.length - 1); ply++) {
    if (colorAtPly(ply) === color) {
      values.push(accuracyFromLoss(winLoss(analysis.ev, ply)));
    }
  }

  return averageAccuracy(values);
}

/** Halbzüge, ab denen Mittelspiel und Endspiel beginnen. */
export function phaseBounds(moves) {
  const moveCount = moves.length;
  let end = moveCount;

  for (let i = 0; i < moveCount; i++) {
    let pieceCount = 0;

    for (const item of moves[i].before.split(" ")[0]) {
      if ("nbrq".includes(item.toLowerCase())) {
        pieceCount++;
      }
    }

    if (pieceCount <= 6) {
      end = i;
      break;
    }
  }

  return { mid: Math.min(20, end, moveCount), end };
}

/** Genauigkeit über die ganze Partie. */
export function gameAccuracy(analysis, color) {
  if (!analysis || analysis.skipped || !analysis.ev?.length) {
    return null;
  }
  const cacheKey = "_acc" + color;

  if (analysis[cacheKey] != null) {
    return analysis[cacheKey];
  }
  const values = [];

  for (let ply = 0; ply < analysis.ev.length - 1; ply++) {
    if (colorAtPly(ply) === color) {
      values.push(accuracyFromLoss(winLoss(analysis.ev, ply)));
    }
  }

  if (!values.length) {
    return null;
  }
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const harmonic = values.length / values.reduce((sum, value) => sum + 1 / Math.max(value, 1), 0);

  Object.defineProperty(analysis, cacheKey, {
    value: (mean + harmonic) / 2,
    enumerable: false,
    writable: true,
  });

  return analysis[cacheKey];
}

const RATING_TABLE = [
  [20, 100],
  [40, 250],
  [50, 400],
  [60, 650],
  [70, 950],
  [75, 1150],
  [80, 1400],
  [85, 1700],
  [90, 2050],
  [95, 2500],
  [100, 3200],
];

/** Geschätzte Spielstärke: Wert aus der Genauigkeit, gemittelt mit der echten Wertung. */
export function estimateRating(accuracy, rating) {
  if (accuracy == null) {
    return null;
  }
  const estimate = ratingFromAccuracy(accuracy);
  return Math.round((rating ? (estimate + rating) / 2 : estimate) / 50) * 50;
}

/** Liest RATING_TABLE ab und rechnet zwischen zwei Einträgen linear. */
function ratingFromAccuracy(accuracy) {
  if (accuracy <= RATING_TABLE[0][0]) {
    return RATING_TABLE[0][1];
  }

  for (let i = 1; i < RATING_TABLE.length; i++) {
    const [lowAccuracy, lowRating] = RATING_TABLE[i - 1];
    const [highAccuracy, highRating] = RATING_TABLE[i];
    if (accuracy <= highAccuracy) {
      return lowRating + ((accuracy - lowAccuracy) / (highAccuracy - lowAccuracy)) * (highRating - lowRating);
    }
  }

  return 3200;
}

/** Angegriffene Figuren, die nicht ausreichend gedeckt sind. */
function hangingPieces(chess, color) {
  const enemy = color === "w" ? "b" : "w";
  const hanging = new Map();

  for (const row of chess.board()) {
    for (const piece of row) {
      if (!piece || piece.color !== color || piece.type === "p" || piece.type === "k") {
        continue;
      }
      const attackers = chess.attackers(piece.square, enemy);
      if (!attackers.length) {
        continue;
      }

      if (
        Math.min(...attackers.map((attacker) => PIECE_VALUE[chess.get(attacker).type] || 99)) <
          PIECE_VALUE[piece.type] ||
        !chess.attackers(piece.square, color).length
      ) {
        hanging.set(piece.square, piece.type);
      }
    }
  }

  return hanging;
}

/** Was bringt ein Schlagabtausch auf diesem Feld der Seite am Zug? */
function exchangeGain(chess, square, depth = 0) {
  const captures = chess
    .moves({ verbose: true })
    .filter((item) => item.to === square && item.captured)
    .sort(
      (a, b) => PIECE_VALUE[a.piece] - PIECE_VALUE[b.piece] || (b.promotion === "q") - (a.promotion === "q"),
    );

  if (!captures.length || depth > 8) {
    return 0;
  }
  const capture = captures[0];
  const promotionGain = capture.promotion ? PIECE_VALUE[capture.promotion] - 1 : 0;

  chess.move(capture);
  const gain = PIECE_VALUE[capture.captured] + promotionGain - exchangeGain(chess, square, depth + 1);

  chess.undo();

  return Math.max(0, gain);
}

/** Welche Figur wird mit diesem Zug geopfert? null, wenn keine. */
export function findSacrifice(move) {
  try {
    const chess = new Chess(move.before);
    const position = new Chess(move.after);
    const hanging = hangingPieces(chess, move.color);
    const hangingAfter = hangingPieces(position, move.color);

    // Was der Zug selbst einbringt, zählt gegen das Opfer
    const alreadyWon =
      (move.captured ? PIECE_VALUE[move.captured] : 0) +
      (move.promotion ? PIECE_VALUE[move.promotion] - 1 : 0);
    let piece = null;

    for (const [square, type] of hangingAfter) {
      // Hing die Figur schon vorher, ist sie kein neues Opfer
      if (square !== move.to && hanging.has(square)) {
        continue;
      }

      const captures = position
        .moves({ verbose: true })
        .filter((item) => item.to === square && item.captured)
        .sort(
          (a, b) =>
            PIECE_VALUE[a.piece] - PIECE_VALUE[b.piece] || (b.promotion === "q") - (a.promotion === "q"),
        );

      if (!captures.length) {
        continue;
      }
      const gain = exchangeGain(position, square);

      // Das Opfer muss mindestens zwei Bauern wert sein
      if (!(gain - alreadyWon < 2)) {
        if (!piece || gain > piece.lost) {
          piece = {
            sq: square,
            type,
            lost: gain,
            cap: captures[0].from + captures[0].to + (captures[0].promotion || ""),
          };
        }
      }
    }

    return piece ? { sq: piece.sq, type: piece.type, cap: piece.cap } : null;
  } catch {
    return null;
  }
}

const brilliantLimit = (analysis) => (analysis.sf === "voll" ? 98 : 97);

/** Opfer, die zugleich der beste Zug waren. */
export function findBrilliants(moves, analysis, color, known = []) {
  const found = [];

  for (let ply = 0; ply < moves.length; ply++) {
    const move = moves[ply];
    const evals = analysis.ev;

    if (move.color !== color || !evals[ply] || !evals[ply + 1] || ply < 6) {
      continue;
    }
    const chanceBefore = winPercent(evals[ply], color);
    const chanceAfter = winPercent(evals[ply + 1], color);

    if (
      (move.from + move.to + (move.promotion || "") !== evals[ply].b &&
        !(chanceBefore - chanceAfter <= 1 && known.some((item) => item.ply === ply))) ||
      chanceAfter < 50 ||
      chanceBefore >= brilliantLimit(analysis)
    ) {
      continue;
    }

    // Bis hierher kommen nur beste Züge, nach denen die Stellung hält und die
    // nicht schon vorher so gut wie gewonnen war
    const sacrifice = findSacrifice(move);

    if (sacrifice) {
      found.push({ ply, ...sacrifice });
    }
  }

  return found;
}

/** Bewertung für jeden Zug der Partie. */
export function gradeMoves(moves, analysis, gaps = {}) {
  const evals = analysis.ev;
  const grades = [];
  const brilliantMin = brilliantLimit(analysis);
  let inBook = true;

  for (let i = 0; i < moves.length; i++) {
    const move = moves[i];
    const color = move.color;

    if (!evals[i] || !evals[i + 1]) {
      grades.push({ grade: "good", loss: 0 });
      continue;
    }

    const chanceBefore = winPercent(evals[i], color);
    const chanceAfter = winPercent(evals[i + 1], color);
    const loss = Math.max(0, chanceBefore - chanceAfter);
    const isBest =
      move.from + move.to + (move.promotion || "") === evals[i].b ||
      !!analysis.br?.some((sacrifice) => sacrifice.ply === i);

    // Theorie: die ersten 10 Halbzüge, solange sie kaum etwas kosten
    if (inBook && (i >= 10 || loss > 3)) {
      inBook = false;
    }

    // Grundeinstufung nach verlorener Gewinnchance in Prozentpunkten
    let grade;

    if (inBook) {
      grade = "book";
    } else if (loss >= 20) {
      grade = "blunder";
    } else if (loss >= 10) {
      grade = "mistake";
    } else if (loss >= 5) {
      grade = "inaccuracy";
    } else if (isBest) {
      grade = "best";
    } else if (loss <= 2) {
      grade = "excellent";
    } else {
      grade = "good";
    }

    const isMating = (evaluation) =>
      evaluation.m != null && (color === "w" ? evaluation.m > 0 : evaluation.m < 0);

    // Ein mögliches Matt ausgelassen
    if (grade === "excellent" && isMating(evals[i]) && !isMating(evals[i + 1]) && evals[i + 1].m !== 0) {
      grade = "miss";
    }

    // Einen Fehler des Gegners nicht bestraft
    if (
      (grade === "mistake" || grade === "blunder") &&
      i > 0 &&
      grades[i - 1].loss >= 10 &&
      chanceAfter >= 40
    ) {
      grade = "miss";
    }

    // Beste Züge können brillant (Opfer) oder großartig (nur dieser Zug hält) sein
    if (grade === "best") {
      try {
        const isSacrifice = i >= 6 && findSacrifice(move);
        const isRecapture = i > 0 && moves[i - 1].captured && moves[i - 1].to === move.to;

        if (isSacrifice && chanceAfter >= 50 && chanceBefore < brilliantMin) {
          grade = "brilliant";
        } else if (gaps[i] >= GREAT_GAP && !isRecapture && chanceBefore < brilliantMin && chanceAfter >= 35) {
          grade = "great";
        }
      } catch {}
    }

    grades.push({ grade, loss });
  }

  return grades;
}

/** Zählt je Einstufung, wie oft eine Farbe sie bekommen hat. */
export function countGrades(grades, moves, color) {
  const counts = Object.fromEntries(GRADE_KEYS.map((key) => [key, 0]));

  grades.forEach((grade, index) => {
    if (moves[index].color === color) {
      counts[grade.grade]++;
    }
  });

  return counts;
}
