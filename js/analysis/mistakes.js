// mistakes.js
//
// Findet Fehler in einer Partie und ordnet sie einer Kategorie zu (Gabel übersehen, Figur eingestellt …).

import { isEnglish, t } from "../core/i18n.js";
import { Chess } from "../vendor/chess.js";
import { capitalize } from "../core/util.js";
import {
  figurine,
  forkTargets,
  gamePhase,
  lineText,
  listPieces,
  materialAfterLine,
  parseUci,
  PIECE_ACC,
  PIECE_NOM,
  uciToSan,
  winPercent,
} from "./notation.js";

/** Alle Kategorien mit Name, Gruppe und Beschreibung. */
export const MISTAKE_CATEGORIES = {
  forkMissed: {
    label: t("Gabel übersehen"),
    group: t("Chance verpasst"),
    desc: t("Du hättest zwei Figuren gleichzeitig angreifen können."),
  },
  captureMissed: {
    label: t("Material liegen gelassen"),
    group: t("Chance verpasst"),
    desc: t("Eine Figur des Gegners hing und du hast sie nicht geschlagen."),
  },
  tacticMissed: {
    label: t("Taktik übersehen"),
    group: t("Chance verpasst"),
    desc: t("Eine Zugfolge hätte Material gewonnen."),
  },
  mateMissed: {
    label: t("Matt übersehen"),
    group: t("Chance verpasst"),
    desc: t("Du hattest ein erzwungenes Matt auf dem Brett."),
  },
  hungMoved: {
    label: t("Figur eingestellt"),
    group: t("Material verloren"),
    desc: t("Du hast eine Figur auf ein Feld gezogen, auf dem sie geschlagen wird."),
  },
  threatIgnored: {
    label: t("Drohung übersehen"),
    group: t("Material verloren"),
    desc: t("Eine Figur war schon angegriffen und du hast sie stehen lassen."),
  },
  hungOther: {
    label: t("Deckung aufgegeben"),
    group: t("Material verloren"),
    desc: t("Dein Zug hat eine andere Figur ungedeckt gelassen."),
  },
  forkAllowed: {
    label: t("Gabel zugelassen"),
    group: t("Material verloren"),
    desc: t("Dein Zug hat dem Gegner eine Gabel erlaubt."),
  },
  tacticAllowed: {
    label: t("Taktik zugelassen"),
    group: t("Material verloren"),
    desc: t("Dein Zug hat dem Gegner eine gewinnende Zugfolge erlaubt."),
  },
  mateAllowed: {
    label: t("Matt zugelassen"),
    group: t("König##Bereich"),
    desc: t("Nach deinem Zug konnte der Gegner Matt erzwingen."),
  },
  stalemate: {
    label: t("Patt gegeben"),
    group: t("Gewinn verspielt"),
    desc: t("Du hast den Gegner pattgesetzt, obwohl du klar besser standest."),
  },
  opening: {
    label: t("Eröffnungsfehler"),
    group: t("Sonstiges"),
    desc: t("Ein ungenauer Zug in den ersten zehn Zügen, ohne direkten Materialverlust."),
  },
  endgame: {
    label: t("Endspielfehler"),
    group: t("Sonstiges"),
    desc: t("Ein Fehler im Endspiel, ohne direkten Materialverlust."),
  },
  positional: {
    label: t("Stellungsfehler"),
    group: t("Sonstiges"),
    desc: t("Kein direkter Materialverlust, aber die Stellung wird deutlich schlechter."),
  },
};

export const SEVERITY_LABELS = {
  blunder: t("Patzer"),
  mistake: t("Fehler##Einzahl"),
  missed: t("Verpasste Chance"),
};

export const PHASE_LABELS = { opening: t("Eröffnung"), middle: t("Mittelspiel"), end: t("Endspiel") };

/**
 * Text zu einem gespeicherten Fehler. Gespeichert wird immer der deutsche Satz, auf Englisch steht dafür die
 * Beschreibung der Fehlerart da.
 */
export const mistakeText = ({ cat, text }) => (isEnglish ? MISTAKE_CATEGORIES[cat].desc : text);

