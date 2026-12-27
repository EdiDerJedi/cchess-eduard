// uci.js
//
// Liest die Textausgabe von Stockfish (UCI-Protokoll).

/** Macht aus einer „info …“-Zeile ein Objekt { depth, multipv, cp oder mate, best, pv }. */
export function parseInfoLine(line) {
  if (!line.startsWith("info") || !line.includes(" pv ") || / (upper|lower)bound /.test(line)) {
    return null;
  }
  const match = line.match(/ depth (\d+)/);
  const cpMatch = line.match(/ score cp (-?\d+)/);
  const mateMatch = line.match(/ score mate (-?\d+)/);
  const parts = line.split(" pv ")[1].trim().split(/\s+/);

  if (!match || (!cpMatch && !mateMatch)) {
    return null;
  }
  const multipvMatch = line.match(/ multipv (\d+)/);

  return {
    multipv: multipvMatch ? +multipvMatch[1] : 1,
    depth: +match[1],
    cp: cpMatch ? +cpMatch[1] : undefined,
    mate: mateMatch ? +mateMatch[1] : undefined,
    best: parts[0],
    pv: parts.slice(0, 10),
  };
}

/** So viele Prozentpunkte muss der beste Zug vor dem zweitbesten liegen, damit ein Puzzle eindeutig ist. */
export const MIN_GAP = 12;

/** Abstand zwischen bestem und zweitbestem Zug in Prozentpunkten. */
export function gapBetweenTopTwo(lines) {
  if (lines.length < 2) {
    return 0;
  }
  const chanceOf = (line) =>
    line.mate != null ? (line.mate > 0 ? 100 : 0) : 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * line.cp)) - 1);
  let gap = chanceOf(lines[0]) - chanceOf(lines[1]);
  const mate = lines[0].mate;
  const secondMate = lines[1].mate;

  if (mate > 0 && mate <= 3 && !(secondMate > 0)) {
    gap = Math.max(gap, 30);
  }

  return Math.round(gap);
}
