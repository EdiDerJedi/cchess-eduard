// endgame-rules.js
//
// Regeln einer Endspiel-Übung: Wann ist sie geschafft, wann verspielt, und was sagt die App dazu?

import { t } from "../core/i18n.js";
import { Chess } from "../vendor/chess.js";
import { figurine, winPercent } from "../analysis/notation.js";
import { store } from "../store/state.js";
import { bestDefence, probePawnEndgame, randomPosition, ratedMoves } from "./pawn-endgame-table.js";
import { evaluatePosition } from "../components/engine-trainer.js";
import { lessonProgress } from "./endgame-progress.js";
import { findPiece, keySquares, toCoords } from "./endgame-marks.js";

/** Stellungen für die nächste Übungsrunde. */
export function buildRound(lesson) {
  const runde = lesson.runde || 1;
  const runs = lessonProgress(lesson.id).runs;
  const positions = [];

  for (let i = 0; i < runde; i++) {
    const start = lesson.starts[(runs * runde + i) % lesson.starts.length];

    if (lesson.zufall && runs * runde + i >= lesson.starts.length) {
      const zufall = lesson.zufall === "quadrat" ? (i % 2 ? "einholen" : "laufen") : lesson.zufall;
      const fen = randomPosition(zufall);

      if (fen) {
        positions.push({ fen, goal: zufall === "einholen" ? "remis" : lesson.goal, me: fen.split(" ")[1] });
        continue;
      }
    }

    const goal = start[2] || lesson.goal;

    positions.push({
      fen: start[0],
      best: start[1] || 0,
      goal,
      me: goal === "remis" ? start[0].split(" ")[1] : lesson.me,
    });
  }

  return positions;
}

export const GOAL_TEXTS = {
  matt: [t("Setz den König matt."), t("Matt gesetzt")],
  dame: [t("Bring den Bauern durch."), t("Umgewandelt")],
  gewinn: [t("Gewinn die Stellung."), t("Gewonnen")],
  remis: [t("Halte das Remis."), t("Remis gehalten")],
};

/** Hat diese Farbe nur noch den König? */
const hasLoneKing = (chess, color) =>
  chess
    .board()
    .flat()
    .filter((piece) => piece && piece.color === color).length === 1;

