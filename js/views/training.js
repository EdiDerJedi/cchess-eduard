// training.js
//
// Verteilt die Adressen unter #/training auf Endspiele und Puzzles.

import { renderEndgames } from "./endgames.js";
import { renderTactics } from "./tactics.js";

export function render(page, rerender, param, query) {
  const [tab, id] = (param || "").split("/");

  return tab === "endspiele"
    ? renderEndgames(page, rerender, id, query)
    : renderTactics(page, rerender, query);
}
