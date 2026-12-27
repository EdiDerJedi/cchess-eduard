// german.js
//
// Deutsche Grammatik für die Erklärungen: Artikel, Fälle, Aufzählungen und Sätze über Material.
// „def“ = der/die, „dein“ = dein/deine, „ein“ = ein/eine.

import { Chess } from "../vendor/chess.js";
import { capitalize } from "../core/util.js";
import { parseUci, PIECE_NAME, PIECE_VALUE } from "../analysis/notation.js";
import { captureGain, opposite } from "./board-facts.js";

export const isFeminine = (type) => type === "q";

const ARTICLES = {
  def: { m: { nom: "der", acc: "den", dat: "dem" }, f: { nom: "die", acc: "die", dat: "der" } },
  dein: {
    m: { nom: "dein", acc: "deinen", dat: "deinem" },
    f: { nom: "deine", acc: "deine", dat: "deiner" },
  },
  ein: { m: { nom: "ein", acc: "einen", dat: "einem" }, f: { nom: "eine", acc: "eine", dat: "einer" } },
};

const pieceNoun = (type, gramCase) => (type === "p" && gramCase !== "nom" ? "Bauern" : PIECE_NAME[type]);

/** z. B. „den Springer“ oder „deinem Turm“. */
export const pieceText = (type, gramCase = "nom", article = "def") =>
  `${ARTICLES[article][isFeminine(type) ? "f" : "m"][gramCase]} ${pieceNoun(type, gramCase)}`;

/** z. B. „deines Springers“ oder „der Dame“. */
export const pieceGenitive = (type, own) => {
  if (isFeminine(type)) {
    return `${own ? "deiner" : "der"} Dame`;
  }
  return `${own ? "deines" : "des"} ${
    { p: "Bauern", n: "Springers", b: "Läufers", r: "Turms", k: "Königs" }[type]
  }`;
};

export const pronoun = (type) => (isFeminine(type) ? "sie" : "er");
export const pronounAcc = (type) => (isFeminine(type) ? "sie" : "ihn");
export const joinList = (parts) =>
  parts.length > 1 ? parts.slice(0, -1).join(", ") + " und " + parts[parts.length - 1] : parts[0] || "";

export const NUMBER_WORDS = ["kein", "ein", "zwei", "drei", "vier", "fünf", "sechs"];

const PLURALS = { p: "Bauern", n: "Springer", b: "Läufer", r: "Türme", q: "Damen" };

export const lineWithArticle = (line) => (line === "Diagonale" ? "die Diagonale" : "die " + line);

/** Welche Figuren gewinnt und verliert eine Farbe in dieser Zugfolge? */
export function materialResult(fen, ucis, color, minPlies = 3, maxPlies = 10) {
  const chess = new Chess(fen);
  const won = { p: 0, n: 0, b: 0, r: 0, q: 0 };
  const lost = { ...won };
  let promoWon = null;
  let promoLost = null;
  let plies = 0;
  let lastCapture = null;

  for (let i = 0; i < ucis.length && i < maxPlies; i++) {
    const move = parseUci(ucis[i]);

    if (i >= minPlies) {
      const mover = chess.get(move.from);
      if (!chess.get(move.to) && !(mover?.type === "p" && move.from[0] !== move.to[0])) {
        break;
      }
    }

    let played;

    try {
      played = chess.move(move);
    } catch {
      break;
    }

    plies++;
    const isOwn = played.color === color;

    if (played.captured) {
      (isOwn ? won : lost)[played.captured]++;
    }

    if (played.promotion) {
      if (isOwn) {
        promoWon = played.promotion;
      } else {
        promoLost = played.promotion;
      }
    }

    lastCapture = played;
  }

  // Endet die Zugfolge mitten im Schlagabtausch, wird er zu Ende gespielt
  for (let i = 0; lastCapture?.captured && i < 6 && captureGain(chess, lastCapture.to) > 0; i++) {
    const answer = recapture(chess, lastCapture.to);
    if (!answer) {
      break;
    }
    (answer.color === color ? won : lost)[answer.captured]++;
    lastCapture = answer;
  }

  // Gleichwertige Figuren aufrechnen, auch Springer gegen Läufer
  for (const [type, amount] of [
    ["p", "p"],
    ["n", "n"],
    ["b", "b"],
    ["r", "r"],
    ["q", "q"],
    ["n", "b"],
    ["b", "n"],
  ]) {
    const traded = Math.min(won[type], lost[amount]);
    won[type] -= traded;
    lost[amount] -= traded;
  }

  const sumValues = (counts) =>
    Object.entries(counts).reduce((sum, [key, value]) => sum + PIECE_VALUE[key] * value, 0);

  return {
    won,
    lost,
    promoWon,
    promoLost,
    n: plies,
    net:
      sumValues(won) -
      sumValues(lost) +
      (promoWon ? PIECE_VALUE[promoWon] - 1 : 0) -
      (promoLost ? PIECE_VALUE[promoLost] - 1 : 0),
  };
}

