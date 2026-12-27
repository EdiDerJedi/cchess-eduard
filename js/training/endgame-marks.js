// endgame-marks.js
//
// Eingefärbte Hilfsfelder im Endspieltraining.

import { t } from "../core/i18n.js";
import { Chess } from "../vendor/chess.js";

export const toCoords = (square) => [square.charCodeAt(0) - 97, +square[1] - 1];
const toSquare = (file, rank) =>
  file >= 0 && file < 8 && rank >= 0 && rank < 8 ? "abcdefgh"[file] + (rank + 1) : null;

/** Feld der ersten passenden Figur. */
export const findPiece = (chess, color, type) => {
  for (const row of chess.board()) {
    for (const piece of row) {
      if (piece && piece.color === color && piece.type === type) {
        return piece.square;
      }
    }
  }
  return null;
};

/** Alle Felder, die der gegnerische König noch erreichen kann. */
function kingBox(chess, color) {
  const enemy = color === "w" ? "b" : "w";
  const square = findPiece(chess, enemy, "k");
  const copy = new Chess(chess.fen(), { skipValidation: true });

  copy.remove(square);
  const visited = new Set([square]);
  const open = [square];

  while (open.length) {
    const [file, rank] = toCoords(open.pop());
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        const square = toSquare(file + i, rank + j);
        if (square && !visited.has(square) && !copy.isAttacked(square, color)) {
          visited.add(square);
          open.push(square);
        }
      }
    }
  }

  return [...visited];
}

/** Quadrat des Bauern: Kommt der König hinein, holt er den Bauern ein. */
function pawnSquare(chess) {
  const pawn = chess
    .board()
    .flat()
    .find((piece) => piece && piece.type === "p");

  if (!pawn) {
    return [];
  }
  const isWhite = pawn.color === "w";
  const [file, rank] = toCoords(pawn.square);
  const king = toCoords(findPiece(chess, isWhite ? "b" : "w", "k"));
  const startRank = rank === (isWhite ? 1 : 6) ? rank + (isWhite ? 1 : -1) : rank;
  const stepsToGo = isWhite ? 7 - startRank : startRank;
  const direction = king[0] >= file ? 1 : -1;
  const squares = [];

  for (let i = 0; i <= stepsToGo; i++) {
    for (let j = 0; j <= stepsToGo; j++) {
      const square = toSquare(file + direction * i, isWhite ? startRank + j : startRank - j);
      if (square) {
        squares.push(square);
      }
    }
  }

  return squares;
}

/** Schlüsselfelder: Erreicht der eigene König eines davon, läuft der Bauer durch. */
export function keySquares(chess) {
  const pawn = chess
    .board()
    .flat()
    .find((piece) => piece && piece.type === "p");

  if (!pawn) {
    return [];
  }
  const direction = pawn.color === "w" ? 1 : -1;
  const [file, rank] = toCoords(pawn.square);
  const relativeRank = direction > 0 ? rank : 7 - rank;
  const squares = [];

  // Randbauer: nur die zwei Felder auf der Nachbarlinie vor der Umwandlung
  if (file === 0 || file === 7) {
    const neighborFile = file === 0 ? 1 : 6;
    return [toSquare(neighborFile, direction > 0 ? 6 : 1), toSquare(neighborFile, direction > 0 ? 7 : 0)];
  }

  // Zwei Reihen vor dem Bauern, auf der fünften Reihe auch direkt davor, danach nur noch direkt davor
  const rankOffsets = relativeRank <= 3 ? [2] : relativeRank === 4 ? [1, 2] : [1];

  for (const rankOffset of rankOffsets) {
    for (const item of [-1, 0, 1]) {
      const square = toSquare(file + item, rank + direction * rankOffset);
      if (square) {
        squares.push(square);
      }
    }
  }

  return squares;
}

/** Markierungen für das Brett: Feld → CSS-Klasse. */
export function helpMarks(lesson, chess, color) {
  const marks = {};

  if (lesson.hilfe === "kasten") {
    for (const item of kingBox(chess, color)) {
      marks[item] = "zone";
    }
  }

  if (lesson.hilfe === "quadrat") {
    for (const item of pawnSquare(chess)) {
      marks[item] = "zone";
    }
  }

  if (lesson.hilfe === "schluessel") {
    for (const item of keySquares(chess)) {
      marks[item] = "key";
    }
  }

  return marks;
}

export const HELP_LABELS = {
  kasten: t("Kasten des Königs"),
  quadrat: t("Quadrat des Bauern"),
  schluessel: t("Schlüsselfelder"),
};
