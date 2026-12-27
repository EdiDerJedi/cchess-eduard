// opening-courses.js
//
// Bereitet die Eröffnungskurse auf: aus dem Text werden Züge mit Stellungen und Erklärungen.

import { Chess } from "../vendor/chess.js";
import { t, translated } from "../core/i18n.js";
import { OPENING_COURSES } from "../data/opening-courses.js";

/** Zerlegt „e4 e5 {Erklärung} Nf3“ in Züge mit Erklärung. */
function parseMoves(text) {
  const steps = [];

  for (const item of text.matchAll(/\{([^}]*)\}|(\S+)/g)) {
    if (item[1] != null) {
      if (steps.length) {
        steps[steps.length - 1].note = t(item[1].trim());
      }
    } else {
      steps.push({ san: item[2] });
    }
  }

  return steps;
}

let coursesCache = null;

/** Alle Kurse. Eine Erklärung gilt in jeder Variante, die mit denselben Zügen beginnt. */
export function courses() {
  if (!coursesCache) {
    coursesCache = translated(OPENING_COURSES).map((course) => {
      const notes = new Map();

      const lines = course.lines.map((line) => {
        const parsed = parseMoves(line.moves);
        const chess = new Chess();
        const steps = [];
        let key = "";

        for (const item of parsed) {
          const fen = chess.fen();
          const move = chess.move(item.san);
          key += (key ? " " : "") + move.san;
          if (item.note) {
            notes.set(key, item.note);
          }

          steps.push({
            san: move.san,
            uci: move.from + move.to + (move.promotion || ""),
            before: fen,
            after: chess.fen(),
            mine: move.color === course.side,
            key,
          });
        }

        return { ...line, key: course.id + "/" + line.id, steps };
      });

      for (const line of lines) {
        for (const step of line.steps) {
          step.note = notes.get(step.key) || "";
        }
      }

      return { ...course, lines };
    });
  }
  return coursesCache;
}
