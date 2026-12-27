// sites.js
//
// Von welcher Schachseite kommt eine Partie? Partien von chess.com haben kein Feld site,
// weil es anfangs nur chess.com gab. Die Wertungen beider Seiten sind nicht vergleichbar.

/** Anzeigenamen der Schachseiten. */
export const SITES = { chesscom: "chess.com", lichess: "Lichess" };

/** Stammt dieser PGN-Text von Lichess? */
export const isLichessPgn = (pgn) => /^\s*\[(?:Site|GameId)\s+"[^"]*lichess\.org/m.test(pgn || "");

/** „chesscom“ oder „lichess“. Früher eingefügte PGN von Lichess haben noch kein Feld site. */
export const siteOf = (game) =>
  game.site || (game.pasted && isLichessPgn(game.pgn) ? "lichess" : "chesscom");
