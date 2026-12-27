// pawn-endgame-table.js
//
// Perfektes Wissen für „König und Bauer gegen König“.
// Die Tabelle wird beim ersten Gebrauch berechnet (rückwärts vom gewonnenen Ende aus). Dafür braucht es kein Stockfish.
// Felder sind Zahlen von 0 (a1) bis 63 (h8). Die Seite mit dem Bauern wird immer als Weiß gerechnet.

const squareIndex = (file, rank) => file + 8 * rank;
const areAdjacent = (a, b) => Math.max(Math.abs((a & 7) - (b & 7)), Math.abs((a >> 3) - (b >> 3))) <= 1;

const KING_MOVES = [...Array(64)].map((item, index) => {
  const targets = [];

  for (let i = -1; i <= 1; i++) {
    for (let j = -1; j <= 1; j++) {
      const file = (index & 7) + i;
      const rank = (index >> 3) + j;
      if ((i || j) && file >= 0 && file < 8 && rank >= 0 && rank < 8) {
        targets.push(squareIndex(file, rank));
      }
    }
  }

  return targets;
});

const pawnAttacks = (pawn, square) =>
  square >> 3 === (pawn >> 3) + 1 && Math.abs((square & 7) - (pawn & 7)) === 1;

/** Bauern stehen nur auf den Linien a bis d, der Rest wird gespiegelt. */
const pawnIndex = (pawn) => (pawn & 3) * 6 + (pawn >> 3) - 1;

const tableIndex = (strongKing, pawn, weakKing, strongToMove) =>
  (((pawnIndex(pawn) * 64 + strongKing) * 64 + weakKing) << 1) | (strongToMove ? 1 : 0);

/** 0 = noch offen, 1 = Remis, 2 = Gewinn, 3 = unmögliche Stellung. */
let table = null;

/**
 * Berechnet alle Stellungen mit König und Bauer gegen König, einmalig beim ersten Bedarf.
 * Erst die klaren Fälle, dann wird von dort zurückgerechnet, bis sich nichts mehr ändert.
 */
