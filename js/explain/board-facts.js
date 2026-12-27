// board-facts.js
//
// Bausteine der Erklärungen: Was ist auf dem Brett los?
// Erkennt hängende Figuren, Gabeln, Fesselungen, Spieße, Abzüge und Mattdrohungen.
// Einige Helfer nutzen interne Methoden von chess.js (Unterstrich am Anfang), weil sie deutlich schneller sind.

import { t } from "../core/i18n.js";
import { Chess } from "../vendor/chess.js";
import { forkTargets, parseUci, PIECE_VALUE } from "../analysis/notation.js";

const fileOf = (square) => square.charCodeAt(0) - 97;
const rankOf = (square) => +square[1] - 1;
const squareAt = (file, rank) =>
  file >= 0 && file < 8 && rank >= 0 && rank < 8 ? "abcdefgh"[file] + (rank + 1) : null;
export const opposite = (color) => (color === "w" ? "b" : "w");

/** Alle Figuren auf dem Brett, auf Wunsch nur eine Farbe. */
export const piecesOf = (chess, color) =>
  chess
    .board()
    .flat()
    .filter((row) => row && (!color || row.color === color));

/** Dieselbe Stellung mit der anderen Seite am Zug, um Drohungen zu finden. */
export function passTurn(fen) {
  const parts = fen.split(" ");
  parts[1] = opposite(parts[1]);
  parts[3] = "-";

  try {
    return new Chess(parts.join(" "));
  } catch {
    return null;
  }
}

const toInternal = (square) => (8 - +square[1]) * 16 + square.charCodeAt(0) - 97;
const fromInternal = (index) => "abcdefgh"[index & 15] + (8 - (index >> 4));

const EN_PASSANT_FLAG = 8;

const legalMoves = (chess, options = {}) => chess._moves({ legal: true, ...options });

/** Führt einen internen Zug aus, ruft fn auf und nimmt ihn zurück. */
function tryMove(chess, move, fn) {
  const _turn = chess._turn;
  chess._makeMove(move);
  const result = chess._isKingAttacked(_turn) ? undefined : fn();
  chess._undoMove();

  return result;
}

/** Bester Materialgewinn durch Schlagen auf diesem Feld. */
export function captureGain(chess, square, depth = 0) {
  if (depth > 8) {
    return 0;
  }
  const target = toInternal(square);
  const captures = [];

  for (const attacker of chess.attackers(square, chess._turn)) {
    for (const item of chess._moves({ legal: false, square: attacker })) {
      if (item.to === target && item.captured && !(item.flags & EN_PASSANT_FLAG)) {
        captures.push(item);
      }
    }
  }

  captures.sort(
    (a, b) => PIECE_VALUE[a.piece] - PIECE_VALUE[b.piece] || (b.promotion === "q") - (a.promotion === "q"),
  );

  for (const move of captures) {
    const gain = tryMove(
      chess,
      move,
      () =>
        PIECE_VALUE[move.captured] +
        (move.promotion ? PIECE_VALUE[move.promotion] - 1 : 0) -
        captureGain(chess, square, depth + 1),
    );
    if (gain !== undefined) {
      return Math.max(0, gain);
    }
  }

  return 0;
}

/** Figuren einer Farbe, die der Gegner mit Gewinn schlagen kann. */
export function findHanging(fen, color, minGain = 1) {
  const chess = fen.split(" ")[1] === opposite(color) ? new Chess(fen) : passTurn(fen);
  if (!chess) {
    return [];
  }
  const hanging = [];

  for (const piece of piecesOf(chess, color)) {
    if (piece.type === "k") {
      continue;
    }
    const attackers = chess.attackers(piece.square, opposite(color));
    const gain = attackers.length ? captureGain(chess, piece.square) : 0;
    if (gain >= minGain) {
      hanging.push({ sq: piece.square, type: piece.type, gain, by: attackers });
    }
  }

  return hanging.sort((a, b) => b.gain - a.gain);
}

/**
 * Sucht ein Matt in einem Zug. Nutzt interne Funktionen von chess.js (_makeMove, _undoMove),
 * weil das viel schneller ist als der übliche Weg.
 */
