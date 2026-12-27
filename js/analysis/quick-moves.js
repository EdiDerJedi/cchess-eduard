// quick-moves.js
//
// Liest die Züge einer Partie viel schneller als chess.js. Das Ergebnis ist genau dasselbe.
//
// chess.js sucht für jeden Zug mehrmals alle erlaubten Züge der Stellung. Bei über tausend Partien dauert das
// Sekunden. Hier wird nur geprüft, welche Figur den geschriebenen Zug machen kann.
//
// Im Zweifel liefert quickMoves() null, dann liest chess.js die Partie: bei Varianten, Kommentarzeichen, eigener
// Startstellung, ungewohnter Schreibweise oder unerlaubten Zügen.

import { Chess, Move } from "../vendor/chess.js";

const FILES = "abcdefgh";

// Felder sind Zahlen von 0 (a8) bis 63 (h1)
const NAMES = Array.from({ length: 64 }, (_, square) => FILES[square & 7] + (8 - (square >> 3)));
const squareOf = (name) => (8 - name[1]) * 8 + FILES.indexOf(name[0]);

const STRAIGHT = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];
const DIAGONAL = [
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];
const KNIGHT = [
  [1, 2],
  [2, 1],
  [-1, 2],
  [-2, 1],
  [1, -2],
  [2, -1],
  [-1, -2],
  [-2, -1],
];

/** Alle Felder in jeder Richtung, je Startfeld. far = nicht nur ein Schritt. */
const linesFrom = (directions, far) =>
  NAMES.map((_, square) =>
    directions
      .map(([x, y]) => {
        const line = [];
        let file = (square & 7) + x;
        let row = (square >> 3) + y;

        while (file >= 0 && file < 8 && row >= 0 && row < 8) {
          line.push(row * 8 + file);
          if (!far) {
            break;
          }
          file += x;
          row += y;
        }
        return line;
      })
      .filter((line) => line.length),
  );

const LINES = {
  n: linesFrom(KNIGHT, false),
  b: linesFrom(DIAGONAL, true),
  r: linesFrom(STRAIGHT, true),
  q: linesFrom([...STRAIGHT, ...DIAGONAL], true),
  k: linesFrom([...STRAIGHT, ...DIAGONAL], false),
};

/** Rochaderecht, das verfällt, wenn auf diesem Feld gezogen oder geschlagen wird. */
const RIGHTS_LOST = { 0: "q", 4: "kq", 7: "k", 56: "Q", 60: "KQ", 63: "K" };