/** Prüft einen Zug. Gibt null zurück, wenn er kein Fehler war, sonst Kategorie, Schwere und Erklärung. */
export function classifyMistake(input) {
  const { fen, mv: move, evB: evalBefore, evA: evalAfter, color, ply } = input;
  const bestUci = evalBefore.b;

  if (!bestUci) {
    return null;
  }
  const played = move.from + move.to + (move.promotion || "");

  if (played === bestUci) {
    return null;
  }

  // Gewinnchance vor und nach dem Zug, aus Sicht der eigenen Farbe
  const chanceBefore = winPercent(evalBefore, color);
  const chanceAfter = winPercent(evalAfter, color);
  const loss = chanceBefore - chanceAfter;
  const sign = color === "w" ? 1 : -1;

  // Matt in n Zügen: vorher für mich, nachher gegen mich. 0 = keins
  const mateBefore = evalBefore.m != null && evalBefore.m * sign > 0 ? Math.abs(evalBefore.m) : 0;
  const stillMate =
    evalAfter.m != null && (evalAfter.m * sign > 0 || (evalAfter.m === 0 && evalAfter.w === color));
  const mateAfter = evalAfter.m != null && !stillMate ? Math.abs(evalAfter.m) : 0;
  const wasLosing = evalBefore.m != null && evalBefore.m * sign < 0;
  const missedMate = mateBefore > 0 && mateBefore <= 4 && !stillMate;

  // Schwere nach verlorener Gewinnchance
  let severity = loss >= 20 ? "blunder" : loss >= 10 ? "mistake" : null;

  if (!severity && missedMate) {
    severity = "missed";
  }
  if (!severity && input.all && loss >= 5) {
    severity = "inaccuracy";
  }
  if (!severity) {
    return null;
  }
  const bestLine = evalBefore.pv || [bestUci];
  const replyLine = evalAfter.pv || [];

  // Material nach der besten Zugfolge und nach dem gespielten Zug
  const gainBest = materialAfterLine(fen, bestLine, color);
  const gainPlayed = materialAfterLine(fen, [played, ...replyLine], color);
  const chess = new Chess(fen);
  const san = uciToSan(fen, [bestUci])[0] || bestUci;
  const chessAfter = new Chess(move.after);
  const replyMove = replyLine[0] ? parseUci(replyLine[0]) : null;
  const replySan = replyMove ? uciToSan(move.after, [replyLine[0]])[0] : null;
  const bestText = figurine(san);
  const playedText = figurine(move.san);
  const replyText = figurine(replySan);
  let category = "positional";
  let message = "";
  let piece = null;
  let forkedPieces = null;

  // Art des Fehlers, vom klarsten zum unklarsten Fall
  if (evalAfter.stale) {
    category = "stalemate";
    message = `${playedText} setzt den Gegner patt. Die Partie ist damit remis, obwohl du klar auf Gewinn standest. Besser war ${bestText}.`;
  } else if (missedMate) {
    category = "mateMissed";
    message =
      mateBefore === 1
        ? `Hier gab es Matt in einem Zug: ${bestText}.`
        : `Hier gab es Matt in ${mateBefore} Zügen: ${lineText(fen, bestLine, mateBefore * 2 - 1)}.`;
  } else if (mateAfter && !wasLosing) {
    category = "mateAllowed";

    message =
      mateAfter === 1
        ? `${playedText} lässt Matt in einem Zug zu: ${replyText}.`
        : `${playedText} lässt Matt zu: Der Gegner setzt mit ${replyText} in ${mateAfter} Zügen matt.`;

    message += ` Besser war ${bestText}.`;
  } else if (gainPlayed <= -2 && gainPlayed < gainBest - 1) {
    // Welche Figur schlägt der Gegner?
    const target = replyMove && chessAfter.get(replyMove.to);
    if (target && target.type !== "p") {
      piece = target.type;
      if (replyMove.to === move.to) {
        category = "hungMoved";
        message = `${playedText} stellt ${PIECE_ACC[piece]} ein: Der Gegner schlägt mit ${replyText} und gewinnt Material. Besser war ${bestText}.`;
      } else {
        let wasAttacked = false;

        try {
          // Zugrecht tauschen: Hätte der Gegner dieselbe Figur
          // schon vor dem Zug schlagen können?
          const parts = fen.split(" ");
          parts[1] = parts[1] === "w" ? "b" : "w";
          parts[3] = "-";
          const earlierCapture = new Chess(parts.join(" "))
            .moves({ verbose: true })
            .find((item) => item.from === replyMove.from && item.to === replyMove.to);
          wasAttacked = !!earlierCapture && earlierCapture.captured === target.type;
        } catch {}

        if (wasAttacked) {
          category = "threatIgnored";
          message = `${capitalize(PIECE_NOM[piece])} auf ${replyMove.to} war schon angegriffen. Nach ${playedText} schlägt der Gegner mit ${replyText}. Besser war ${bestText}.`;
        } else {
          category = "hungOther";
          message = `Nach ${playedText} hängt ${PIECE_NOM[piece]} auf ${replyMove.to}: ${replyText} gewinnt Material. Besser war ${bestText}.`;
        }
      }
    } else {
      let pieces = [];

      if (replyMove) {
        try {
          const chess = new Chess(move.after);
          chess.move(replyMove);
          pieces = forkTargets(chess, replyMove.to);
        } catch {}
      }

      if (pieces.length) {
        category = "forkAllowed";
        forkedPieces = pieces;
        message = `${playedText} erlaubt eine Gabel: ${replyText} greift gleichzeitig ${listPieces(pieces)} an. Besser war ${bestText}.`;
      } else {
        category = "tacticAllowed";
        message = `Nach ${playedText} gewinnt der Gegner Material: ${lineText(move.after, replyLine, 5)}. Besser war ${bestText}.`;
      }
    }
  } else if (gainBest >= 2 && gainBest > gainPlayed + 1) {
    // Der beste Zug hätte Material gewonnen: direkt, durch eine Gabel oder in mehreren Zügen
    const bestMove = parseUci(bestUci);
    const victim = chess.get(bestMove.to);
    const shortGain = materialAfterLine(fen, bestLine, color, 2, 2);
    let pieces = [];

    try {
      const chess = new Chess(fen);
      chess.move(bestMove);
      pieces = forkTargets(chess, bestMove.to);
    } catch {}

    if (victim && shortGain >= 2) {
      category = "captureMissed";
      piece = victim.type;

      message =
        input.prev && input.prev.to === bestMove.to && input.prev.captured
          ? `Du hättest zurückschlagen sollen: ${bestText} gewinnt ${PIECE_ACC[piece]} auf ${bestMove.to}.`
          : `${capitalize(PIECE_NOM[piece])} auf ${bestMove.to} hing: ${bestText} hätte Material gewonnen.`;
    } else if (pieces.length) {
      category = "forkMissed";
      forkedPieces = pieces;
      message = `Gabel übersehen: ${bestText} greift gleichzeitig ${listPieces(pieces)} an und gewinnt Material.`;
    } else {
      category = "tacticMissed";
      message = `${bestText} hätte Material gewonnen: ${lineText(fen, bestLine, 5)}.`;
    }
  } else {
    // Kein schneller Materialgewinn: längere Zugfolgen vergleichen, sonst nach Phase einordnen
    const bestGain = materialAfterLine(fen, bestLine, color, 7, 10);
    const playedGain = materialAfterLine(fen, [played, ...replyLine], color, 7, 10);
    const phase = gamePhase(chess, ply);

    if (bestGain - playedGain >= 3 && playedGain <= -2) {
      category = "tacticAllowed";
      message = `Nach ${playedText} gewinnt der Gegner Material: ${lineText(move.after, replyLine, 6)}. Besser war ${bestText}.`;
    } else if (bestGain - playedGain >= 3) {
      const victim = chess.get(parseUci(bestUci).to);
      category = victim ? "captureMissed" : "tacticMissed";
      if (victim) {
        piece = victim.type;
      }
      message = `${bestText} hätte Material gewonnen: ${lineText(fen, bestLine, 7)}.`;
    } else {
      if (phase === "opening") {
        category = "opening";
        message = `${playedText} ist in dieser Eröffnungsstellung ungenau. Stärker war ${bestText}.`;
      } else if (phase === "end") {
        category = "endgame";
        message = `${playedText} gibt im Endspiel zu viel her. Stärker war ${bestText}: ${lineText(fen, bestLine, 5)}.`;
      } else {
        message = `${playedText} verschlechtert deine Stellung deutlich. Stärker war ${bestText}.`;
      }
    }
  }

  // Zusatzmerkmale für das Fehlerprofil
  const tags = [];

  if (chanceBefore >= 80 && chanceAfter <= 55) {
    tags.push("winThrown");
  }
  if (input.spent != null && input.spent <= 3 && ply >= 12) {
    tags.push("fast");
  }
  if (input.clock != null && input.clock < 30) {
    tags.push("timeTrouble");
  }

  return {
    ply,
    sev: severity,
    cat: category,
    text: message,
    drop: Math.round(loss),
    piece,
    tags,
    phase: gamePhase(chess, ply),
    moved: move.piece,
    played,
    san: move.san,
    best: bestUci,
    sanBest: san,
  };
}