function mateInOne(chess) {
  for (const move of legalMoves(chess)) {
    chess._makeMove(move);
    const isMate = chess._isKingAttacked(chess._turn) && !legalMoves(chess).length;
    chess._undoMove();

    if (isMate) {
      return new Chess(chess.fen()).move({
        from: fromInternal(move.from),
        to: fromInternal(move.to),
        promotion: move.promotion,
      });
    }
  }
  return null;
}

const DIRECTIONS = {
  b: [
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ],
  r: [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ],
};

DIRECTIONS.q = [...DIRECTIONS.b, ...DIRECTIONS.r];

/** Felder in einer Richtung bis zum Brettrand. */
function* squaresAlong(square, [fileStep, rankStep]) {
  for (
    let i = fileOf(square) + fileStep, j = rankOf(square) + rankStep;
    squareAt(i, j);
    i += fileStep, j += rankStep
  ) {
    yield squareAt(i, j);
  }
}

/** Fesselung oder Spieß durch die Figur auf diesem Feld. */
function findPinOrSkewer(chess, square) {
  const piece = chess.get(square);
  if (!piece || !DIRECTIONS[piece.type]) {
    return null;
  }
  let best = null;

  for (const item of DIRECTIONS[piece.type]) {
    let front = null;
    for (const entry of squaresAlong(square, item)) {
      const found = chess.get(entry);

      if (!found) {
        continue;
      }
      if (found.color === piece.color) {
        break;
      }

      if (!front) {
        front = { ...found, sq: entry };
        continue;
      }

      // Zwei gegnerische Figuren in einer Linie: front steht vorn, back dahinter
      const frontPiece = front;
      const back = { ...found, sq: entry };
      const valueOf = (type) => (type === "k" ? 100 : PIECE_VALUE[type]);

      if (frontPiece.type === "p" || back.type === "p") {
        break;
      }

      if (
        valueOf(back.type) > valueOf(frontPiece.type) &&
        (back.type === "k" ||
          PIECE_VALUE[back.type] > PIECE_VALUE[piece.type] ||
          !chess.attackers(back.sq, back.color).length)
      ) {
        const pin = { kind: "pin", front: frontPiece, back, w: valueOf(back.type) };
        if (!best || pin.w > best.w) {
          best = pin;
        }
      } else if (
        valueOf(frontPiece.type) > valueOf(back.type) &&
        PIECE_VALUE[back.type] >= 3 &&
        (frontPiece.type === "k" || PIECE_VALUE[frontPiece.type] > PIECE_VALUE[piece.type]) &&
        (PIECE_VALUE[back.type] > PIECE_VALUE[piece.type] ||
          !chess.attackers(back.sq, back.color).some((attacker) => attacker !== frontPiece.sq))
      ) {
        const skewer = { kind: "skewer", front: frontPiece, back, w: valueOf(frontPiece.type) };
        if (!best || skewer.w > best.w) {
          best = skewer;
        }
      }

      break;
    }
  }

  return best;
}

/** „e-Linie“, „4. Reihe“, „Diagonale“ oder null. */
export function lineName(from, to) {
  if (fileOf(from) === fileOf(to)) {
    return t`${from[0]}-Linie`;
  }
  return rankOf(from) === rankOf(to)
    ? t`${from[1]}. Reihe`
    : Math.abs(fileOf(from) - fileOf(to)) === Math.abs(rankOf(from) - rankOf(to))
      ? t("Diagonale")
      : null;
}

/** Felder zwischen zwei Feldern auf derselben Linie, Reihe oder Diagonale. */
const squaresBetween = (from, to) => {
  const fileStep = Math.sign(fileOf(to) - fileOf(from));
  const rankStep = Math.sign(rankOf(to) - rankOf(from));
  const squares = [];
  if (!lineName(from, to)) {
    return squares;
  }

  for (
    let i = fileOf(from) + fileStep, j = rankOf(from) + rankStep;
    squareAt(i, j) && squareAt(i, j) !== to;
    i += fileStep, j += rankStep
  ) {
    squares.push(squareAt(i, j));
  }

  return squares;
};

