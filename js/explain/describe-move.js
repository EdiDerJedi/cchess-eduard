// describe-move.js
//
// Beschreibt in Sätzen, was ein Zug bewirkt oder welchen Schaden er anrichtet.

import { Chess } from "../vendor/chess.js";
import { capitalize } from "../core/util.js";
import { figurine, parseUci, PIECE_VALUE } from "../analysis/notation.js";
import { captureGain, isBetween, lineName, piecesOf, undevelopedCount } from "./board-facts.js";
import {
  captureSituation,
  defenceSentence,
  isFeminine,
  joinList,
  lineWithArticle,
  NUMBER_WORDS,
  pieceGenitive,
  piecesOn,
  pieceText,
  pronoun,
  pronounAcc,
} from "./german.js";

/** Liste von { k: Art, t: Text }, das Wichtigste zuerst. */
export function describeMove(facts, names, line = [], { brief = false } = {}) {
  const { mv: move, after, color, opp: opponent } = facts;
  const san = figurine(move.san);
  const isMe = color === names.u;
  const motifs = [];

  /** Nimmt ein Motiv auf, jede Art nur einmal. */
  const add = (key, text) => {
    if (!motifs.some((motif) => motif.k === key)) {
      motifs.push({ k: key, t: text });
    }
  };

  const theirs = (type, gramCase) => names.p(type, opponent, gramCase);
  const mine = (type, gramCase) => names.p(type, color, gramCase);
  const canText = isMe ? "Der Gegner kann" : "Du kannst";

  if (facts.mate) {
    add("mate", `${san} ist matt. ${matePatternText(after, move, names)}`.trim());
    return motifs;
  }

  // Was gewinnt der Gegner, wenn er auf dem Zielfeld schlägt? 0 = der Zug ist dort sicher
  const recaptureGain = captureGain(after, move.to);
  const isSafe = recaptureGain === 0;
  const replyUci = line[2] || "";
  const isRecapturedOn = (square) => replyUci.slice(2, 4) === square;

  if (facts.promotion) {
    add(
      "promotion",
      `${san} holt ${pieceText(facts.promotion, "acc", "ein").replace("eine ", "eine neue ").replace("einen ", "einen neuen ")}.`,
    );
  }

  // Schlagen: zurückschlagen, freie Figur, guter Tausch, Abtausch oder Opfer
  const capture = facts.capture;

  if (capture) {
    const targetText = `${theirs(capture.type, "acc")} auf ${capture.sq}`;
    if (capture.back) {
      add("recapture", `${san} schlägt zurück.`);
    } else if (brief && (isSafe || PIECE_VALUE[move.piece] < PIECE_VALUE[capture.type])) {
      add("free", `${san} schlägt ${targetText}.`);
    } else if (!capture.guards) {
      add("free", `${san} schlägt ${targetText}. ${capitalize(pronoun(capture.type))} war nicht gedeckt.`);
    } else if (isSafe) {
      const situation = captureSituation(facts.before, capture.sq, move.from + move.to);
      add(
        "free",
        `${san} schlägt ${targetText}. ${situation && ["king", "pinned", "count"].includes(situation.kind) ? defenceSentence(situation, names, true) : "Zurückschlagen lohnt sich nicht."}`,
      );
    } else {
      if (PIECE_VALUE[move.piece] < PIECE_VALUE[capture.type]) {
        add(
          "goodtrade",
          `${san} schlägt ${targetText}. Auch wenn ${isMe ? "der Gegner zurückschlägt" : "du zurückschlägst"}, ist das ein gutes Geschäft: ${capitalize(pieceText(capture.type, "nom", "ein"))} ist mehr wert als ${pieceText(move.piece, "nom", "ein")}.`,
        );
      } else if (capture.same) {
        add(
          "exchange",
          capture.type === move.piece
            ? `${san} tauscht die ${capture.type === "p" ? "Bauern" : capture.type === "q" ? "Damen" : capture.type === "r" ? "Türme" : capture.type === "n" ? "Springer" : "Läufer"}.`
            : `${san} tauscht ${mine(move.piece, "acc")} gegen ${theirs(capture.type, "acc")}.`,
        );
      } else {
        add(
          "sac",
          `${san} schlägt ${targetText} und gibt dafür ${mine(move.piece, "acc")}.${facts.wasHanging?.some((target) => target.sq === move.from) ? ` Auf ${move.from} war ${pronoun(move.piece)} ohnehin angegriffen.` : ""}`,
        );
      }
    }
  }

  if (facts.evades === "blocks") {
    add("evade", `${san} stellt sich dazwischen und wehrt das Schach ab.`);
  }

  // Taktische Motive
  if (facts.undermines && isSafe) {
    add(
      "undermine",
      `${san} beseitigt den Verteidiger ${pieceGenitive(facts.undermines.type, opponent === names.u)} auf ${facts.undermines.sq}.`,
    );
  }

  if (facts.fork && recaptureGain < 2) {
    const withKing = facts.fork.some((item) => item.type === "k");
    const fork = facts.fork
      .filter((item) => item.type !== "k")
      .sort((a, b) => PIECE_VALUE[b.type] - PIECE_VALUE[a.type]);
    const listText = (pieces, gramCase) =>
      joinList(pieces.map((piece) => names.at({ ...piece, color: opponent }, gramCase)));

    if (withKing) {
      add(
        "fork",
        `${san} gibt Schach und greift gleichzeitig ${listText(fork, "acc")} an.${fork.some((item) => isRecapturedOn(item.sq)) ? ` ${isMe ? "Der Gegner muss" : "Du musst"} erst das Schach abwehren, danach fällt ${names.p(fork.find((item) => isRecapturedOn(item.sq)).type, opponent)}.` : ""}`,
      );
    } else {
      add(
        "fork",
        `${san} ist eine Gabel: ${capitalize(listText(fork, "nom"))} sind gleichzeitig angegriffen.${fork.some((item) => isRecapturedOn(item.sq)) ? ` ${canText} nur eine Figur retten.` : ""}`,
      );
    }
  }

  if (facts.discovered) {
    const discovered = facts.discovered;
    const lineText = lineName(discovered.by.square, discovered.target.square);

    if (discovered.target.type === "k") {
      add(
        "discovered",
        `${san} ist ein Abzugsschach: ${capitalize(names.at(discovered.by))} gibt jetzt über ${lineWithArticle(lineText)} Schach.`,
      );
    } else if (
      isRecapturedOn(discovered.target.square) ||
      facts.wins?.some((target) => target.sq === discovered.target.square)
    ) {
      add(
        "discovered",
        `${san} macht ${lineWithArticle(lineText)} frei: ${capitalize(names.at(discovered.by))} greift jetzt ${names.at(discovered.target, "acc")} an.`,
      );
    }
  }

  // Fesselung und Spieß zählen nur, wenn die eigene Figur nicht einfach geschlagen wird
  const lineHolds =
    facts.line &&
    (!after.attackers(move.to, opponent).includes(facts.line.front.sq) ||
      (facts.line.front.type === "k" && after.attackers(move.to, color).length > 0));

  const pinsPiece = facts.line?.kind === "pin" && isSafe && lineHolds;

  if (facts.trapped && isSafe && !(pinsPiece && facts.line.front.sq === facts.trapped.sq)) {
    add(
      "trapped",
      `${san} greift ${names.at(
        { ...facts.trapped, color: opponent },
        "acc",
      )} an, und ${pronoun(facts.trapped.type)} hat kein sicheres Feld mehr.`,
    );
  }

  if (facts.line && isSafe && lineHolds) {
    const { front, back, kind } = facts.line;
    if (kind === "pin") {
      add(
        "pin",
        `${san} fesselt ${names.at(front, "acc")}. Dahinter steht ${names.at(back)}${back.type === "k" ? `, darum darf ${pronoun(front.type)} nicht wegziehen` : ""}.`,
      );
    } else {
      add(
        "skewer",
        `${san} ist ein Spieß: ${capitalize(names.at(front))} muss weg, und dahinter steht ${names.at(back)}.`,
      );
    }
  }

  if (facts.mateThreat && isSafe) {
    add("mateThreat", `${san} droht Matt mit ${figurine(facts.mateThreat.san)}.`);
  }

  // Klarer Figurengewinn: Mehr muss man nicht sagen
  if (
    capture &&
    PIECE_VALUE[capture.type] >= 3 &&
    motifs.some((motif) => motif.k === "free" || motif.k === "goodtrade")
  ) {
    return motifs;
  }

  if (facts.check && !motifs.some((motif) => /Schach|Abzug/.test(motif.t))) {
    add("check", `${san} gibt Schach.`);
  }

  // Verteidigung
  if (facts.stopsMate) {
    add("stopsMate", `${san} verhindert das Matt durch ${figurine(facts.stopsMate.san)}.`);
  }

  if (facts.saves && facts.evades !== "blocks") {
    const isCovered =
      !capture && after.attackers(move.to, opponent).length && after.attackers(move.to, color).length;
    add(
      "saves",
      `${san} bringt ${mine(facts.saves.type, "acc")} in Sicherheit. Auf ${facts.saves.sq} war ${pronoun(facts.saves.type)} angegriffen${isCovered ? `, auf ${move.to} ist ${pronoun(facts.saves.type)} gedeckt` : ""}.`,
    );
  }

  for (const guard of facts.guards || []) {
    const targetName = names.at({ ...guard, color }, "acc");
    if (guard.how === "takes") {
      if (PIECE_VALUE[guard.type] >= 3) {
        add("guards", `${san} schlägt die Figur, die ${targetName} angegriffen hat.`);
      }
    } else if (guard.how === "defends") {
      add("guards", `${san} deckt ${targetName}.`);
    } else if (guard.how === "blocks") {
      add("guards", `${san} stellt sich dazwischen und schützt ${targetName}.`);
    }
  }

  // Angriff auf eine einzelne Figur
  if (isSafe && !facts.fork) {
    const win = (facts.wins || []).filter((win) => after.attackers(win.sq, color).includes(move.to))[0];
    if (!facts.trapped && !motifs.some((motif) => motif.k === "pin" || motif.k === "skewer")) {
      if (win) {
        add("attack", `${san} greift ${names.at({ ...win, color: opponent }, "acc")} an.`);
      } else if (facts.attacks?.length) {
        const attack = [...facts.attacks].sort((a, b) => PIECE_VALUE[b.type] - PIECE_VALUE[a.type])[0];
        if (PIECE_VALUE[attack.type] >= 3 && attack.square !== facts.offers?.square) {
          add("attack", `${san} greift ${names.at(attack, "acc")} an.`);
        }
      }
    }
  }

  if (facts.offers) {
    add(
      "offer",
      `${san} bietet den Abtausch ${move.piece === "q" ? "der Damen" : move.piece === "r" ? "der Türme" : facts.offers.type === move.piece ? (move.piece === "n" ? "der Springer" : "der Läufer") : `gegen ${names.at(facts.offers, "acc")}`} an.`,
    );
  }

  // Allgemeine Ziele: Rochade, Freibauer, Linien, Entwicklung
  if (facts.castle) {
    add(
      "castle",
      `Die ${facts.castle === "kurz" ? "kurze" : "lange"} Rochade bringt ${mine("k", "acc")} in Sicherheit und den Turm ins Spiel.`,
    );
  }

  if (facts.trade) {
    add(
      "trade",
      `${isMe ? "Du hast" : "Der Gegner hat"} mehr Material. Jeder Abtausch macht den Gewinn leichter.`,
    );
  }

  if (facts.passedPawn) {
    add("passed", move.captured ? `${san} schafft einen Freibauern.` : `${san} schiebt den Freibauern vor.`);
  }

  if (facts.seventh) {
    add(
      "seventh",
      `${san} bringt ${mine(move.piece, "acc")} auf die ${color === "w" ? "7." : "2."} Reihe. Dort greift ${pronoun(move.piece)} die Bauern an und engt den König ein.`,
    );
  }

  if (facts.openFile) {
    add("openFile", `${san} stellt den Turm auf die ${facts.openFile} ${move.to[0]}-Linie.`);
  }
  if (facts.develops) {
    add("develops", `${san} bringt ${pieceText(move.piece, "acc", "ein")} ins Spiel.`);
  }

  if (facts.centre) {
    add(
      "centre",
      `${san} ${/^[de][45]$/.test(move.to) ? "besetzt" : "kämpft um"} das Zentrum${facts.freesToo ? ` und macht den Weg für den Läufer auf ${facts.freesToo} frei` : ""}.`,
    );
  }

  if (facts.frees) {
    add("frees", `${san} macht den Weg für den Läufer auf ${facts.frees} frei.`);
  }
  if (facts.luft) {
    add("luft", `${san} gibt ${mine("k", "dat")} ein Fluchtfeld.`);
  }

  if (facts.kingUp && !facts.evades) {
    add(
      "kingUp",
      `${san} bringt ${mine("k", "acc")} nach vorn. Im Endspiel ist ${pronoun("k")} eine starke Figur.`,
    );
  }

  return motifs;
}