function buildTable() {
  if (table) {
    return table;
  }
  table = new Uint8Array(1536 * 64 * 2);
  const open = [];

  for (let file = 0; file < 4; file++) {
    for (let rank = 1; rank < 7; rank++) {
      for (let strongKing = 0; strongKing < 64; strongKing++) {
        for (let weakKing = 0; weakKing < 64; weakKing++) {
          const pawn = squareIndex(file, rank);
          const strongIndex = tableIndex(strongKing, pawn, weakKing, true);
          const weakIndex = strongIndex - 1;

          // Unmöglich: zwei Figuren auf einem Feld oder Könige nebeneinander
          if (strongKing === pawn || weakKing === pawn || areAdjacent(strongKing, weakKing)) {
            table[strongIndex] = table[weakIndex] = 3;
            continue;
          }

          const oneStep = pawn + 8;

          if (pawnAttacks(pawn, weakKing)) {
            table[strongIndex] = 3;
          } else if (
            rank === 6 &&
            oneStep !== strongKing &&
            oneStep !== weakKing &&
            (!areAdjacent(weakKing, oneStep) || areAdjacent(strongKing, oneStep))
          ) {
            table[strongIndex] = 2;
          }

          // Züge des einzelnen Königs. Bauer schlagbar: remis. Kein Zug: matt oder patt
          const escapes = KING_MOVES[weakKing].filter(
            (b) => !areAdjacent(strongKing, b) && !pawnAttacks(pawn, b),
          );

          if (escapes.length) {
            if (escapes.includes(pawn)) {
              table[weakIndex] = 1;
            }
          } else {
            table[weakIndex] = pawnAttacks(pawn, weakKing) ? 2 : 1;
          }

          if (!table[strongIndex]) {
            open.push(strongIndex);
          }
          if (!table[weakIndex]) {
            open.push(weakIndex);
          }
        }
      }
    }
  }

  // Zurückrechnen
  let pending = open;
  let changed = true;

  while (changed) {
    changed = false;
    const stillOpen = [];

    for (const item of pending) {
      const isStrongToMove = item & 1;
      const weakKing = (item >> 1) & 63;
      const strongKing = (item >> 7) & 63;
      const pawnCode = item >> 13;
      const pawn = squareIndex(Math.floor(pawnCode / 6), (pawnCode % 6) + 1);
      let canWin = false;
      let isUndecided = false;

      // Seite mit Bauer: Ein Zug in eine gewonnene Stellung genügt
      if (isStrongToMove) {
        for (const a of KING_MOVES[strongKing]) {
          if (a !== pawn && !areAdjacent(a, weakKing)) {
            const value = table[tableIndex(a, pawn, weakKing, false)];
            if (value === 2) {
              canWin = true;
            } else if (!value) {
              isUndecided = true;
            }
          }
        }

        const oneStep = pawn + 8;

        if (!canWin && pawn >> 3 < 6 && oneStep !== strongKing && oneStep !== weakKing) {
          let value = table[tableIndex(strongKing, oneStep, weakKing, false)];

          if (value === 2) {
            canWin = true;
          } else if (!value) {
            isUndecided = true;
          }

          if (pawn >> 3 === 1 && oneStep + 8 !== strongKing && oneStep + 8 !== weakKing) {
            value = table[tableIndex(strongKing, oneStep + 8, weakKing, false)];
            if (value === 2) {
              canWin = true;
            } else if (!value) {
              isUndecided = true;
            }
          }
        }

        table[item] = canWin ? 2 : isUndecided ? 0 : 1;
      } else {
        // Einzelner König: Ein Zug in eine Remisstellung genügt
        let canDraw = false;

        for (const b of KING_MOVES[weakKing]) {
          if (!areAdjacent(strongKing, b) && !pawnAttacks(pawn, b)) {
            const value = table[tableIndex(strongKing, pawn, b, true)];
            if (value === 1) {
              canDraw = true;
            } else if (!value) {
              isUndecided = true;
            }
          }
        }

        table[item] = canDraw ? 1 : isUndecided ? 0 : 2;
      }

      if (table[item]) {
        changed = true;
      } else {
        stillOpen.push(item);
      }
    }

    pending = stillOpen;
  }

  // Was jetzt noch offen ist, lässt sich nicht gewinnen
  for (const item of pending) {
    table[item] = 1;
  }

  return table;
}

/** Rechnet eine Stellung in die Tabelle um. null, wenn es kein solches Endspiel ist. */
function toTableEntry(chess) {
  let piece = null;
  const kings = {};

  for (const row of chess.board()) {
    for (const item of row) {
      if (item) {
        if (item.type === "k") {
          kings[item.color] = item.square;
        } else {
          if (item.type !== "p" || piece) {
            return null;
          }
          piece = item;
        }
      }
    }
  }

  if (!piece) {
    return null;
  }
  const color = piece.color;
  const flip = color === "b" ? 56 : 0;
  const toIndex = (square) => (square.charCodeAt(0) - 97 + 8 * (+square[1] - 1)) ^ flip;
  let strongKing = toIndex(kings[color]);
  let weakKing = toIndex(kings[color === "w" ? "b" : "w"]);
  let pawn = toIndex(piece.square);

  if ((pawn & 7) > 3) {
    strongKing ^= 7;
    weakKing ^= 7;
    pawn ^= 7;
  }

  return { strong: color, i: tableIndex(strongKing, pawn, weakKing, chess.turn() === color) };
}

/** { strong, win } oder null. */
export function probePawnEndgame(chess) {
  const entry = toTableEntry(chess);
  return entry ? { strong: entry.strong, win: buildTable()[entry.i] === 2 } : null;
}