export const isBetween = (from, to, square) => squaresBetween(from, to).includes(square);

const HOME_SQUARES = {
  w: { n: ["b1", "g1"], b: ["c1", "f1"], r: ["a1", "h1"], q: ["d1"] },
  b: { n: ["b8", "g8"], b: ["c8", "f8"], r: ["a8", "h8"], q: ["d8"] },
};

/** Leichtfiguren, die noch auf dem Startfeld stehen. */
export const undevelopedCount = (chess, color) =>
  ["n", "b"].reduce(
    (sum, item) =>
      sum +
      HOME_SQUARES[color][item].filter((entry) => {
        const piece = chess.get(entry);
        return piece && piece.type === item && piece.color === color;
      }).length,
    0,
  );

export const totalMaterial = (chess) =>
  piecesOf(chess).reduce((sum, piece) => sum + (piece.type === "p" ? 0 : PIECE_VALUE[piece.type]), 0);

/** Freibauer: kein gegnerischer Bauer vor ihm, weder auf seiner noch auf einer Nachbarlinie. */
function isPassed(chess, square, color) {
  const file = fileOf(square);
  const rank = rankOf(square);
  const direction = color === "w" ? 1 : -1;

  for (let i = file - 1; i <= file + 1; i++) {
    for (let j = rank + direction; j >= 0 && j < 8; j += direction) {
      const squareAhead = squareAt(i, j);
      const piece = squareAhead && chess.get(squareAhead);
      if (piece && piece.type === "p" && piece.color !== color) {
        return false;
      }
    }
  }

  return true;
}

const balance = (chess, color) =>
  piecesOf(chess).reduce((sum, piece) => sum + (piece.color === color ? 1 : -1) * PIECE_VALUE[piece.type], 0);