/** Schlägt mit der billigsten Figur zurück. */
const recapture = (chess, square) => {
  const capture = chess
    .moves({ verbose: true })
    .filter((item) => item.to === square && item.captured)
    .sort((a, b) => PIECE_VALUE[a.piece] - PIECE_VALUE[b.piece])[0];
  return capture ? chess.move(capture) : null;
};

/** z. B. „die Dame und zwei Bauern“. */
export const piecesText = (counts) =>
  joinList(
    ["q", "r", "b", "n", "p"]
      .filter((item) => counts[item] > 0)
      .map((type) =>
        counts[type] === 1
          ? type === "q"
            ? "die Dame"
            : pieceText(type, "acc", "ein")
          : `${NUMBER_WORDS[counts[type]] || counts[type]} ${PLURALS[type]}`,
      ),
  );
const onlyThese = (counts, types, amount = 1) =>
  Object.entries(counts).every(([key, value]) => (types.includes(key) ? true : value === 0)) &&
  [...types].reduce((sum, type) => sum + counts[type], 0) === amount;

/** Erkennt die Qualität (Turm gegen Leichtfigur). */
const exchangeText = (lost, won) =>
  onlyThese(lost, "r") && onlyThese(won, "nb")
    ? `die Qualität (Turm gegen ${won.n ? "Springer" : "Läufer"})`
    : null;

/** Satz zum Materialverlust unterm Strich. */
export function lossSentence(result, isMe) {
  const exchange = exchangeText(result.lost, result.won);
  const lostText = piecesText(result.lost);
  const wonText = piecesText(result.won);

  if (lostText) {
    if (exchange) {
      return isMe
        ? `Unterm Strich verlierst du ${exchange}.`
        : `Unterm Strich verliert der Gegner ${exchange}.`;
    }

    if (isMe) {
      return `Unterm Strich verlierst du ${lostText}${wonText ? ` und bekommst dafür nur ${wonText}` : ""}.`;
    }
    return `Unterm Strich verliert der Gegner ${lostText}${wonText ? ` und bekommt dafür nur ${wonText}` : ""}.`;
  }

  return result.promoLost
    ? isMe
      ? "Der Gegner bekommt eine neue Dame."
      : "Du bekommst eine neue Dame."
    : "";
}

/** Satz zum Materialgewinn unterm Strich. */
export function gainSentence(result, isMe) {
  const exchange = exchangeText(result.won, result.lost);
  const wonText = piecesText(result.won);
  const lostText = piecesText(result.lost);

  if (wonText) {
    if (exchange) {
      return isMe
        ? `Unterm Strich gewinnst du ${exchange}.`
        : `Unterm Strich gewinnt der Gegner ${exchange}.`;
    }

    if (isMe) {
      return `Unterm Strich gewinnst du ${wonText}${lostText ? ` für ${lostText}` : ""}.`;
    }
    return `Unterm Strich gewinnt der Gegner ${wonText}${lostText ? ` für ${lostText}` : ""}.`;
  }

  return result.promoWon ? (isMe ? "Du bekommst eine neue Dame." : "Der Gegner bekommt eine neue Dame.") : "";
}

/** Benennt Figuren aus Sicht des Lesers: „dein Turm auf a1“, „die Dame auf d8“. */
export function pieceNamer(userColor) {
  const pieceName = (type, color, gramCase = "nom") =>
    pieceText(type, gramCase, color === userColor ? "dein" : "def");
  const at = (piece, gramCase = "nom") =>
    `${pieceName(piece.type, piece.color, gramCase)} auf ${piece.sq || piece.square}`;

  return {
    u: userColor,
    p: pieceName,
    at,
    von: (piece) => {
      if (piece.color === userColor) {
        return `von ${at(piece, "dat")}`;
      }
      if (isFeminine(piece.type)) {
        return `von der ${PIECE_NAME[piece.type]} auf ${piece.sq || piece.square}`;
      }
      return `vom ${pieceNoun(piece.type, "dat")} auf ${piece.sq || piece.square}`;
    },
  };
}