/** Erstickte Matts, Grundreihenmatts und gestützte Matts. */
export function matePatternText(chess, move, names, atEnd = false) {
  const piece = piecesOf(chess, chess.turn()).find((piece) => piece.type === "k");
  const isAdjacent =
    Math.abs(piece.square.charCodeAt(0) - move.to.charCodeAt(0)) <= 1 &&
    Math.abs(piece.square[1] - move.to[1]) <= 1;
  const king = names.p("k", piece.color);
  const attackers = chess.attackers(piece.square, move.color);

  if (isAdjacent && attackers.includes(move.to)) {
    const pieces = piecesOn(chess, chess.attackers(move.to, move.color));
    if (pieces.length) {
      return `${atEnd ? `Am Ende kann ${king}` : `${capitalize(king)} kann`} ${pieceText(chess.get(move.to).type, "acc")} auf ${move.to} nicht schlagen, weil ${names.at(pieces[0])} ${pronounAcc(chess.get(move.to).type)} deckt.`;
    }
  }

  const escapeSquares = [];

  for (let i = -1; i <= 1; i++) {
    for (let j = -1; j <= 1; j++) {
      if (i || j) {
        const file = piece.square.charCodeAt(0) + i;
        const rank = +piece.square[1] + j;
        if (file >= 97 && file <= 104 && rank >= 1 && rank <= 8) {
          escapeSquares.push(String.fromCharCode(file) + rank);
        }
      }
    }
  }

  if (
    chess.get(move.to)?.type === "n" &&
    escapeSquares.every((square) => chess.get(square)?.color === piece.color)
  ) {
    return `${atEnd ? "Am Ende ist es" : "Das ist"} ein ersticktes Matt: Die eigenen Figuren nehmen ${names.p("k", piece.color, "dat")} alle Fluchtfelder.`;
  }

  const backRank = piece.color === "w" ? "1" : "8";
  const offBackRank = escapeSquares.filter((square) => square[1] !== backRank);

  if (
    piece.square[1] === backRank &&
    attackers.length &&
    attackers.every((attacker) => attacker[1] === backRank) &&
    offBackRank.length &&
    offBackRank.filter((item) => chess.get(item)?.type === "p" && chess.get(item).color === piece.color)
      .length >= 2
  ) {
    return `${atEnd ? "Am Ende ist es" : "Das ist"} ein Grundreihenmatt: Die eigenen Bauern versperren ${names.p("k", piece.color, "dat")} den Weg.`;
  }

  return "";
}

