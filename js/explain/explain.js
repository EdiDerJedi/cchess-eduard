// explain.js
//
// Setzt die Erklärung zu einem Fehler zusammen: Problem, Drohung, Chance, besserer Zug und Merksatz.

import { t } from "../core/i18n.js";
import { Chess } from "../vendor/chess.js";
import { capitalize } from "../core/util.js";
import { figurine, forkTargets, lineText, parseUci, PIECE_VALUE, winPercent } from "../analysis/notation.js";
import { classifyMistake } from "../analysis/mistakes.js";
import { movesOf, pvList } from "../analysis/game-analysis.js";
import { endgameType } from "../analysis/endgame-types.js";
import { store } from "../store/state.js";
import { probePawnEndgame } from "../training/pawn-endgame-table.js";
import { findHanging, moveFacts, opposite, passTurn, piecesOf, totalMaterial } from "./board-facts.js";
import {
  captureSentence,
  gainSentence,
  lossSentence,
  materialResult,
  pieceNamer,
  piecesText,
} from "./german.js";
import {
  describeMove,
  explainAllowedThreat,
  explainLostPiece,
  explainPositional,
  findPromotion,
  mateLineText,
  matePatternText,
} from "./describe-move.js";
import { CATEGORY_TIPS, KNIGHT_TIP, MOTIF_TIPS } from "../data/mistake-tips.js";

const STRONG_MOTIFS = new Set([
  "free",
  "goodtrade",
  "undermine",
  "fork",
  "discovered",
  "trapped",
  "pin",
  "skewer",
  "mateThreat",
  "promotion",
]);
const QUIET_CATEGORIES = ["opening", "positional", "endgame"];

const toUciList = (line) => (line ? (Array.isArray(line) ? line : line.split(" ")) : []);

const DEFENSIVE_MOTIFS = ["saves", "guards", "stopsMate"];

/** Der entscheidende Zug, wenn die Kombination erst später zuschlägt. */
function findKeyMove(fen, ucis, names, from = 2) {
  const chess = new Chess(fen);
  let previousMove = null;

  for (let i = 0; i < ucis.length && i <= 6; i++) {
    if (i >= from && i % 2 === 0) {
      const facts = moveFacts(chess.fen(), ucis[i], previousMove);
      const motif = describeMove(facts, names, ucis.slice(i)).find(
        (motif) => STRONG_MOTIFS.has(motif.k) || motif.k === "mate",
      );
      if (motif) {
        return { ...motif, j: i };
      }
    }
    try {
      previousMove = chess.move(parseUci(ucis[i]));
    } catch {
      return null;
    }
  }

  return null;
}

/** Leitet den entscheidenden Zug einer Zugfolge ein. */
const keyMoveSentence = (keyMove, moveText, isSequel) =>
  isSequel
    ? t`${keyMove.j === 2 ? t("Danach kommt") : t("Etwas später kommt")} der entscheidende Zug: ${keyMove.t}`
    : t`${moveText} bereitet den entscheidenden Zug vor: ${keyMove.t}`;