/** Figuren auf diesen Feldern, die billigste zuerst. */
export const piecesOn = (chess, squares) =>
  squares
    .map((square) => ({ ...chess.get(square), sq: square }))
    .sort((a, b) => (PIECE_VALUE[a.type] || 99) - (PIECE_VALUE[b.type] || 99));

/** Warum kann die Figur geschlagen werden: ungedeckt, zu schwach gedeckt, nur vom König gedeckt …? */
export function captureSituation(chess, square, uci) {
  const piece = { ...chess.get(square), sq: square };
  const opponent = opposite(piece.color);
  const attackers = piecesOn(chess, chess.attackers(square, opponent));
  const defenders = piecesOn(chess, chess.attackers(square, piece.color));
  const firstAttacker = uci ? { ...chess.get(uci.slice(0, 2)), sq: uci.slice(0, 2) } : attackers[0];
  const situation = { v: piece, by: firstAttacker, att: attackers, def: defenders, kind: "other" };

  if (!attackers.length || !firstAttacker) {
    return null;
  }
  if (!defenders.length) {
    return { ...situation, kind: "none" };
  }
  let recaptures = 0;

  try {
    const copy = new Chess(chess.fen());
    copy.move(parseUci(uci || firstAttacker.sq + square));
    recaptures = copy.moves({ verbose: true }).filter((item) => item.to === square).length;
  } catch {}

  if (recaptures) {
    if (PIECE_VALUE[firstAttacker.type] < PIECE_VALUE[piece.type]) {
      return { ...situation, kind: "cheap" };
    }
    return attackers.length > defenders.length ? { ...situation, kind: "count" } : situation;
  }

  if (defenders[0].type === "k" || defenders.every((item) => item.type === "k")) {
    return {
      ...situation,
      kind: "king",
      guard: piecesOn(
        chess,
        chess.attackers(square, opponent).filter((attacker) => attacker !== firstAttacker.sq),
      )[0],
    };
  }

  return { ...situation, kind: "pinned" };
}

const timesText = (count) => ({ 1: "einmal", 2: "zweimal", 3: "dreimal" })[count] || count + "-mal";

/** Erklärt, warum die Deckung nicht reicht. past = Vergangenheitsform. */
export function defenceSentence(situation, names, past = false) {
  const { v: piece, by: attacker, att, def } = situation;
  const pronounText = capitalize(pronoun(piece.type));
  const verb = past ? "war" : "ist";

  if (situation.kind === "none") {
    return `${pronounText} ${verb} nicht gedeckt.`;
  }
  if (situation.kind === "king") {
    return `Nur ${names.p("k", piece.color)} ${past ? "deckte" : "deckt"} ${pronounAcc(piece.type)}, und der ${past ? "durfte" : "darf"} nicht zurückschlagen${situation.guard ? `, weil ${names.at(situation.guard)} das Feld ${past ? "bewachte" : "bewacht"}` : ""}.`;
  }
  if (situation.kind === "pinned") {
    return `Die Deckung ${past ? "half" : "hilft"} nicht: ${capitalize(names.at(def[0]))} ${verb} gefesselt und ${past ? "konnte" : "kann"} nicht zurückschlagen.`;
  }
  if (situation.kind === "cheap") {
    return `Dass ${pronoun(piece.type)} gedeckt ${verb}, ${past ? "half" : "hilft"} nicht: ${capitalize(pieceText(piece.type, "nom", "ein"))} ist mehr wert als ${pieceText(attacker.type, "nom", "ein")}.`;
  }
  if (situation.kind === "count") {
    return `${pronounText} ${past ? "war" : "wird"} ${timesText(att.length)} angegriffen, aber nur ${timesText(def.length)} gedeckt.`;
  }

  return `Zurückschlagen ${past ? "hätte mehr gekostet, als es bringt" : "kostet mehr, als es bringt"}.`;
}

/** Erklärt, warum eine Figur zu schlagen war. */
export function captureSentence(chess, square, names, uci) {
  const situation = captureSituation(chess, square, uci);
  return (
    situation &&
    (situation.kind === "none"
      ? `${capitalize(names.at(situation.v))} war nicht gedeckt, und ${names.at(situation.by)} konnte ${pronounAcc(situation.v.type)} schlagen.`
      : `${capitalize(names.at(situation.by))} konnte ${names.at(situation.v, "acc")} schlagen. ${defenceSentence(situation, names, true)}`)
  );
}