/** Beschreibt das Mattbild am Ende einer Zugfolge. Leer, wenn sie nicht matt endet. */
export const mateLineText = (fen, ucis, mateIn, names) => {
  if (ucis.length < 2 * mateIn - 1) {
    return "";
  }
  const chess = new Chess(fen);
  let move = null;

  for (const uci of ucis.slice(0, 2 * mateIn - 1)) {
    try {
      move = chess.move(parseUci(uci));
    } catch {
      return "";
    }
  }

  return chess.isCheckmate() ? matePatternText(chess, move, names, mateIn > 1) : "";
};

/** Der Zug lässt eine Figur hängen: Warum? */
export function explainLostPiece({ before, after, move, re: reply, T: names, me: isMe, wasHanging }) {
  const san = figurine(move.san);
  const color = move.color;
  const victim = { type: reply.capture.type, color, sq: reply.capture.sq };
  const uci = reply.mv.from + reply.mv.to;
  const situation = captureSituation(after, victim.sq, uci);

  if (!situation) {
    return null;
  }
  const defence = defenceSentence(situation, names);
  const result = (time, tip) => ({ t: time, tip });

  if (victim.sq === move.to) {
    return result(
      `${capitalize(names.at(victim))} wird ${names.von(situation.by)} angegriffen. ${defence}`,
      "hungMoved",
    );
  }

  const earlier = wasHanging.find((item) => item.sq === victim.sq);

  if (earlier) {
    const attacker = earlier.by.includes(reply.mv.from)
      ? { ...before.get(reply.mv.from), sq: reply.mv.from }
      : piecesOn(before, earlier.by)[0];
    return result(
      `${capitalize(names.at(victim))} war schon vor ${isMe ? "deinem Zug" : "diesem Zug"} ${names.von(attacker)} angegriffen. ${defence} ${san} ändert daran nichts.`,
      "threatIgnored",
    );
  }

  if (
    before.attackers(victim.sq, color).includes(move.from) &&
    !after.attackers(victim.sq, color).includes(move.to)
  ) {
    return result(
      `${capitalize(names.p(move.piece, color))} auf ${move.from} hat ${names.at(victim, "acc")} gedeckt. Nach ${san} fehlt diese Deckung.`,
      "hungOther",
    );
  }

  const lineSquares = isBetween(reply.mv.from, victim.sq, move.from)
    ? lineName(reply.mv.from, victim.sq)
    : null;

  if (lineSquares) {
    return result(
      `${san} öffnet ${lineWithArticle(lineSquares)}. Jetzt greift ${names.at(situation.by)} ${names.at(victim, "acc")} an.`,
      "hungOther",
    );
  }

  const piece = piecesOn(before, before.attackers(victim.sq, color)).find(
    (piece) => piece.sq !== move.from && isBetween(piece.sq, victim.sq, move.to),
  );

  if (piece) {
    return result(
      `${san} stellt sich zwischen ${names.at(piece, "acc")} und ${names.at(victim, "acc")}. Damit ist die Deckung weg.`,
      "hungOther",
    );
  }

  return result(
    `${capitalize(names.at(victim))} wird ${names.von(situation.by)} angegriffen. ${defence}`,
    "tacticAllowed",
  );
}