/** Alle eigenen Fehler einer Partie. */
export function findMistakes(game, moves, evals, clocks) {
  const mistakes = [];
  const increment = Number((game.timeControl || "").split("+")[1]) || 0;

  for (let ply = 0; ply < moves.length; ply++) {
    const move = moves[ply];

    if (move.color !== game.color) {
      continue;
    }
    const evaluation = evals[ply];
    const evalAfter = evals[ply + 1];

    if (!evaluation || !evalAfter) {
      continue;
    }
    const clock = clocks[ply];
    const previousClock = ply >= 2 ? clocks[ply - 2] : null;
    const spent = clock != null && previousClock != null ? previousClock - clock + increment : null;

    const mistake = classifyMistake({
      fen: move.before,
      mv: move,
      evB: evaluation,
      evA: evalAfter,
      color: game.color,
      ply,
      prev: moves[ply - 1],
      clock,
      spent,
    });

    if (mistake) {
      mistakes.push(mistake);
    }
  }

  return mistakes;
}

/** Restzeiten in Sekunden aus den %clk-Angaben im PGN. */
export function parseClocks(pgn) {
  return [...pgn.matchAll(/%clk (\d+):(\d+):(\d+(?:\.\d+)?)/g)].map(
    (item) => +item[1] * 3600 + +item[2] * 60 + +item[3],
  );
}