/** Vollständige Erklärung eines Fehlers. */
function explainMistake({
  move,
  evB: evalBefore,
  evA: evalAfter,
  me = true,
  mist = null,
  prev = null,
  moves = null,
  ply = 0,
}) {
  const before = move.before;
  const color = move.color;
  const opponent = opposite(color);
  const userColor = me ? color : opponent;
  const names = pieceNamer(userColor);

  // bestLine = was besser gewesen wäre, replyLine = stärkste Antwort auf den Fehler
  const bestLine = toUciList(evalBefore.pv).length
    ? toUciList(evalBefore.pv)
    : evalBefore.b
      ? [evalBefore.b]
      : [];

  const replyLine = toUciList(evalAfter.pv).length
    ? toUciList(evalAfter.pv)
    : evalAfter.b
      ? [evalAfter.b]
      : [];

  const playedUci = move.from + move.to + (move.promotion || "");
  const san = figurine(move.san);
  const forUser = (whenMe, whenOpponent) => (me ? whenMe : whenOpponent);
  const chess = new Chess(before);
  const after = new Chess(move.after);
  const category = mist?.cat || "positional";
  const sign = color === "w" ? 1 : -1;
  const isEndgame = totalMaterial(chess) <= 26;
  const isMissed = /Missed$/.test(category);

  // Das Ergebnis: Texte je Abschnitt und Zugfolgen zum Abspielen
  const output = {
    problem: [],
    threat: [],
    better: [],
    tip: "",
    motif: null,
    titles: {
      threat: isMissed
        ? forUser(t("So rettet sich der Gegner"), t("So rettest du dich"))
        : forUser(t("Stärkste Antwort"), t("Deine beste Antwort")),
    },
    chance: [winPercent(evalBefore, userColor), winPercent(evalAfter, userColor)],
    threatLine: null,
    betterLine: null,
  };

  const bestUci = bestLine[0] || null;
  const replyUci = replyLine[0] || null;

  // Fakten zur Antwort des Gegners und zum besten Zug
  const facts = replyUci ? moveFacts(move.after, replyUci, move) : null;
  const bestFacts = bestUci && bestUci !== playedUci ? moveFacts(before, bestUci, prev) : null;
  const replyText = facts ? figurine(facts.mv.san) : "";
  const bestText = bestFacts ? figurine(bestFacts.mv.san) : "";

  // Matt nach dem Fehler und Matt, das vorher möglich war. 0 = keins
  const mateIn =
    evalAfter.m != null && evalAfter.m !== 0 && evalAfter.m * sign < 0 ? Math.abs(evalAfter.m) : 0;
  const mateForMe = evalBefore.m != null && evalBefore.m * sign > 0 ? Math.abs(evalBefore.m) : 0;

  const materialNow = piecesOf(chess).reduce(
    (sum, piece) => sum + (piece.color === color ? 1 : -1) * PIECE_VALUE[piece.type],
    0,
  );

  /** Bewertung in Bauern aus Sicht des Ziehenden. Matt zählt 99. */
  const pawnsFor = (evaluation) =>
    evaluation.m != null
      ? evaluation.m * sign > 0 || (evaluation.m === 0 && evaluation.w === color)
        ? 99
        : -99
      : (evaluation.c * sign) / 100;

  const noMaterial = { won: {}, lost: {}, net: 0, n: 0 };

  const isPlausible = (result, sign) =>
    result.net * sign > 0 &&
    (sign > 0
      ? pawnsFor(evalBefore) - materialNow >= result.net * 0.45
      : materialNow - pawnsFor(evalAfter) >= -result.net * 0.45);

  // Materialverlust nach dem Fehler. Passt er nicht zur Bewertung, wird er nicht erwähnt
  let playedResult = materialResult(before, [playedUci, ...replyLine], color);

  if (playedResult.net > -2 || !isPlausible(playedResult, -1)) {
    const longResult = materialResult(before, [playedUci, ...replyLine], color, 7);
    if (isPlausible(longResult, -1) && longResult.net < playedResult.net - 1) {
      playedResult = longResult;
    }
  }

  if (!isPlausible(playedResult, -1)) {
    playedResult = noMaterial;
  }

  // Ebenso der Materialgewinn mit dem besten Zug
  let bestResult = materialResult(before, bestLine, color);

  if (bestResult.net < 2 || !isPlausible(bestResult, 1)) {
    const longBest = materialResult(before, bestLine, color, 7);
    if (isPlausible(longBest, 1) && longBest.net > bestResult.net + 1) {
      bestResult = longBest;
    }
  }

  if (!isPlausible(bestResult, 1)) {
    bestResult = noMaterial;
  }

  // Abschnitt 1: Was war das Problem?
  let tipKey = category;
  const hanging = findHanging(before, color, 1);

  if (category === "stalemate") {
    output.problem.push(
      t`Nach ${san} hat ${forUser(t("der Gegner"), t("deine Seite"))} keinen erlaubten Zug mehr, steht aber nicht im Schach. Das ist Patt, und Patt ist remis.`,
    );
  } else if (isMissed) {
    if (category === "captureMissed" && bestFacts?.capture) {
      const piece = { type: bestFacts.capture.type, color: opponent, sq: bestFacts.capture.sq };
      output.problem.push(
        bestFacts.capture.back
          ? t`${capitalize(names.p(piece.type, opponent))} auf ${piece.sq} hat gerade geschlagen. ${forUser(t("Du hättest"), t("Der Gegner hätte"))} zurückschlagen müssen.`
          : captureSentence(chess, piece.sq, names, bestUci) ||
              t`${capitalize(names.at(piece))} war zu holen.`,
      );
    } else {
      if (category === "mateMissed") {
        output.problem.push(
          t`${forUser(t("Du hattest"), t("Der Gegner hatte"))} ${mateForMe === 1 ? t("Matt in einem Zug") : t`ein Matt in ${mateForMe} Zügen`} auf dem Brett. ${san} lässt den König entkommen.`,
        );
      } else {
        output.problem.push(
          t`${forUser(t("Du hattest"), t("Der Gegner hatte"))} ${bestResult.net >= 1 ? t("eine Chance auf Material") : t("eine starke Fortsetzung")}, und ${san} lässt sie aus.`,
        );
      }
    }
  } else if (replyUci) {
    const lostPiece =
      !mateIn &&
      facts.capture &&
      facts.capture.gain - (facts.capture.back ? PIECE_VALUE[move.captured] : 0) >= 1 &&
      explainLostPiece({ before: chess, after, move, re: facts, T: names, me, wasHanging: hanging });

    if (lostPiece) {
      output.problem.push(lostPiece.t);
      tipKey = lostPiece.tip;
    } else {
      const passedPosition = passTurn(before);
      let sameThreat = "";

      if (passedPosition && (facts.mate || facts.fork)) {
        try {
          const afterReply = passedPosition.move(parseUci(replyUci));
          if (
            facts.mate ? passedPosition.isCheckmate() : forkTargets(passedPosition, afterReply.to).length >= 2
          ) {
            sameThreat = figurine(afterReply.san);
          }
        } catch {}
      }

      const threatText = explainAllowedThreat({
        before: chess,
        after,
        move,
        re: facts,
        T: names,
        same: sameThreat,
      });

      if (
        threatText &&
        (!QUIET_CATEGORIES.includes(category) || sameThreat || facts.fork || facts.check || facts.capture)
      ) {
        output.problem.push(threatText);
      }
    }

    if (QUIET_CATEGORIES.includes(category) && output.problem.length < 2) {
      output.problem.push(
        ...explainPositional({
          before: chess,
          after,
          move,
          me,
          moves,
          ply,
          T: names,
          bal: materialNow,
          re: facts,
          end: isEndgame,
        }).slice(0, 1),
      );
    }
  }

  // Bauernendspiele kennt die App genau, das geht allem anderen vor
  const tableBefore = probePawnEndgame(chess);
  const tableAfter = probePawnEndgame(after);

  if (tableBefore && tableAfter && tableBefore.win !== tableAfter.win) {
    output.problem.unshift(
      tableBefore.strong === color
        ? t`Vor ${san} war das Bauernendspiel gewonnen, danach ist es remis.`
        : t`Vor ${san} war das Bauernendspiel remis, danach ist es verloren.`,
    );
  }

  output.problem = output.problem.filter(Boolean);

  // Abschnitt 2: Was droht jetzt?
  if (replyUci && category !== "stalemate") {
    let threatPlies = Math.min(4, replyLine.length);

    if (mateIn) {
      threatPlies = 2 * mateIn - 1;
      output.threat.push(
        mateIn === 1
          ? t`${replyText} ist matt. ${matePatternText(facts.after, facts.mv, names)}`.trim()
          : t`${forUser(t("Der Gegner setzt"), t("Du setzt"))} mit ${replyText} in ${mateIn} Zügen matt. ${mateLineText(move.after, replyLine, mateIn, names)}`.trim(),
      );
    } else {
      const motifs = describeMove(facts, names, replyLine, {
        brief: output.problem.length > 0 && !!facts.capture && !facts.capture.back,
      });
      const strong = motifs.filter((motif) => STRONG_MOTIFS.has(motif.k));

      if (isMissed) {
        const motif = motifs.find((motif) => DEFENSIVE_MOTIFS.includes(motif.k));
        if (motif) {
          output.threat.push(motif.t);
        } else {
          threatPlies = 0;
        }
      } else {
        output.motif = strong[0]?.k || null;
        const minor = motifs.filter((motif) =>
          ["recapture", "exchange", "attack", "check"].includes(motif.k),
        );

        const ordered =
          strong.length || minor.some((item) => item.k === "recapture")
            ? [
                ...minor.filter((item) => item.k === "recapture"),
                ...strong,
                ...minor.filter((item) => item.k !== "recapture"),
              ]
            : motifs.filter((motif) => !DEFENSIVE_MOTIFS.includes(motif.k) || motifs.length === 1);

        output.threat.push(...ordered.slice(0, 2).map((item) => item.t));

        const promotion =
          !facts.promotion && (isEndgame || playedResult.promoLost)
            ? findPromotion(move.after, replyLine, opponent)
            : null;

        if (playedResult.net <= -1) {
          threatPlies = Math.max(threatPlies, Math.min(playedResult.n - 1, 9));

          if ((!strong.length || strong[0].k === "pin") && !(facts.capture?.gain >= 2)) {
            const keyMove = findKeyMove(move.after, replyLine, names);
            if (keyMove && !(promotion && keyMove.k === "promotion")) {
              if (!output.motif) {
                output.motif = keyMove.k;
              }
              output.threat.push(keyMoveSentence(keyMove, replyText, output.threat.length));
              threatPlies = Math.max(threatPlies, keyMove.j + 1);
            }
          }

          if (
            !(
              facts.capture &&
              !playedResult.promoLost &&
              Object.values(playedResult.won).every((item) => !item) &&
              Object.values(playedResult.lost).reduce((sum, item) => sum + item, 0) === 1 &&
              playedResult.lost[facts.capture.type] === 1 &&
              strong[0]?.k === "free"
            ) &&
            !((promotion || facts.promotion) && !piecesText(playedResult.lost))
          ) {
            const lossText = lossSentence(playedResult, me);
            output.threat.push(
              output.threat.length ? lossText : lossText.replace(t("Unterm Strich"), t`Nach ${replyText}`),
            );
          }
        }

        if (!output.threat.length) {
          output.threat.push(
            motifs[0]?.t ||
              t`Es droht nichts Direktes. Stockfish würde ${forUser(t("für den Gegner"), t("für dich"))} ${replyText} spielen.`,
          );
        }

        if (promotion) {
          output.threat.push(
            t`${capitalize(names.p("p", opponent))} auf ${promotion.sq} ist nicht mehr aufzuhalten und wird zur Dame.`,
          );
          threatPlies = replyLine.length;
        }
      }
    }

    if (!isMissed && (mateIn || playedResult.net <= -1 || STRONG_MOTIFS.has(output.motif))) {
      output.titles.threat = forUser(t("Was jetzt droht"), t("Deine Chance"));
    }
    output.threat = [...new Set(output.threat.filter(Boolean))];

    if (threatPlies) {
      output.threatLine = {
        fen: move.after,
        ucis: replyLine,
        show: threatPlies,
        text: lineText(move.after, replyLine, threatPlies),
      };
    }
  }

  // Abschnitt 3: Was war besser?
  if (bestFacts) {
    let betterPlies = Math.min(4, bestLine.length);

    if (mateForMe && mateForMe <= 5) {
      betterPlies = 2 * mateForMe - 1;
      output.better.push(
        mateForMe === 1
          ? t`${bestText} ist matt. ${matePatternText(bestFacts.after, bestFacts.mv, names)}`.trim()
          : t`${bestText} setzt in ${mateForMe} Zügen matt. ${mateLineText(before, bestLine, mateForMe, names)}`.trim(),
      );
    } else {
      const motifs = describeMove(bestFacts, names, bestLine, {
        brief: category === "captureMissed" && !bestFacts.capture?.back,
      });
      const hasStrong = motifs.some((motif) => STRONG_MOTIFS.has(motif.k));

      output.better.push(...motifs.slice(0, 2).map((motif) => motif.t));
      const promotion =
        !bestFacts.promotion && (isEndgame || bestResult.promoWon)
          ? findPromotion(before, bestLine, color)
          : null;

      if (bestResult.net >= 2 && !hasStrong && !(bestFacts.capture?.gain >= 2)) {
        const keyMove = findKeyMove(before, bestLine, names);
        if (keyMove && !(promotion && keyMove.k === "promotion")) {
          output.better.push(keyMoveSentence(keyMove, bestText, output.better.length));
          betterPlies = Math.max(betterPlies, keyMove.j + 1);
        }
      }

      const capture =
        bestFacts.capture &&
        Object.values(bestResult.lost).every((item) => !item) &&
        Object.values(bestResult.won).reduce((sum, item) => sum + item, 0) === 1 &&
        bestResult.won[bestFacts.capture.type] === 1;

      if (
        (bestResult.net >= 2 || (isMissed && bestResult.net >= 1)) &&
        !(capture && motifs[0]?.k === "free") &&
        !((promotion || bestFacts.promotion) && !piecesText(bestResult.won))
      ) {
        const gainText = gainSentence(bestResult, me);
        output.better.push(
          output.better.length ? gainText : gainText.replace(t("Unterm Strich"), t`Mit ${bestText}`),
        );
        betterPlies = Math.max(betterPlies, Math.min(bestResult.n, 9));
      }

      if (promotion) {
        output.better.push(
          t`${capitalize(names.p("p", color))} auf ${promotion.sq} läuft durch und wird zur Dame.`,
        );
        betterPlies = bestLine.length;
      }

      if (!output.better.length) {
        const chance = winPercent(evalBefore, color);
        output.better.push(
          `${bestText} ${chance >= 60 ? t("behält den Vorteil") : chance >= 40 ? t("hält das Gleichgewicht") : t("leistet mehr Widerstand")}.`,
        );
      }
    }

    output.better = [...new Set(output.better.filter(Boolean))];
    output.betterLine = {
      fen: before,
      ucis: bestLine,
      show: betterPlies,
      text: lineText(before, bestLine, betterPlies),
    };
  }

  // Bisher kein Problem genannt: allgemeiner Satz
  if (!output.problem.length && !isMissed) {
    output.problem.push(
      category === "mateAllowed"
        ? t`Nach ${san} ist ${names.p("k", color)} nicht mehr ausreichend geschützt.`
        : playedResult.net <= -1
          ? t`${san} lässt eine Zugfolge zu, die ${forUser(t("dich"), t("den Gegner"))} Material kostet.`
          : category === "tacticAllowed"
            ? t`${san} gibt ${forUser(t("dem Gegner"), t("dir"))} eine starke Zugfolge.`
            : t`Es geht nicht sofort Material verloren, aber ${forUser(t("deine Stellung wird"), t("die Stellung des Gegners wird"))} deutlich schlechter.`,
    );
  }

  output.problem = output.problem.filter(Boolean);

  // Abschnitt 4: Merksatz, nur bei eigenen Fehlern
  if (me) {
    output.tip =
      !isMissed && MOTIF_TIPS[output.motif] && ["tacticAllowed", ...QUIET_CATEGORIES].includes(category)
        ? MOTIF_TIPS[output.motif]
        : category === "forkAllowed" && facts?.mv.piece === "n"
          ? KNIGHT_TIP
          : CATEGORY_TIPS[
              QUIET_CATEGORIES.includes(category) || category === "tacticAllowed" ? tipKey : category
            ] || "";
  }

  return output;
}