/** Der Zug lässt eine Drohung zu: Was hat sich geändert? */
export function explainAllowedThreat({ before, after, move, re: reply, T: names, same: sameThreat }) {
  const from = move.from;
  const san = figurine(move.san);
  const color = move.color;
  const replyMove = reply.mv;
  const piece = { type: replyMove.piece, color: replyMove.color, sq: replyMove.from };
  const lineSquares = lineName(replyMove.from, replyMove.to);

  if (sameThreat) {
    return `Die Gefahr war schon vorher da: ${sameThreat} drohte bereits, und ${san} tut nichts dagegen.`;
  }
  if (lineSquares && isBetween(replyMove.from, replyMove.to, from)) {
    return `${san} macht ${lineWithArticle(lineSquares)} frei. Darüber kommt jetzt ${names.at(piece)} ins Spiel.`;
  }

  if (
    replyMove.to !== move.to &&
    before.attackers(replyMove.to, color).includes(from) &&
    !after.attackers(replyMove.to, color).includes(move.to)
  ) {
    return `Vorher hat ${names.at({
      type: move.piece,
      color,
      sq: from,
    })} das Feld ${replyMove.to} bewacht. Nach ${san} ist es für ${names.p(piece.type, piece.color, "acc")} frei.`;
  }

  const movedTarget = reply.fork?.find((target) => target.sq === move.to);
  const otherTarget = reply.fork?.find((target) => target.sq !== move.to);

  if (movedTarget && otherTarget) {
    return `Auf ${move.to} steht ${names.p(movedTarget.type, color)} so, dass ${pronoun(movedTarget.type)} zusammen mit ${names.at(
      { ...otherTarget, color },
      "dat",
    )} angegriffen werden kann.`;
  }

  return "";
}

