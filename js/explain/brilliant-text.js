// brilliant-text.js
//
// Texte zu brillanten Zügen: Was wurde geopfert und warum funktioniert es?

import { t } from "../core/i18n.js";
import { Chess } from "../vendor/chess.js";
import {
  figurine,
  formatEval,
  lineText,
  materialAfterLine,
  PIECE_ACC,
  PIECE_NOM,
  PIECE_VALUE,
  winPercent,
} from "../analysis/notation.js";
import { trainerEngine } from "../engine/engine.js";

const firstMoveText = (fen, uci) => lineText(fen, [uci], 1).replace(/^\S+ /, "");

/** Bewertung als Text, aus Sicht einer Farbe. */
const evalFor = (evaluation, color) => {
  const evalText = formatEval(evaluation);
  return color === "w"
    ? evalText
    : evalText.startsWith("+")
      ? "−" + evalText.slice(1)
      : evalText.startsWith("−")
        ? "+" + evalText.slice(1)
        : evalText;
};

/** Stellung, wenn der Gegner das Opfer annimmt. */
const afterAccepting = (move, sacrifice) => {
  const chess = new Chess(move.after);
  chess.move({ from: sacrifice.cap.slice(0, 2), to: sacrifice.cap.slice(2, 4), promotion: sacrifice.cap[4] });
  return chess;
};

/** Lässt Stockfish ausrechnen, was nach Annahme des Opfers passiert. */
export async function resolveSacrifice(sacrifice, move, depth = 13) {
  if (sacrifice.line != null) {
    return false;
  }
  const chess = afterAccepting(move, sacrifice);

  if (chess.isGameOver()) {
    sacrifice.line = "";
    sacrifice.evc = { c: 0 };
    return true;
  }

  const evaluated = await trainerEngine().evaluate(chess.fen(), depth);
  const sign = move.color === "w" ? 1 : -1;

  sacrifice.evc = evaluated.mate != null ? { m: evaluated.mate * sign } : { c: evaluated.cp * sign };
  sacrifice.line = evaluated.pv.join(" ");

  return true;
}

/** Erklärt ein Opfer in einem kurzen Absatz. */
export function brilliantText(
  sacrifice,
  move,
  { me: isMe = true, reply = null, evAfter: evalAfter = null } = {},
) {
  const color = move.color;
  const sentences = [];
  const subject = isMe ? t("du") : t("dein Gegner");

  sentences.push(
    sacrifice.sq === move.to
      ? t`Mit ${figurine(move.san)} ${isMe ? t("stellst") : t("stellt")} ${subject} ${t(PIECE_ACC[sacrifice.type])} auf ${sacrifice.sq} scheinbar ein.`
      : t`Mit ${figurine(move.san)} lässt ${subject} ${t(PIECE_ACC[sacrifice.type])} auf ${sacrifice.sq} hängen.`,
  );

  const san = figurine(firstMoveText(move.after, sacrifice.cap));
  const ifTaken = isMe ? t`Nimmt der Gegner mit ${san}` : t`Nimmst du mit ${san}`;

  if (sacrifice.line != null) {
    const fen = afterAccepting(move, sacrifice).fen();
    const lineMoves = sacrifice.line ? sacrifice.line.split(" ") : [];
    const lineAsText = lineMoves.length ? lineText(fen, lineMoves, 5) : "";
    const isMating = sacrifice.evc.m != null && (color === "w" ? sacrifice.evc.m > 0 : sacrifice.evc.m < 0);
    const gain = lineMoves.length ? materialAfterLine(fen, lineMoves, color, 3, 9) : 0;

    if (lineMoves.length) {
      if (isMating) {
        sentences.push(
          t`${ifTaken}, ${isMe ? t("setzt du") : t("setzt er")} in ${Math.abs(sacrifice.evc.m)} ${Math.abs(sacrifice.evc.m) === 1 ? t("Zug") : t("Zügen")} matt: ${lineAsText}.`,
        );
      } else if (gain >= PIECE_VALUE[sacrifice.type]) {
        sentences.push(
          t`${ifTaken}, ${isMe ? t("holst du dir") : t("holt er sich")} mit ${lineAsText} mehr Material zurück, als ${isMe ? t("du gegeben hast") : t("er gegeben hat")}.`,
        );
      } else if (winPercent(sacrifice.evc, color) >= 50) {
        sentences.push(
          t`${ifTaken}, folgt ${lineAsText}. ${isMe ? t("Dein") : t("Sein")} Spiel ist dann mehr wert als ${t(PIECE_NOM[sacrifice.type])}${isMe ? t` (Bewertung ${evalFor(sacrifice.evc, color)})` : ""}.`,
        );
      } else {
        sentences.push(t`${ifTaken}, geht es mit ${lineAsText} weiter.`);
      }
    } else {
      sentences.push(t`${ifTaken}, ist die Partie sofort vorbei.`);
    }
  } else {
    sentences.push(t("Das Opfer ist aber vergiftet."));
  }

  if (reply && reply.slice(0, 4) !== sacrifice.cap.slice(0, 4)) {
    sentences.push(
      t`Stockfish würde das Opfer gar nicht annehmen und lieber ${figurine(firstMoveText(move.after, reply))} spielen.`,
    );
  }

  sentences.push(
    isMe && evalAfter
      ? t`Es war der beste Zug in der Stellung, Bewertung danach ${evalFor(evalAfter, color)}.`
      : t("Es war der beste Zug in der Stellung."),
  );

  return sentences.join(" ");
}