/** Alles Wichtige zu einem Zug: Schach, Schlagen, Gabel, Fesselung, Drohungen … */
export function moveFacts(fen, uci, previousMove = null) {
  const chess = new Chess(fen);
  const after = new Chess(fen);
  const move = after.move(parseUci(uci));
  const color = move.color;
  const opponent = opposite(color);

  const facts = {
    mv: move,
    before: chess,
    after,
    color,
    opp: opponent,
    check: after.inCheck(),
    mate: after.isCheckmate(),
    stale: after.isStalemate(),
  };

  // Schlagen: Was bringt es, wenn der Gegner zurückschlägt?
  if (move.captured) {
    const recaptureGain = captureGain(after, move.to);
    const capturedSquare = move.isEnPassant?.() ? move.to[0] + move.from[1] : move.to;

    facts.capture = {
      type: move.captured,
      sq: capturedSquare,
      guards: chess.attackers(capturedSquare, opponent).length,
      gain: PIECE_VALUE[move.captured] - recaptureGain,
      back: !!previousMove && previousMove.captured && previousMove.to === move.to,
      same:
        move.captured === move.piece || (PIECE_VALUE[move.captured] === 3 && PIECE_VALUE[move.piece] === 3),
      lost: recaptureGain > 0,
    };
  }

  if (facts.mate) {
    return facts;
  }
  if (move.promotion) {
    facts.promotion = move.promotion;
  }
  if (move.isKingsideCastle?.() || move.isQueensideCastle?.()) {
    facts.castle = move.isKingsideCastle() ? "kurz" : "lang";
  }

  // Gabel, Fesselung und Spieß
  const fork = forkTargets(after, move.to);

  if (fork.length) {
    facts.fork = fork;
  }
  const pinOrSkewer = findPinOrSkewer(after, move.to);

  if (pinOrSkewer && !(fork.length && pinOrSkewer.kind === "pin")) {
    facts.line = pinOrSkewer;
  }

  // Abzug: Der Zug hat die Linie für eine andere eigene Figur frei gemacht
  for (const piece of piecesOf(after, color)) {
    if (piece.square !== move.to && DIRECTIONS[piece.type]) {
      for (const target of piecesOf(after, opponent)) {
        if (
          target.type !== "p" &&
          isBetween(piece.square, target.square, move.from) &&
          after.attackers(target.square, color).includes(piece.square) &&
          !(
            target.type !== "k" &&
            PIECE_VALUE[target.type] <= PIECE_VALUE[piece.type] &&
            after.attackers(target.square, opponent).length
          )
        ) {
          if (
            !facts.discovered ||
            PIECE_VALUE[target.type] > PIECE_VALUE[facts.discovered.target.type] ||
            target.type === "k"
          ) {
            facts.discovered = { by: piece, target };
          }
        }
      }
    }
  }

  // Drohung: Was ginge, wenn der Gegner einfach aussetzen würde?
  const canPass = !facts.check;
  const passedPosition = canPass ? passTurn(move.after) : null;

  if (passedPosition) {
    const mateThreat = mateInOne(passedPosition);
    if (mateThreat) {
      if (!(!chess.inCheck() && mateInOne(chess))) {
        facts.mateThreat = mateThreat;
      }
    }
  }

  // Gegnerische Figuren, die erst durch diesen Zug hängen
  const hanging = findHanging(move.after, opponent, 2);
  const hangingBefore = new Set(findHanging(fen, opponent, 2).map((item) => item.sq));

  facts.wins = hanging.filter((item) => !hangingBefore.has(item.sq) && item.sq !== move.to);

  // Gefangen: Eine dieser Figuren hat kein sicheres Feld mehr
  for (const piece of facts.wins) {
    if (PIECE_VALUE[piece.type] < 3 || facts.check) {
      continue;
    }
    if (
      !legalMoves(after, { square: piece.sq }).some(
        (move) =>
          (move.captured && PIECE_VALUE[move.captured] >= PIECE_VALUE[piece.type]) ||
          tryMove(after, move, () => captureGain(after, fromInternal(move.to)) < 2),
      )
    ) {
      facts.trapped = { sq: piece.sq, type: piece.type };
      break;
    }
  }

  // Die geschlagene Figur hat eine andere gedeckt
  if (move.captured) {
    for (const win of facts.wins) {
      if (chess.attackers(win.sq, opponent).includes(move.to)) {
        facts.undermines = win;
        break;
      }
    }
  }

  // Eigene Figuren, die vorher hingen und jetzt gerettet sind
  const wasHanging = findHanging(fen, color, 1);
  const stillHanging = new Map(findHanging(move.after, color, 1).map((item) => [item.sq, item.gain]));

  facts.wasHanging = wasHanging;
  const saves = wasHanging.find((item) => item.sq === move.from);

  if (saves && !stillHanging.has(move.to) && move.piece !== "k") {
    facts.saves = saves;
  }

  facts.guards = wasHanging
    .filter((item) => item.sq !== move.from && !((stillHanging.get(item.sq) || 0) >= item.gain))
    .map((item) => ({
      ...item,
      how:
        move.captured && item.by.includes(move.to)
          ? "takes"
          : after.attackers(item.sq, color).includes(move.to) &&
              !chess.attackers(item.sq, color).includes(move.from)
            ? "defends"
            : item.by.some((attacker) => isBetween(attacker, item.sq, move.to)) && !stillHanging.has(item.sq)
              ? "blocks"
              : "other",
    }));

  // Verhindert der Zug ein drohendes Matt?
  const beforePassed = chess.inCheck() ? null : passTurn(fen);
  const stopsMate = beforePassed && mateInOne(beforePassed);

  if (stopsMate && !mateInOne(after)) {
    facts.stopsMate = stopsMate;
  }

  // Schach abgewehrt: durch Königszug, Schlagen oder Dazwischenstellen
  if (chess.inCheck()) {
    facts.evades =
      move.piece === "k"
        ? "king"
        : facts.capture &&
            chess
              .attackers(piecesOf(chess, color).find((piece) => piece.type === "k").square, opponent)
              .includes(facts.capture.sq)
          ? "takes"
          : "blocks";
  }

  // Neu angegriffene Figuren, bei denen sich das Schlagen lohnt
  facts.attacks = piecesOf(after, opponent).filter(
    (piece) =>
      piece.type !== "k" &&
      after.attackers(piece.square, color).includes(move.to) &&
      !chess.attackers(piece.square, color).includes(move.from) &&
      (PIECE_VALUE[piece.type] > PIECE_VALUE[move.piece] ||
        !after.attackers(piece.square, opponent).length) &&
      !(fork.length && fork.some((item) => item.sq === piece.square)),
  );

  // Angebotener Abtausch gleich wertvoller Figuren
  if (!move.captured && !"pk".includes(move.piece)) {
    facts.offers =
      piecesOf(after, opponent).find(
        (piece) =>
          PIECE_VALUE[piece.type] === PIECE_VALUE[move.piece] &&
          piece.type !== "p" &&
          after.attackers(piece.square, color).includes(move.to) &&
          after.attackers(move.to, opponent).includes(piece.square) &&
          after.attackers(move.to, color).length,
      ) || null;
  }

  // Allgemeine Ziele: Entwicklung, Zentrum, Freibauer, offene Linie, vorletzte Reihe
  const moveNumber = chess.moveNumber();
  const isEndgame = totalMaterial(chess) <= 26;

  if (moveNumber <= 14 && HOME_SQUARES[color][move.piece]?.includes(move.from) && "nb".includes(move.piece)) {
    facts.develops = true;
  }
  if (move.piece === "p" && moveNumber <= 14 && /^[cdef][45]$/.test(move.to)) {
    facts.centre = true;
  }

  if (move.piece === "p" && moveNumber <= 12) {
    const bishopSquare = ["c1", "f1", "c8", "f8"].find((square) => {
      const piece = chess.get(square);
      return (
        piece?.type === "b" &&
        piece.color === color &&
        Math.abs(fileOf(square) - fileOf(move.from)) === 1 &&
        Math.abs(rankOf(square) - rankOf(move.from)) === 1
      );
    });
    if (bishopSquare && !legalMoves(chess, { square: bishopSquare }).length && !facts.centre) {
      facts.frees = bishopSquare;
    } else if (bishopSquare && facts.centre) {
      facts.freesToo = bishopSquare;
    }
  }

  if (
    move.piece === "p" &&
    isPassed(after, move.to, color) &&
    (isEndgame || (color === "w" ? rankOf(move.to) >= 4 : rankOf(move.to) <= 3))
  ) {
    facts.passedPawn = true;
  }

  if (move.piece === "r" && fileOf(move.from) !== fileOf(move.to)) {
    const pawnsOnFile = piecesOf(after).filter(
      (piece) => piece.type === "p" && fileOf(piece.square) === fileOf(move.to),
    );
    if (pawnsOnFile.length) {
      if (!pawnsOnFile.some((piece) => piece.color === color)) {
        facts.openFile = "halboffene";
      }
    } else {
      facts.openFile = "offene";
    }
  }

  if (
    "rq".includes(move.piece) &&
    rankOf(move.to) === (color === "w" ? 6 : 1) &&
    rankOf(move.from) !== rankOf(move.to)
  ) {
    facts.seventh = true;
  }

  // Fluchtfeld für den König hinter seinen Bauern
  const kingSquare = piecesOf(after, color).find((piece) => piece.type === "k").square;
  const homeRank = color === "w" ? 0 : 7;

  if (
    move.piece === "p" &&
    !isEndgame &&
    rankOf(kingSquare) === homeRank &&
    Math.abs(fileOf(kingSquare) - fileOf(move.from)) <= 1 &&
    rankOf(move.from) === (color === "w" ? 1 : 6) &&
    fileOf(kingSquare) !== 4 &&
    !legalMoves(chess, { piece: "k" }).length
  ) {
    facts.luft = true;
  }

  if (move.piece === "k" && isEndgame) {
    facts.kingUp = color === "w" ? rankOf(move.to) > rankOf(move.from) : rankOf(move.to) < rankOf(move.from);
  }

  // Abtauschen hilft der Seite mit mehr Material
  if (facts.capture?.same && facts.capture.lost && balance(chess, color) >= 3) {
    facts.trade = true;
  }

  return facts;
}
