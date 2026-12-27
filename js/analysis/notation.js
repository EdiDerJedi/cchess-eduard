// notation.js
//
// Schach-Schreibweisen: Figurennamen, Züge, Bewertungen.
// Bewertungen haben die Form { c: Centibauern } oder { m: Züge bis Matt }, immer aus Sicht von Weiß.

import { Chess } from "../vendor/chess.js";
import { fmtNumber } from "../core/util.js";

/** Wert der Figuren in Bauern. */
export const PIECE_VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

// Die Namen bleiben hier deutsch, weil Fehlertexte so gespeichert werden. Vor dem Anzeigen durch t() schicken
export const PIECE_NOM = {
  p: "der Bauer",
  n: "der Springer",
  b: "der Läufer",
  r: "der Turm",
  q: "die Dame",
  k: "der König",
};

export const PIECE_ACC = {
  p: "den Bauern",
  n: "den Springer",
  b: "den Läufer",
  r: "den Turm",
  q: "die Dame",
  k: "den König",
};

export const PIECE_NAME = { p: "Bauer", n: "Springer", b: "Läufer", r: "Turm", q: "Dame", k: "König" };

const FIGURINES = { K: "♔", Q: "♕", R: "♖", B: "♗", N: "♘" };

/** Ersetzt Figurenbuchstaben durch Symbole: Nf3 → ♘f3. */
export const figurine = (san) => (san || "").replace(/[KQRBN]/g, (match) => FIGURINES[match]);

/** Gewinnchance in Prozent für eine Farbe. */
export function winPercent(evaluation, color) {
  let chance;

  if (evaluation.m != null) {
    chance = evaluation.m > 0 || (evaluation.m === 0 && evaluation.w === "w") ? 100 : 0;
  } else {
    chance = 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * evaluation.c)) - 1);
  }

  return color === "w" ? chance : 100 - chance;
}

/** Bewertung für die Anzeige, z. B. +1,3 oder +M4. */
export function formatEval(evaluation) {
  if (!evaluation) {
    return "";
  }
  if (evaluation.stale) {
    return "½";
  }
  if (evaluation.m != null) {
    return evaluation.m === 0 ? "#" : (evaluation.m > 0 ? "+" : "−") + "M" + Math.abs(evaluation.m);
  }
  const pawns = evaluation.c / 100;

  return (pawns > 0 ? "+" : pawns < 0 ? "−" : "") + fmtNumber(Math.abs(pawns));
}

/** „e2e4“ → { from, to, promotion }. */
export const parseUci = (uci) => ({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });

/** Materialunterschied aus Sicht einer Farbe, in Bauern. */
function materialBalance(chess, color) {
  let balance = 0;

  for (const row of chess.board()) {
    for (const piece of row) {
      if (piece) {
        balance += (piece.color === color ? 1 : -1) * PIECE_VALUE[piece.type];
      }
    }
  }

  return balance;
}

/** Materialgewinn einer Zugfolge. Nach minPlies Halbzügen zählt sie nur weiter, solange geschlagen wird. */
export function materialAfterLine(fen, ucis, color, minPlies = 3, maxPlies = 10) {
  const chess = new Chess(fen);
  const balance = materialBalance(chess, color);

  for (let i = 0; i < ucis.length && i < maxPlies; i++) {
    const move = parseUci(ucis[i]);

    if (i >= minPlies) {
      const mover = chess.get(move.from);
      if (!chess.get(move.to) && !(mover && mover.type === "p" && move.from[0] !== move.to[0])) {
        break;
      }
    }

    try {
      chess.move(move);
    } catch {
      break;
    }
  }

  return materialBalance(chess, color) - balance;
}

/** Figuren, die von diesem Feld aus gewinnbringend angegriffen sind. */
export function forkTargets(chess, square) {
  const piece = chess.get(square);
  if (!piece) {
    return [];
  }
  const enemy = piece.color === "w" ? "b" : "w";
  const targets = [];

  for (const row of chess.board()) {
    for (const item of row) {
      if (
        !item ||
        item.color !== enemy ||
        item.type === "p" ||
        !chess.attackers(item.square, piece.color).includes(square)
      ) {
        continue;
      }

      const isDefended = chess.attackers(item.square, enemy).length > 0;
      if (item.type === "k" || PIECE_VALUE[item.type] > PIECE_VALUE[piece.type] || !isDefended) {
        targets.push({ sq: item.square, type: item.type });
      }
    }
  }

  return targets.length >= 2 ? targets : [];
}

/** Zugfolge in lesbarer Schreibweise. Hört beim ersten unmöglichen Zug auf. */
export function uciToSan(fen, ucis, maxPlies = 6) {
  const chess = new Chess(fen);
  const sans = [];

  for (const uci of ucis.slice(0, maxPlies)) {
    try {
      sans.push(chess.move(parseUci(uci)).san);
    } catch {
      break;
    }
  }

  return sans;
}

/** Zugfolge als Text mit Zugnummern. */
export function lineText(fen, ucis, maxPlies = 6) {
  const chess = new Chess(fen);
  let moveNumber = chess.moveNumber();
  let whiteToMove = chess.turn() === "w";
  const words = [];

  uciToSan(fen, ucis, maxPlies).forEach((san, index) => {
    if (whiteToMove) {
      words.push(moveNumber + ". " + figurine(san));
    } else {
      words.push((index === 0 ? moveNumber + "… " : "") + figurine(san));
      moveNumber++;
    }
    whiteToMove = !whiteToMove;
  });

  return words.join(" ");
}

/** "opening", "middle" oder "end". */
export function gamePhase(chess, ply) {
  let material = 0;

  for (const row of chess.board()) {
    for (const item of row) {
      if (item && item.type !== "p") {
        material += PIECE_VALUE[item.type];
      }
    }
  }

  return material <= 14 ? "end" : ply < 20 ? "opening" : "middle";
}

/** „den Springer auf e5 und den Turm auf a8“. */
export const listPieces = (pieces) => {
  const names = pieces.map((piece) => `${PIECE_ACC[piece.type]} auf ${piece.sq}`);
  return names.length > 1 ? names.slice(0, -1).join(", ") + " und " + names[names.length - 1] : names[0];
};