/** Alle Züge einer Stellung. good = der Zug hält das bestmögliche Ergebnis. */
function tableMoves(strongKing, pawn, weakKing, strongToMove) {
  const results = buildTable();
  const moves = [];

  if (strongToMove) {
    for (const a of KING_MOVES[strongKing]) {
      if (a !== pawn && !areAdjacent(a, weakKing)) {
        moves.push({ from: strongKing, to: a, good: results[tableIndex(a, pawn, weakKing, false)] === 2 });
      }
    }

    const oneStep = pawn + 8;

    if (oneStep !== strongKing && oneStep !== weakKing) {
      moves.push({
        from: pawn,
        to: oneStep,
        pawn: true,
        good:
          oneStep >= 56
            ? !areAdjacent(weakKing, oneStep) || areAdjacent(strongKing, oneStep)
            : results[tableIndex(strongKing, oneStep, weakKing, false)] === 2,
      });
      if (pawn >> 3 === 1 && oneStep + 8 !== strongKing && oneStep + 8 !== weakKing) {
        moves.push({
          from: pawn,
          to: oneStep + 8,
          pawn: true,
          good: results[tableIndex(strongKing, oneStep + 8, weakKing, false)] === 2,
        });
      }
    }
  } else {
    for (const b of KING_MOVES[weakKing]) {
      if (!areAdjacent(strongKing, b) && !pawnAttacks(pawn, b)) {
        moves.push({
          from: weakKing,
          to: b,
          takes: b === pawn,
          good: b === pawn || results[tableIndex(strongKing, pawn, b, true)] === 1,
        });
      }
    }
  }

  return moves;
}

const squareName = (index) => "abcdefgh"[index & 7] + ((index >> 3) + 1);
const distance = (a, b) => Math.max(Math.abs((a & 7) - (b & 7)), Math.abs((a >> 3) - (b >> 3)));

/** Alle Züge mit der Angabe, ob sie das bestmögliche Ergebnis halten. */
export function ratedMoves(chess) {
  if (!toTableEntry(chess)) {
    return [];
  }
  const kings = {};
  let piece = null;

  for (const row of chess.board()) {
    for (const item of row) {
      if (item) {
        if (item.type === "k") {
          kings[item.color] = item.square;
        } else {
          piece = item;
        }
      }
    }
  }

  // Die Tabelle kennt nur weiße Bauern auf a bis d, alles andere wird gespiegelt
  const flip = piece.color === "b" ? 56 : 0;
  const toIndex = (square) => (square.charCodeAt(0) - 97 + 8 * (+square[1] - 1)) ^ flip;
  const mirror = (toIndex(piece.square) & 7) > 3 ? 7 : 0;
  const strongToMove = chess.turn() === piece.color;

  return tableMoves(
    toIndex(kings[piece.color]) ^ mirror,
    toIndex(piece.square) ^ mirror,
    toIndex(kings[piece.color === "w" ? "b" : "w"]) ^ mirror,
    strongToMove,
  ).map((item) => ({
    ...item,
    uci:
      squareName(item.from ^ mirror ^ flip) +
      squareName(item.to ^ mirror ^ flip) +
      (item.pawn && item.to >= 56 ? "q" : ""),
  }));
}

/** Zug, der es am schwersten macht. Vermeidet schon gesehene Stellungen. */
export function bestDefence(chess, seen = new Set()) {
  let best = null;

  for (const item of ratedMoves(chess)) {
    chess.move({ from: item.uci.slice(0, 2), to: item.uci.slice(2, 4), promotion: item.uci[4] });
    const rated = ratedMoves(chess);
    const positionKey = chess.fen().split(" ").slice(0, 2).join(" ");

    const score =
      (item.good ? 1000 : 0) -
      (rated.length ? (100 * rated.filter((item) => item.good).length) / rated.length : 0) -
      (seen.has(positionKey) ? 150 : 0) +
      (item.takes ? 5000 : 0) +
      (item.pawn ? 6 : 0) +
      (item.to >> 3);

    chess.undo();
    if (!best || score > best.score) {
      best = { ...item, score };
    }
  }

  return best?.uci || null;
}

