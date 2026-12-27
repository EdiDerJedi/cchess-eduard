// endgame-types.js
//
// Erkennt, welches Endspiel auf dem Brett steht und welche Lektion dazu passt.

import { t } from "../core/i18n.js";

const emptyCount = () => ({ p: 0, n: 0, b: 0, r: 0, q: 0 });

/** Zählt die Figuren je Farbe, dazu Bauernfelder und Feldfarben der Läufer. */
function countMaterial(fen) {
  const count = { w: emptyCount(), b: emptyCount() };
  const pawns = { w: [], b: [] };
  const bishopColors = { w: [], b: [] };

  fen
    .split(" ")[0]
    .split("/")
    .forEach((part, index) => {
      let file = 0;
      for (const item of part) {
        if (item >= "1" && item <= "8") {
          file += +item;
          continue;
        }

        const name = item.toLowerCase();
        const color = item === name ? "b" : "w";

        if (name !== "k") {
          count[color][name]++;
        }
        if (name === "p") {
          pawns[color].push([file, 7 - index]);
        }
        if (name === "b") {
          bishopColors[color].push((file + 7 - index) % 2);
        }
        file++;
      }
    });

  return { n: count, pawns, bish: bishopColors };
}

const pieceCount = (material) => material.n + material.b + material.r + material.q;
const materialValue = (material) =>
  material.p + 3 * material.n + 3 * material.b + 5 * material.r + 9 * material.q;

/** Freibauer: kein gegnerischer Bauer vor ihm, weder auf seiner noch auf einer Nachbarlinie. */
const isPassedPawn = ([file, rank], color, enemyPawns) =>
  !enemyPawns.some(
    ([pawnFile, pawnRank]) =>
      Math.abs(pawnFile - file) <= 1 && (color === "w" ? pawnRank > rank : pawnRank < rank),
  );

/** Name, passende Lektion und Seite ("mehr", "weniger", "gleich") oder null. */
export function endgameType(fen, color) {
  const { n: count, pawns, bish: bishopColors } = countMaterial(fen);

  // Mehr als vier Figuren neben Königen und Bauern: noch kein Endspiel
  if (pieceCount(count.w) + pieceCount(count.b) > 4) {
    return null;
  }

  // strong = Seite mit mehr Material
  const strongColor = materialValue(count.w) >= materialValue(count.b) ? "w" : "b";
  const weakColor = strongColor === "w" ? "b" : "w";
  const strong = count[strongColor];
  const weak = count[weakColor];
  const side =
    materialValue(strong) === materialValue(weak) ? "gleich" : strongColor === color ? "mehr" : "weniger";
  const isStronger = side === "mehr";
  const describe = (kind, name, lesson) => ({ kind, name, lesson, side });

  // Eine Seite hat nur noch den König
  if (!pieceCount(weak) && !weak.p) {
    if (strong.q) {
      return describe("matt", t("Dame gegen König"), "dame");
    }
    if (strong.r >= 2) {
      return describe("matt", t("Zwei Türme gegen König"), "treppe");
    }
    if (strong.r) {
      return describe("matt", t("Turm gegen König"), "turm");
    }

    if (!pieceCount(strong) && strong.p) {
      if (pawns[strongColor].every(([file]) => file === 0 || file === 7)) {
        return describe("bauern", t("König und Bauer gegen König"), "randbauer");
      }
      return describe("bauern", t("König und Bauer gegen König"), isStronger ? "schluessel" : "halten");
    }

    if (
      strong.b === 1 &&
      !strong.n &&
      strong.p &&
      new Set(pawns[strongColor].map(([file]) => file)).size === 1 &&
      (pawns[strongColor][0][0] === 0 || pawns[strongColor][0][0] === 7) &&
      bishopColors[strongColor][0] !== (pawns[strongColor][0][0] + (strongColor === "w" ? 7 : 0)) % 2
    ) {
      return describe("verwerten", t("Läufer und Randbauer"), "falscherlaeufer");
    }

    return strong.p ? describe("verwerten", t("Eine Figur mehr"), "figurmehr") : null;
  }

  if (strong.q === 1 && pieceCount(strong) === 1 && !strong.p && !pieceCount(weak) && weak.p === 1) {
    return describe("verwerten", t("Dame gegen Bauer"), "damebauer");
  }

  // Nur noch Bauern auf dem Brett
  if (!pieceCount(strong) && !pieceCount(weak)) {
    const hasPassedPawn =
      pawns[strongColor].some((item) => isPassedPawn(item, strongColor, pawns[weakColor])) ||
      pawns[weakColor].some((item) => isPassedPawn(item, weakColor, pawns[strongColor]));
    return describe(
      "bauern",
      t("Bauernendspiel"),
      hasPassedPawn ? "quadrat" : strong.p === weak.p && strong.p >= 3 ? "durchbruch" : "opposition",
    );
  }

  if (strong.r === 1 && weak.r === 1 && pieceCount(strong) === 1 && pieceCount(weak) === 1) {
    return describe("turm", t("Turmendspiel"), isStronger ? "lucena" : "philidor");
  }
  const minorPieces = (material) => material.n + material.b;

  if (strong.q === weak.q && strong.r === weak.r && minorPieces(strong) - minorPieces(weak) === 1) {
    return describe("verwerten", t("Eine Figur mehr"), "figurmehr");
  }
  if (strong.q === weak.q && strong.r - weak.r === 1 && minorPieces(strong) === minorPieces(weak)) {
    return describe("verwerten", t("Ein Turm mehr"), "turmmehr");
  }
  if (strong.q && weak.q && pieceCount(strong) === 1 && pieceCount(weak) === 1) {
    return describe("dame", t("Damenendspiel"), null);
  }
  if (!strong.q && !weak.q && !strong.r && !weak.r) {
    return describe("leicht", t("Leichtfigurenendspiel"), null);
  }

  return describe("gemischt", t("Gemischtes Endspiel"), null);
}