/** Liefert die Regeln für createEngineTrainer(). */
export function lessonRules(lesson, position) {
  const { me, goal } = position;
  const color = me === "w" ? "b" : "w";
  const isDraw = goal === "remis";

  // König und Bauer gegen König ist vollständig berechnet, dort stimmt jede Aussage
  const exact = !!probePawnEndgame(new Chess(position.fen));
  const depth = Math.max(14, Math.min(18, store.settings.depth));
  const seenPositions = new Set();
  const lostTexts = { dame: t("Gewinn"), matt: t("Gewinn"), gewinn: t("Gewinn") };

  /** Ist die Übung durch Matt oder Remis zu Ende? */
  function terminal(chess, state) {
    if (chess.isCheckmate()) {
      if (chess.turn() === me) {
        return {
          win: false,
          title: t("Matt gesetzt worden"),
          text: t("Das ist verloren. Nimm den letzten Zug zurück oder fang neu an."),
          undo: true,
        };
      }
      return { win: true, title: t("✓ Schachmatt!"), text: mateText(lesson, position, state) };
    }

    if (chess.isDraw()) {
      if (isDraw) {
        return {
          win: true,
          title: t("✓ Remis gehalten"),
          text: chess.isStalemate()
            ? t("Patt. Genau das war das Ziel.")
            : chess.isInsufficientMaterial()
              ? t("Der Bauer ist weg, damit kann niemand mehr gewinnen.")
              : t("Dreimal dieselbe Stellung: Weiß kommt nicht weiter."),
        };
      }

      if (chess.isStalemate()) {
        return {
          win: false,
          title: t("Patt, nur remis"),
          text: t(
            "Der König hat kein Feld mehr, steht aber nicht im Schach. Lass ihm immer ein Feld oder gib Schach.",
          ),
          undo: true,
        };
      }

      if (chess.isInsufficientMaterial()) {
        return {
          win: false,
          title: t("Nur remis"),
          text: t("Deine entscheidende Figur ist weg. Allein mit dem König kannst du nicht gewinnen."),
          undo: true,
        };
      }

      return {
        win: false,
        title: t("Remis"),
        text: chess.isThreefoldRepetition()
          ? t("Dreimal dieselbe Stellung. Such einen neuen Plan, statt Züge zu wiederholen.")
          : t("50 Züge ohne Schlagen oder Bauernzug: remis."),
        undo: true,
      };
    }

    return null;
  }

  /** Erklärt, mit welcher Antwort der Gegner den Fehler ausnutzt. */
  function refutation(chess, lastMove) {
    const bestReply = ratedMoves(chess)
      .filter((item) => item.good)
      .sort((a, b) => (b.takes ? 9 : 0) - (a.takes ? 9 : 0))[0];

    if (!bestReply) {
      return "";
    }
    const copy = new Chess(chess.fen());

    const reply = copy.move({
      from: bestReply.uci.slice(0, 2),
      to: bestReply.uci.slice(2, 4),
      promotion: bestReply.uci[4],
    });

    const san = figurine(reply.san);
    const kings = [toCoords(findPiece(copy, "w", "k")), toCoords(findPiece(copy, "b", "k"))];
    const fileDiff = Math.abs(kings[0][0] - kings[1][0]);
    const rankDiff = Math.abs(kings[0][1] - kings[1][1]);
    const inOpposition = (fileDiff === 0 && rankDiff === 2) || (rankDiff === 0 && fileDiff === 2);

    if (bestReply.takes) {
      return t`Der König schlägt den Bauern auf ${reply.to}.`;
    }

    if (isDraw) {
      if (bestReply.pawn) {
        return t`Weiß antwortet ${san} und der Bauer läuft durch.`;
      }
      if (inOpposition) {
        return t`Weiß antwortet ${san}. Die Könige stehen sich gegenüber und du musst weichen.`;
      }
      return t`Weiß antwortet ${san} und kommt an dir vorbei.`;
    }

    if (lesson.id === "quadrat") {
      if (lastMove.piece === "p") {
        return t`Schwarz antwortet ${san} und holt den Bauern ein.`;
      }
      return t`Schwarz antwortet ${san} und kommt ins Quadrat.`;
    }

    if (inOpposition) {
      return t`Schwarz antwortet ${san}. Die Könige stehen sich gegenüber und du bist am Zug, also musst du weichen.`;
    }
    if (keySquares(chess).includes(findPiece(chess, me, "k"))) {
      return t`Schwarz antwortet ${san} und hält stand.`;
    }

    return t`Schwarz antwortet ${san}, und dein König kommt auf kein Schlüsselfeld mehr.`;
  }

  /** Zug des Gegners, aus der Tabelle oder von Stockfish. */
  function think(chess, state) {
    if (exact) {
      seenPositions.add(chess.fen().split(" ").slice(0, 2).join(" "));
      return new Promise((resolve) =>
        setTimeout(
          () =>
            resolve({
              best:
                bestDefence(chess, seenPositions) ||
                (
                  chess.moves({ verbose: true }).find((item) => item.captured) ||
                  chess.moves({ verbose: true })[0]
                ).lan,
            }),
          state.moves ? 160 : 0,
        ),
      );
    }
    return evaluatePosition(chess, depth);
  }

  /** Ist die Übung nach diesem Zug entschieden? null = weiterspielen. */
  function verdict(analysis, chess, state, move) {
    if (move.promotion) {
      state.promoted = true;
    }

    if (exact) {
      const probe = probePawnEndgame(chess);

      if (isDraw) {
        if (probe?.win) {
          return {
            win: false,
            title: t("Jetzt gewinnt Weiß"),
            text: t`${figurine(move.san)} war der falsche Zug. ${refutation(chess, move)}`,
            undo: true,
          };
        }
        return state.moves >= (lesson.zuege || 18) ? held() : null;
      }

      if (move.promotion) {
        if (chess.moves({ verbose: true }).some((item) => item.captured && item.to === move.to)) {
          return {
            win: false,
            title: t("Die neue Figur geht verloren"),
            text: t("Der König schlägt sie sofort. Dein König muss das Umwandlungsfeld bewachen."),
            undo: true,
          };
        }
        return {
          win: true,
          title: t("✓ Umgewandelt!"),
          text: t("Der Bauer ist durch. Der Rest ist Mattsetzen."),
        };
      }

      if (probe && !probe.win) {
        return {
          win: false,
          title: t("Der Gewinn ist weg"),
          text: t`Nach ${figurine(move.san)} ist es remis. ${refutation(chess, move)}`,
          undo: true,
        };
      }

      return null;
    }

    const chance = winPercent(analysis.ev, me);
    const isDecided = analysis.raw.mate != null ? analysis.raw.mate < 0 : analysis.raw.cp <= -500;

    if (isDraw) {
      if (chance < 22) {
        return {
          win: false,
          title: t("Jetzt ist es verloren"),
          text: t`Nach ${figurine(move.san)} gewinnt dein Gegner. Nimm den Zug zurück und denk an die Merksätze.`,
          undo: true,
        };
      }
      return state.moves >= (lesson.zuege || 14) ? held() : null;
    }

    if (chance < 70) {
      return {
        win: false,
        title: t`Der ${lostTexts[goal]} ist weg`,
        text: t`Nach ${figurine(move.san)} reicht es nicht mehr zum Sieg. Nimm den Zug zurück und such etwas Besseres.`,
        undo: true,
      };
    }

    if (goal !== "matt" && isDecided && state.promoted) {
      return {
        win: true,
        title: t("✓ Geschafft!"),
        text: t("Der Bauer ist umgewandelt und die Stellung ist entschieden. Der Rest ist Mattsetzen."),
      };
    }

    if (goal === "gewinn" && isDecided && hasLoneKing(chess, color) && chance > 97) {
      return {
        win: true,
        title: t("✓ Gewonnen!"),
        text: t("Der gegnerische König steht allein da. Der Rest ist Technik."),
      };
    }

    return null;
  }

  const held = () => ({
    win: true,
    title: t("✓ Remis gehalten"),
    text: t("Dein Gegner kommt nicht weiter. So hältst du die Stellung auch in einer echten Partie."),
  });

  /** Bester Zug. Hält nur einer das Ergebnis, kommt er direkt aus der Tabelle. */
  async function hint(chess) {
    const rated = exact ? ratedMoves(chess).filter((item) => item.good) : [];
    if (rated.length === 1) {
      return rated[0].uci;
    }
    const { best } = await evaluatePosition(chess, 18);
    return !rated.length || rated.some((item) => item.uci === best) ? best : rated.at(-1).uci;
  }

  return { terminal, think, verdict, hint, exact };
}

/** Text nach dem Matt, verglichen mit dem kürzesten Weg. */
function mateText(lesson, position, state) {
  const moves = state.moves;

  if (position.best) {
    if (moves <= position.best) {
      return t`Matt in ${moves} Zügen. Schneller geht es nicht.`;
    }
    return t`Matt in ${moves} Zügen. Der schnellste Weg sind ${position.best}${moves <= position.best * 2 ? t(", das war zügig.") : t(". In einer echten Partie hast du 50 Züge Zeit.")}`;
  }

  return t`Matt in ${moves} Zügen.`;
}