const POSITION_KINDS = {
  opposition: {
    white: true,
    ok: (strongKing, pawn, weakKing, info) =>
      !info.pawn &&
      pawn >> 3 <= 3 &&
      (pawn & 7) > 0 &&
      distance(strongKing, weakKing) <= 3 &&
      distance(strongKing, pawn) <= 2 &&
      strongKing >> 3 >= pawn >> 3,
  },
  schluessel: {
    white: true,
    ok: (strongKing, pawn, weakKing, info) =>
      !info.pawn &&
      pawn >> 3 <= 3 &&
      (pawn & 7) > 0 &&
      distance(strongKing, weakKing) >= 3 &&
      distance(strongKing, pawn) <= 3 &&
      distance(weakKing, pawn) >= 2,
  },
  halten: {
    white: false,
    ok: (strongKing, pawn, weakKing, info) =>
      !info.takes &&
      (pawn & 7) > 0 &&
      pawn >> 3 >= 2 &&
      pawn >> 3 <= 4 &&
      distance(strongKing, pawn) <= 2 &&
      distance(weakKing, pawn) <= 3 &&
      weakKing >> 3 >= pawn >> 3,
  },
  randbauer: {
    white: false,
    ok: (strongKing, pawn, weakKing, info) =>
      !info.takes &&
      (pawn & 7) === 0 &&
      pawn >> 3 >= 2 &&
      pawn >> 3 <= 4 &&
      distance(strongKing, pawn) <= 4 &&
      distance(weakKing, pawn) <= 5,
  },
  laufen: {
    white: true,
    ok: (strongKing, pawn, weakKing, info) =>
      info.pawn && pawn >> 3 >= 2 && distance(weakKing, pawn) >= 3 && distance(strongKing, pawn) >= 3,
  },
  einholen: {
    white: false,
    ok: (strongKing, pawn, weakKing, info) =>
      !info.takes &&
      pawn >> 3 >= 2 &&
      pawn >> 3 <= 4 &&
      distance(weakKing, pawn) >= 3 &&
      distance(strongKing, pawn) >= 3,
  },
};

/** Zufällige Übungsstellung einer Art, z. B. "opposition". */
export function randomPosition(kind, random = Math.random) {
  const positionKind = POSITION_KINDS[kind];
  const results = buildTable();

  for (let i = 0; i < 200000; i++) {
    const file = Math.floor(random() * 4);
    const pawn = squareIndex(file, 1 + Math.floor(random() * 6));
    const strongKing = Math.floor(random() * 64);
    const weakKing = Math.floor(random() * 64);

    if (
      results[tableIndex(strongKing, pawn, weakKing, positionKind.white)] !== (positionKind.white ? 2 : 1)
    ) {
      continue;
    }

    const moves = tableMoves(strongKing, pawn, weakKing, positionKind.white);
    const goodMoves = moves.filter((move) => move.good);

    if (
      goodMoves.length !== 1 ||
      moves.length < 4 ||
      !positionKind.ok(strongKing, pawn, weakKing, goodMoves[0])
    ) {
      continue;
    }

    const mirror = random() < 0.5 ? 7 : 0;
    const pieces = { [strongKing ^ mirror]: "K", [pawn ^ mirror]: "P", [weakKing ^ mirror]: "k" };
    let board = "";

    for (let i = 7; i >= 0; i--) {
      let empty = 0;

      for (let j = 0; j < 8; j++) {
        const letter = pieces[squareIndex(j, i)];

        if (!letter) {
          empty++;
          continue;
        }

        board += (empty || "") + letter;
        empty = 0;
      }

      board += (empty || "") + (i ? "/" : "");
    }

    return `${board} ${positionKind.white ? "w" : "b"} - - 0 1`;
  }

  return null;
}