const QUIET_MOTIFS = new Set([
  "trade",
  "passed",
  "seventh",
  "openFile",
  "develops",
  "centre",
  "frees",
  "luft",
  "kingUp",
  "castle",
  "offer",
]);

/** Erklärung der Lösung eines Lichess-Puzzles. */
export function explainSolution(fen, ucis, previousMove = null) {
  const chess = new Chess(fen);
  const turn = chess.turn();
  const names = pieceNamer(turn);
  const texts = [];
  const mateIn = (ucis.length + 1) >> 1;
  const facts = moveFacts(fen, ucis[0], previousMove);
  const motifs = describeMove(facts, names, ucis);
  const san = figurine(facts.mv.san);

  // Bis zum Ende spielen, um zu sehen, ob es Matt ist
  for (const uci of ucis) {
    chess.move(parseUci(uci));
  }

  if (chess.isCheckmate()) {
    if (mateIn === 1) {
      return motifs.map((motif) => motif.t);
    }
    const fallback = motifs.find((motif) =>
      ["evade", "sac", "free", "goodtrade", "check", "mateThreat", "exchange"].includes(motif.k),
    );

    return [
      t`${san} führt in ${mateIn} Zügen zum Matt.`,
      fallback && fallback.k !== "check" ? fallback.t : "",
      mateLineText(fen, ucis, mateIn, names),
    ].filter(Boolean);
  }

  // Kein Matt: Motive des ersten Zugs, dann der entscheidende spätere Zug
  const strong = motifs.filter((motif) => STRONG_MOTIFS.has(motif.k));
  const result = materialResult(fen, ucis, turn, ucis.length, ucis.length);

  const keyMove =
    !strong.length || strong[0].k === "pin" || (strong.length === 1 && strong[0].k === "mateThreat")
      ? findKeyMove(fen, ucis, names)
      : null;

  const laterMove = keyMove && keyMove.k !== strong[0]?.k ? keyMove : null;
  const motif = motifs.find((motif) => motif.k === "evade");
  const others = motifs.filter((item) => item !== motif && !(facts.evades && item.k === "check"));

  if (motif) {
    texts.push(motif.t);
  }

  texts.push(
    ...(strong.length ? strong : laterMove ? others.filter((other) => !QUIET_MOTIFS.has(other.k)) : others)
      .slice(0, facts.evades && !strong.length ? 1 : 2)
      .map((item) => item.t),
  );

  if (facts.evades === "takes") {
    texts.splice(
      1,
      0,
      texts.length
        ? t("Damit ist auch das Schach abgewehrt.")
        : t`${san} schlägt die Figur, die Schach gibt.`,
    );
  }

  if (facts.evades === "king" && !texts.length) {
    texts.push(t`${san} bringt ${names.p("k", turn, "acc")} aus dem Schach.`);
  }
  if (laterMove) {
    texts.push(keyMoveSentence(laterMove, san, texts.length));
  }

  const capture =
    facts.capture &&
    Object.values(result.lost).every((item) => !item) &&
    Object.values(result.won).reduce((sum, item) => sum + item, 0) === 1 &&
    result.won[facts.capture.type] === 1 &&
    motifs[0]?.k === "free";

  if (
    result.net >= 1 &&
    !capture &&
    !/neue Dame|new queen|promotes to/.test(texts.join(" ") + gainSentence(result, true))
  ) {
    texts.push(gainSentence(result, true));
  }

  if (texts.length) {
    if (texts.length === 1 && facts.evades === "king" && !others.length) {
      texts.push(t("Das ist hier der einzige gute Zug."));
    }
  } else {
    texts.push(t`${san} ist hier der einzige gute Zug.`);
  }

  return [...new Set(texts.filter(Boolean))];
}

