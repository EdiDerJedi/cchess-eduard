// play-levels.js
//
// Die Spielstärken für ganze Partien gegen Stockfish.
//
// Stockfishs eigene Bremse (UCI_Elo) reicht nur von 1320 bis 3190. Deshalb gibt es drei Arten von Stufen:
//   spread   unter 1320: Lite bewertet alle Züge kurz, dann entscheidet der Zufall. Gute Züge kommen öfter
//            dran als schlechte. Je größer spread, desto öfter spielt Stockfish etwas Schlechtes.
//   elo      Stockfishs eigene Bremse
//   (nichts) volle Stärke
//
// Die Werte für spread stammen aus Testpartien gegen UCI_Elo 1320 und 1600. Die Zahlen gelten also für
// Computergegner, ein Mensch mit derselben Zahl auf chess.com kann stärker oder schwächer sein.

import { t } from "../core/i18n.js";

export const LEVELS = [
  { elo: 400, name: t("Anfänger"), spread: 230 },
  { elo: 800, name: t("Einsteiger"), spread: 140 },
  { elo: 1200, name: t("Hobbyspieler"), spread: 85 },
  { elo: 1600, name: t("Vereinsspieler"), limited: true },
  { elo: 2000, name: t("Starker Vereinsspieler"), limited: true },
  { elo: 2400, name: t("Meister"), limited: true },
  { elo: 2800, name: t("Weltklasse"), limited: true },
  { elo: 3200, name: t("Volle Stärke") },
];

/** Rechentiefe der Stufen mit spread. Eine andere Tiefe verändert die Spielstärke. */
const SPREAD_DEPTH = 4;

/** Ab hier zählt eine Bewertung nicht weiter, in Hundertstel Bauern. */
const MAX_SCORE = 1200;

const scoreOf = (line) =>
  line.mate != null
    ? Math.sign(line.mate) * (MAX_SCORE + 300)
    : Math.max(-MAX_SCORE, Math.min(MAX_SCORE, line.cp));

/** Wählt zufällig einen Zug. lines = alle Züge mit Bewertung, bessere sind wahrscheinlicher. */
export function pickWeakMove(lines, spread, random = Math.random) {
  const best = Math.max(...lines.map(scoreOf));
  const weights = lines.map((line) => Math.exp((scoreOf(line) - best) / spread));
  let rest = random() * weights.reduce((sum, weight) => sum + weight, 0);

  for (let i = 0; i < lines.length; i++) {
    rest -= weights[i];
    if (rest <= 0) {
      return lines[i].best;
    }
  }
  return lines[0].best;
}

/** Zug von Stockfish auf einer Stufe, z. B. „e7e5“. moves = alle bisherigen Züge ab der Grundstellung. */
export async function levelMove(engine, level, moves) {
  const position = "position startpos" + (moves.length ? " moves " + moves.join(" ") : "");

  if (level.spread) {
    return pickWeakMove(await engine.allMoves(position, SPREAD_DEPTH), level.spread);
  }
  return level.limited
    ? engine.bestMove(position, "depth 16 movetime 1500", level.elo)
    : engine.bestMove(position, "movetime 1500");
}
