// progress.js
//
// Speichert Lernstände.

import { dbPut } from "../core/database.js";
import { emit, store } from "./state.js";

/** Puzzle aus einem eigenen Fehler. */
export async function savePuzzle(puzzle) {
  store.puzzles.set(puzzle.id, puzzle);
  await dbPut("puzzles", puzzle);
  emit("puzzles");
}

/** Lernstand einer Eröffnungsvariante. */
export async function saveOpening(key, progress) {
  store.openings[key] = progress;
  await dbPut("meta", { id: "openings", value: store.openings });
  emit("openings");
}

/** Lernstand eines Eröffnungsfehlers. */
export async function saveOpeningFix(id, progress) {
  store.opfix[id] = progress;
  await dbPut("meta", { id: "opfix", value: store.opfix });
  emit("openings");
}

/** Lernstand einer Endspiel-Lektion. */
export async function saveEndgame(id, progress) {
  store.endgames[id] = progress;
  await dbPut("meta", { id: "endgames", value: store.endgames });
  emit("puzzles");
}

/** Wertung und Lernstand der Lichess-Puzzles. */
export async function saveTactics(progress) {
  store.tactics = progress;
  await dbPut("meta", { id: "tactics", value: progress });
  emit("puzzles");
}

/** Partie gegen Stockfish: Stufe, Farbe und bisherige Züge. */
export const savePlay = (play) => {
  store.play = play;
  return dbPut("meta", { id: "play", value: play });
};

export async function saveTrainerErrors() {
  await dbPut("meta", { id: "trainerErr", value: store.trainerErr });
}