const MOVE_PATTERN = /^(?:([NBRQK])([a-h]?[1-8]?)(x?)|(?:([a-h])x)?)([a-h][1-8])(?:=([NBRQ]))?([+#]?)$/;
const CASTLE_PATTERN = /^O-O(-O)?([+#]?)$/;
const RESULT_PATTERN = /^(?:1-0|0-1|1\/2-1\/2|\*)$/;

/** Die geschriebenen Züge ohne Kopfzeilen, Uhrzeiten und Zugnummern. null, wenn mehr darin steht. */
function sansOf(pgn) {
  if (!pgn || /\[\s*(?:fen|setup)\b/i.test(pgn)) {
    return null;
  }

  const sans = pgn
    .replace(/^\s*(?:\[[^\n]*\]\s*?(?:\n\s*|$))+/, "")
    .replace(/\{[^}]*\}/g, " ")
    .replace(/\b\d+\.+/g, " ")
    .split(/\s+/)
    .filter(Boolean);

  return RESULT_PATTERN.test(sans.pop() ?? "") ? sans : null;
}

/** Das Brett während einer Partie. Weiße Figuren sind Großbuchstaben, leere Felder "". */
class Position {
  board = [..."rnbqkbnrpppppppp", ...Array(32).fill(""), ..."PPPPPPPPRNBQKBNR"];
  isWhite = true;
  castling = "KQkq";
  epSquare = -1;
  halfMoves = 0;
  moveNumber = 1;
  kings = { true: 60, false: 4 };

  /** Buchstabe einer Figur in der Farbe der Seite. */
  letter(type, isWhite = this.isWhite) {
    return isWhite ? type.toUpperCase() : type;
  }

  isEnemy(square) {
    const piece = this.board[square];
    return piece !== "" && (piece < "a") !== this.isWhite;
  }

  /** Felder, von denen aus eine Figur dieser Art dieses Feld erreicht. */
  origins(type, square, piece) {
    const found = [];
    for (const line of LINES[type][square]) {
      for (const from of line) {
        if (this.board[from]) {
          if (this.board[from] === piece) {
            found.push(from);
          }
          break;
        }
      }
    }
    return found;
  }

  /** Greift diese Farbe das Feld an? */
  isAttacked(square, byWhite) {
    // Weiße Bauern schlagen nach oben, ihr Startfeld liegt also eine Reihe darunter
    const row = (square >> 3) + (byWhite ? 1 : -1);
    const pawn = this.letter("p", byWhite);

    for (const file of [(square & 7) - 1, (square & 7) + 1]) {
      if (row >= 0 && row < 8 && file >= 0 && file < 8 && this.board[row * 8 + file] === pawn) {
        return true;
      }
    }

    const knight = this.letter("n", byWhite);
    const queen = this.letter("q", byWhite);
    const king = this.letter("k", byWhite);

    return (
      LINES.n[square].some(([from]) => this.board[from] === knight) ||
      this.isSeen(LINES.r[square], this.letter("r", byWhite), queen, king) ||
      this.isSeen(LINES.b[square], this.letter("b", byWhite), queen, king)
    );
  }

  /** Steht auf einer dieser Linien als Erstes eine der Figuren? Der König zählt nur direkt daneben. */
  isSeen(lines, piece, queen, king) {
    for (const line of lines) {
      for (let i = 0; i < line.length; i++) {
        const found = this.board[line[i]];
        if (found) {
          if (found === piece || found === queen || (i === 0 && found === king)) {
            return true;
          }
          break;
        }
      }
    }
    return false;
  }

  /** Bliebe der eigene König nach diesem Zug im Schach? */
  exposesKing(from, to, captureSquare = to) {
    const { board } = this;
    const piece = board[from];
    const captured = board[captureSquare];
    board[captureSquare] = "";
    board[from] = "";
    board[to] = piece;

    const king = piece === this.letter("k") ? to : this.kings[this.isWhite];
    const isInCheck = this.isAttacked(king, !this.isWhite);

    board[to] = "";
    board[from] = piece;
    board[captureSquare] = captured;
    return isInCheck;
  }

  /** Startfeld eines Figurenzugs. -1, wenn er nicht erlaubt oder nicht wie üblich geschrieben ist. */
  pieceOrigin(type, hint, to) {
    const origins = this.origins(type, to, this.letter(type)).filter((from) => !this.exposesKing(from, to));
    const fits = origins.filter((from) => [...hint].every((sign) => NAMES[from].includes(sign)));
    if (fits.length !== 1) {
      return -1;
    }

    // Linie, Reihe oder beides steht nur da, wenn es nötig ist
    const [from] = fits;
    const others = origins.filter((other) => other !== from);
    const sameRow = others.some((other) => other >> 3 === from >> 3);
    const sameFile = others.some((other) => (other & 7) === (from & 7));
    const [file, row] = NAMES[from];
    const usual = !others.length ? "" : sameFile ? (sameRow ? file + row : row) : file;
    return hint === usual ? from : -1;
  }

  /** Startfeld eines Bauernzugs, sonst -1. fromFile steht nur beim Schlagen da. */
  pawnOrigin(fromFile, to) {
    const { board } = this;
    const pawn = this.letter("p");
    const back = this.isWhite ? 8 : -8;
    let from = to + back;

    if (from < 0 || from > 63) {
      return -1;
    }

    if (fromFile) {
      const file = FILES.indexOf(fromFile);
      from += file - (to & 7);
      if (Math.abs(file - (to & 7)) !== 1 || !(this.isEnemy(to) || to === this.epSquare)) {
        return -1;
      }
    } else if (board[to]) {
      return -1;
    } else if (!board[from] && to >> 3 === (this.isWhite ? 4 : 3)) {
      from += back;
    }

    const captureSquare = fromFile && !board[to] ? to + back : to;
    return board[from] === pawn && !this.exposesKing(from, to, captureSquare) ? from : -1;
  }

  /** Rochade: Recht vorhanden, Weg frei, König zieht nicht durch ein Schach. */
  canCastle(isLong) {
    const king = this.kings[this.isWhite];
    const between = isLong ? [king - 1, king - 2, king - 3] : [king + 1, king + 2];
    return (
      this.castling.includes(this.letter(isLong ? "q" : "k")) &&
      between.every((square) => !this.board[square]) &&
      [king, ...between.slice(0, 2)].every((square) => !this.isAttacked(square, !this.isWhite))
    );
  }

  /** Feld für en passant, aber nur, wenn das Schlagen wirklich erlaubt ist. So schreibt es auch chess.js. */
  epName() {
    const { epSquare } = this;
    if (epSquare < 0) {
      return "-";
    }
    const back = this.isWhite ? 8 : -8;
    const canCapture = [-1, 1].some((side) => {
      const file = (epSquare & 7) + side;
      const from = epSquare + back + side;
      return (
        file >= 0 &&
        file < 8 &&
        this.board[from] === this.letter("p") &&
        !this.exposesKing(from, epSquare, epSquare + back)
      );
    });
    return canCapture ? NAMES[epSquare] : "-";
  }

  fen() {
    let text = "";
    let empty = 0;

    for (let square = 0; square < 64; square++) {
      const piece = this.board[square];
      if (piece) {
        text += (empty || "") + piece;
        empty = 0;
      } else {
        empty++;
      }
      if ((square & 7) === 7) {
        text += (empty || "") + (square < 63 ? "/" : "");
        empty = 0;
      }
    }

    return `${text} ${this.isWhite ? "w" : "b"} ${this.castling || "-"} ${this.epName()} ${this.halfMoves} ${this.moveNumber}`;
  }

  /** Führt einen geprüften Zug aus. */
  play({ type, from, to, promotion, isCapture, isEnPassant, castle }) {
    const { board, isWhite } = this;
    const back = isWhite ? 8 : -8;

    board[to] = this.letter(promotion || type);
    board[from] = "";
    if (isEnPassant) {
      board[to + back] = "";
    }
    if (castle) {
      const [rookFrom, rookTo] = castle === "q" ? [to - 2, to + 1] : [to + 1, to - 1];
      board[rookTo] = board[rookFrom];
      board[rookFrom] = "";
    }
    if (type === "k") {
      this.kings[isWhite] = to;
    }
    for (const right of (RIGHTS_LOST[from] || "") + (RIGHTS_LOST[to] || "")) {
      this.castling = this.castling.replace(right, "");
    }

    this.epSquare = type === "p" && Math.abs(from - to) === 16 ? to + back : -1;
    this.halfMoves = type === "p" || isCapture ? 0 : this.halfMoves + 1;
    this.moveNumber += isWhite ? 0 : 1;
    this.isWhite = !isWhite;
  }

  /** Prüft einen geschriebenen Zug. null, wenn er nicht erlaubt oder ungewohnt geschrieben ist. */
  parse(san) {
    const castling = san.match(CASTLE_PATTERN);

    if (castling) {
      const isLong = !!castling[1];
      const from = this.kings[this.isWhite];
      return this.canCastle(isLong)
        ? {
            type: "k",
            from,
            to: from + (isLong ? -2 : 2),
            castle: isLong ? "q" : "k",
            flags: isLong ? "q" : "k",
          }
        : null;
    }

    const parts = san.match(MOVE_PATTERN);
    if (!parts) {
      return null;
    }
    const [, letter, hint, cross, pawnFile, target, promotionLetter] = parts;
    const type = letter ? letter.toLowerCase() : "p";
    const promotion = promotionLetter?.toLowerCase();
    const to = squareOf(target);
    const isLastRow = to < 8 || to > 55;

    if (type === "p" ? !!promotion !== isLastRow : promotion || !!cross !== this.isEnemy(to)) {
      return null;
    }
    if (type !== "p" && this.board[to] && !cross) {
      return null;
    }

    const from = type === "p" ? this.pawnOrigin(pawnFile, to) : this.pieceOrigin(type, hint, to);
    if (from < 0) {
      return null;
    }

    const isCapture = !!(cross || pawnFile);
    const isEnPassant = !!pawnFile && !this.board[to];
    const captured = isEnPassant ? "p" : isCapture ? this.board[to].toLowerCase() : undefined;
    const isBigPawn = type === "p" && Math.abs(from - to) === 16;
    const flags =
      (isEnPassant ? "e" : isCapture ? "c" : isBigPawn ? "b" : "n") + (promotion ? "p" : "");

    return { type, from, to, promotion, captured, isCapture, isEnPassant, flags };
  }
}

/**
 * Die Züge einer Partie mit denselben Feldern wie chess.history({ verbose: true }), auf Wunsch nur die ersten.
 * null heißt: Diese Partie muss chess.js lesen.
 */
export function quickMoves(pgn, maxPlies = Infinity) {
  const sans = sansOf(pgn);
  if (!sans) {
    return null;
  }

  const position = new Position();
  const moves = [];
  let before = position.fen();

  for (let ply = 0; ply < sans.length && ply < maxPlies; ply++) {
    const san = sans[ply];
    const move = position.parse(san);
    if (!move) {
      return null;
    }
    const color = position.isWhite ? "w" : "b";
    position.play(move);

    // Das Zeichen für Schach muss stimmen. Matt gibt es nur im letzten Zug, dort sieht chess.js nach
    const isCheck = position.isAttacked(position.kings[position.isWhite], !position.isWhite);
    const isLast = ply === sans.length - 1;
    const isRight = !isCheck
      ? !/[+#]$/.test(san)
      : isLast
        ? new Chess(before).move(san).san === san
        : san.endsWith("+");
    if (!isRight) {
      return null;
    }

    const after = position.fen();
    const from = NAMES[move.from];
    const to = NAMES[move.to];

    moves.push(
      Object.assign(Object.create(Move.prototype), {
        color,
        piece: move.type,
        from,
        to,
        san,
        lan: from + to + (move.promotion || ""),
        before,
        after,
        flags: move.flags,
        ...(move.captured && { captured: move.captured }),
        ...(move.promotion && { promotion: move.promotion }),
      }),
    );
    before = after;
  }

  return moves;
}

const SAN_START = /^(?:[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8]|[O0]-[O0])/;

/**
 * Anzahl der Züge wie in der Zugliste: Weiß und Schwarz zusammen zählen als einer. Ohne Züge 0.
 * Zählt nur den Text, ohne die Züge zu prüfen. Das reicht für die Partienliste und kostet kaum Zeit.
 */
export function countMoves(pgn) {
  let text = (pgn || "")
    .replace(/^\s*\[.*\]\s*$/gm, " ")
    .replace(/\{[^}]*\}/g, " ")
    .replace(/;.*$/gm, " ");

  // Varianten können weitere Varianten enthalten, deshalb von innen nach außen entfernen
  while (/\([^()]*\)/.test(text)) {
    text = text.replace(/\([^()]*\)/g, " ");
  }

  const sans = text
    .replace(/\d+\.+/g, " ")
    .split(/\s+/)
    .filter((part) => SAN_START.test(part));

  return Math.ceil(sans.length / 2);
}