/** Erklärung zu einem Halbzug einer analysierten Partie. */
export function explainPly(game, ply, { rec: analysis = store.analysis.get(game?.id), moves = null } = {}) {
  try {
    const move = (moves ||= movesOf(game))[ply];
    const evaluation = analysis.ev[ply];
    const evalAfter = analysis.ev[ply + 1];
    const me = move.color === game.color;
    const withPvList = (evaluation) => ({ ...evaluation, pv: pvList(evaluation) });

    const mist =
      (me && analysis.mistakes.find((mistake) => mistake.ply === ply)) ||
      classifyMistake({
        fen: move.before,
        mv: move,
        evB: withPvList(evaluation),
        evA: withPvList(evalAfter),
        color: move.color,
        ply,
        prev: moves[ply - 1],
        all: true,
      });

    const explanation = {
      me,
      mist,
      ...explainMistake({
        move,
        evB: evaluation,
        evA: evalAfter,
        me,
        mist,
        prev: moves[ply - 1] || null,
        moves,
        ply,
      }),
    };

    explanation.lessonId =
      (me && ["endgame", "stalemate"].includes(mist?.cat) && endgameType(move.before, game.color)?.lesson) ||
      null;

    return explanation;
  } catch (error) {
    console.warn(error);
    return null;
  }
}
