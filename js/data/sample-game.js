// sample-game.js
//
// Beispielpartie für alle, die sich ohne chess.com-Namen umsehen wollen:
// Paul Morphy gegen den Herzog von Braunschweig und Graf Isouard, gespielt 1858 in der Pariser Oper.
//
// Die Analyse liegt bei, damit sie sofort zu sehen ist und nicht erst Stockfish geladen werden muss.

import { t } from "../core/i18n.js";
import { gameFromPgn } from "../chesscom/api.js";

export const SAMPLE_ID = "beispiel";

const PLAYER = "Paul Morphy";

const PGN = `[Event "Pariser Oper"]
[White "${PLAYER}"]
[Black "${t("Herzog und Graf")}"]
[Result "1-0"]
[Termination "${PLAYER} won by checkmate"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5
10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8
17. Rd8# 1-0`;

/**
 * Stockfish 19 (volle Version, Tiefe 12), eine Zeile je Stellung: Bewertung aus Sicht von Weiß in
 * Hundertstel Bauern oder #Züge bis zum Matt, danach die beste Zugfolge.
 */
const EVALUATIONS = `38 e2e4 e7e5 g1f3 g8f6 d2d4 f6e4 f1d3 d7d5 f3e5 b8d7
38 e7e5 g1f3 g8f6 d2d4 d7d5 f3e5 f6e4 f1d3 b8d7 e5d7
38 g1f3 g8f6 d2d4 d7d5 f3e5 f6e4 f1d3 b8d7 e5d7 c8d7
39 g8f6 d2d4 d7d5 f3e5 f6e4 f1d3 b8d7 e1g1 d7e5 d4e5
54 d2d4 b8d7 f1c4 g8f6 e1g1 e5d4 f3d4
43 e5d4 f3d4 g8f6 b1c3 f8e7 f1d3 e8g8 h2h3 b8c6 d4c6
107 d4e5 b8c6 e5d6 f8d6 b1c3 g8f6 h2h3 g4h5 f1b5 e8g8
101 b8c6 e5d6 f8d6 h2h3 g4h5 f1b5 g8f6 b1c3 e8g8 e1g1
183 d1f3 d6e5 f3b3 b8d7 c1e3 f8c5 e3c5 d7c5 b3b5 c5d7
166 d6e5 f3b3 b8d7 c1e3 f8c5 e3c5 d7c5 b3b5 c5d7 b5b7
176 f3b3 b8d7 f1c4 d8f6 b3b7 a8b8 b7a6 f6a6 c4a6
176 d8d7 f3b3 c7c6 c1e3 d7c7 b1c3 b7b5 c3b5 c6b5 c4b5
266 f3b3 f8c5 c4f7 e8e7 f7d5 b8d7 b1d2 c7c6 d5c4 b7b5
248 f8c5 c4f7 e8f8 f7d5 c7c6 d5e6 d8e7 e6h3 f6e4 e1g1
367 b3b7 e7b4 b7b4 f8b4 e1e2 a7a5 h1d1 e8e7 f2f3 a5a4
277 c7c6 c1g5 b8a6 c4a6 b7a6 b3c4 e7e6 c4e6 f7e6 f2f3
277 c1g5 b8a6 c4a6 b7a6 b3c4 e7e6 c4e6 f7e6 f2f3 f8b4
258 b8a6 c4a6 b7a6 b3c4 e7e6 c4e6 f7e6 f2f3 f8e7 g5e3
488 c3b5 e7b4 b3b4 f8b4 c2c3 c6b5 c4b5 b8d7 c3b4 a8b8
428 e7b4 b5c3 b4b3 a2b3 a7a5 e1e2 b8d7 f2f3
693 c4b5 e8d8 e1c1 d8c8 d1d3 e7c7 d3c3 f8c5 g5f6 g7f6
693 b8d7 e1c1 e7b4 g5f6 g7f6 b5d7 e8d8 b3b4 f8b4 d7b5
665 e1c1 e7b4 g5f6 g7f6 b5d7 e8d8 b3b4 f8b4 d7b5 d8c7
698 e7c5 g5f6 f8d6 f6h4 e8g8 b5d7
716 d1d7 d8d7 h1d1 e7b4 g5f6 g7f6 b5d7 e8d8 d7b5 d8c7
711 d8d7 h1d1 e7b4 g5f6 g7f6 b5d7 e8d8 d7b5 d8c7 b3f7
706 h1d1 e7b4 g5f6 g7f6 b5d7 e8d8 d7b5 d8c7 b3f7 c7b6
706 e7b4 g5f6 g7f6 b5d7 e8d8 d7b5 d8c7 b3f7 c7b6 f7f6
860 g5f6 g7f6 b5d7 e6d7 b3b8 e8e7 d1d7 e7d7 b8b5 d7c7
295 f6d7 b3b7 f7f6 b7c8 e8e7 g5e3 g7g6 c8c7 e7e8 a2a4
#2 b3b8 d7b8 d1d8
#1 d7b8 d1d8
#1 d1d8`;

/** Die Partie im Format der App. Als Datum gilt der heutige Tag, damit sie im gewählten Zeitraum liegt. */
export const sampleGame = () => ({
  ...gameFromPgn(PGN, PLAYER),
  id: SAMPLE_ID,
  url: null,
  me: PLAYER,
  opening: "Philidor Defense",
  family: "Philidor Defense",
});

/** Die fertige Analyse dazu. Steigt ANALYSIS_VERSION, prüft die App die Partie von selbst neu. */
export const sampleAnalysis = () => ({
  v: 1,
  sf: "voll",
  depth: 12,
  color: "w",
  n: 33,
  ev: [
    ...EVALUATIONS.split("\n").map((row) => {
      const [score, ...moves] = row.split(" ");
      const best = { b: moves[0], pv: moves.join(" ") };
      return score[0] === "#" ? { m: +score.slice(1), ...best } : { c: +score, ...best };
    }),
    { m: 0, w: "w" }, // Matt auf dem Brett
  ],
  mistakes: [
    {
      ply: 28,
      sev: "blunder",
      cat: "captureMissed",
      text: "♗xf6 hätte Material gewonnen: 15. ♗xf6 gxf6 16. ♗xd7+ ♕xd7 17. ♕b8+ ♔e7 18. ♖xd7+.",
      drop: 21,
      piece: "n",
      moved: "b",
      phase: "middle",
      tags: [],
      played: "b5d7",
      best: "g5f6",
      san: "Bxd7+",
      sanBest: "Bxf6",
    },
  ],
});