/** Schwächen ohne Materialverlust: Rochade verloren, Königsstellung gelockert, Zeit verloren … */
export function explainPositional({
  before,
  after,
  move,
  me: isMe,
  moves,
  ply,
  T: names,
  bal: materialDiff,
  re: reply,
  end: isEndgame,
}) {
  const reasons = [];
  const san = figurine(move.san);
  const color = move.color;
  const moveNumber = before.moveNumber();
  const undeveloped = undevelopedCount(after, color);
  const castlingBefore = move.before.split(" ")[2];
  const castlingAfter = move.after.split(" ")[2];
  const canCastle = (castling) => [...castling].some((item) => (color === "w" ? "KQ" : "kq").includes(item));
  const forUser = (me, opponent) => (isMe ? me : opponent);
  const direction = color === "w" ? 1 : -1;
  const minorsText =
    undeveloped === 1 ? "eine Leichtfigur steht" : `${NUMBER_WORDS[undeveloped]} Leichtfiguren stehen`;
  const kingSquare = piecesOf(before, color).find((piece) => piece.type === "k").square;

  // Rochaderecht verloren
  if (
    canCastle(castlingBefore) &&
    !canCastle(castlingAfter) &&
    "kr".includes(move.piece) &&
    !/^O-O/.test(move.san) &&
    !isEndgame
  ) {
    reasons.push(
      `${san} kostet ${forUser("dich", "den Gegner")} das Recht zu rochieren. ${capitalize(names.p("k", color))} bleibt in der Mitte.`,
    );
  }

  // Dame zu früh unterwegs
  if (move.piece === "q" && moveNumber <= 8 && undeveloped >= 2 && !move.captured) {
    reasons.push(
      `Die Dame kommt sehr früh heraus und kann angegriffen werden, ${minorsText} noch auf den Startfeldern.`,
    );
  }

  // Bauern vor dem König gelockert
  if (move.piece === "p" && /^f[27]$/.test(move.from) && /^[eg][18]$/.test(kingSquare) && moveNumber <= 20) {
    reasons.push(
      `Der f-Bauer schützt ${names.p("k", color, "acc")}. Nach ${san} ist der Weg zu ihm offener.`,
    );
  }

  if (
    move.piece === "p" &&
    /^[gh][27]$/.test(move.from) &&
    /^[gh][18]$/.test(kingSquare) &&
    !isEndgame &&
    move.to[1] !== (color === "w" ? "3" : "6")
  ) {
    reasons.push(`${san} lockert die Bauern vor ${names.p("k", color, "dat")}.`);
  }

  if (
    move.piece === "p" &&
    /^[gh][27]$/.test(move.from) &&
    /^[45]$/.test(move.to[1]) &&
    moveNumber <= 12 &&
    /^e[18]$/.test(kingSquare) &&
    canCastle(castlingAfter)
  ) {
    reasons.push(
      `${san} lockert die Bauern, hinter denen ${names.p("k", color)} nach der Rochade stehen soll.`,
    );
  }

  if (
    move.piece === "p" &&
    /^[abgh]/.test(move.from) &&
    moveNumber <= 10 &&
    undeveloped >= 2 &&
    !move.captured
  ) {
    reasons.push(
      `${/^[ah]/.test(move.from) ? "Ein Randbauernzug kostet hier Zeit" : `${san} bringt keine Figur ins Spiel`}: ${capitalize(minorsText)} noch auf den Startfeldern.`,
    );
  }

  if (
    "nb".includes(move.piece) &&
    moveNumber <= 10 &&
    undeveloped >= 2 &&
    !move.captured &&
    moves &&
    ply >= 2
  ) {
    // Dieselbe Figur mehrmals gezogen: ihre Züge zurückverfolgen
    let from = move.from;
    let repeats = 0;

    for (let i = ply - 2; i >= 0; i -= 2) {
      if (moves[i].to === from && moves[i].piece === move.piece) {
        repeats++;
        from = moves[i].from;
      }
    }

    if (repeats) {
      reasons.push(
        `${forUser("Du ziehst", "Der Gegner zieht")} ${pieceText(move.piece, "acc")} schon zum ${["", "zweiten", "dritten", "vierten"][repeats] || "wiederholten"} Mal, ${minorsText} noch auf den Startfeldern.`,
      );
    }
  }

  if (
    move.captured &&
    materialDiff <= -2 &&
    PIECE_VALUE[move.captured] >= 3 &&
    (reply?.capture?.back || isEndgame)
  ) {
    reasons.push(
      `${forUser("Du hast", "Der Gegner hat")} weniger Material. Jeder Abtausch bringt dann die andere Seite dem Gewinn näher.`,
    );
  }

  if (
    "nbrq".includes(move.piece) &&
    !move.captured &&
    !reasons.length &&
    (Number(move.to[1]) - Number(move.from[1])) * direction <= -2 &&
    move.to[1] === (color === "w" ? "1" : "8")
  ) {
    reasons.push(
      `${san} zieht ${pieceText(move.piece, "acc")} ganz zurück. Dort ${isFeminine(move.piece) ? "hat sie" : "hat er"} wenig Einfluss.`,
    );
  }

  if (move.captured && reply?.capture?.back && reply.mv.piece === "p") {
    const after = reply.after;
    const file = reply.mv.to[0];

    if (
      piecesOf(after, reply.color).filter((piece) => piece.type === "p" && piece.square[0] === file)
        .length === 1
    ) {
      reasons.push(
        `Nach dem Abtausch steht dort ${names.p("p", reply.color)}, und ${isMe ? "dein Gegner hat" : "du hast"} die ${reply.mv.from[0]}-Linie geöffnet.`,
      );
    }
  }

  return reasons;
}

/** Welcher Bauer wandelt in dieser Zugfolge um, und nach wie vielen Zügen? */
export function findPromotion(fen, ucis, color) {
  const chess = new Chess(fen);
  const bestByPiece = new Map();
  let count = 0;

  for (const uci of ucis) {
    let move;

    try {
      move = chess.move(parseUci(uci));
    } catch {
      return null;
    }

    if (move.color !== color || (count++, move.piece !== "p")) {
      continue;
    }
    const square = bestByPiece.get(move.from) || move.from;

    bestByPiece.delete(move.from);
    bestByPiece.set(move.to, square);
    if (move.promotion === "q") {
      return { sq: square, n: count };
    }
  }

  return null;
}
