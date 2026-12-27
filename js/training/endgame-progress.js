// endgame-progress.js
//
// Lernstand der Endspiel-Lektionen mit Wiederholung in wachsenden Abständen.

import { t } from "../core/i18n.js";
import { DAY, nowSeconds } from "../core/util.js";
import { store } from "../store/state.js";
import { saveEndgame } from "../store/progress.js";
import { LESSONS } from "../data/endgame-lessons.js";

export const lessonById = (id) => LESSONS.find((lesson) => lesson.id === id);

/** Abstand bis zur nächsten Wiederholung, je Stufe in Tagen. */
export const REVIEW_DAYS = [1, 3, 7, 16, 35, 90];

export const lessonProgress = (id) =>
  store.endgames[id] || { learned: false, runs: 0, clean: 0, level: 0, due: 0 };

/** Stand für die Anzeige: { cls, label }. */
export function lessonStatus(id) {
  const progress = lessonProgress(id);
  if (!progress.learned && !progress.runs) {
    return { cls: "new", label: t("Neu") };
  }
  if (progress.level === 0) {
    return { cls: "due", label: t("Noch üben") };
  }
  if (progress.due <= nowSeconds()) {
    return { cls: "due", label: t("Wiederholen") };
  }

  return { cls: "ok", label: "★".repeat(Math.min(progress.level, 5)) + t(" sitzt") };
}

/** Lektionen, deren Wiederholung fällig ist. */
export const dueLessons = () =>
  LESSONS.filter((lesson) => {
    const progress = lessonProgress(lesson.id);
    return progress.runs > 0 && progress.level > 0 && progress.due <= nowSeconds();
  });

/** Speichert eine Übungsrunde. Fehlerfrei steigt die Stufe, sonst sinkt sie. */
export async function recordLesson(id, clean) {
  const progress = { ...lessonProgress(id), learned: true };
  progress.runs++;

  if (clean) {
    progress.clean++;
    progress.level = Math.min(progress.level + 1, REVIEW_DAYS.length);
    progress.due = nowSeconds() + REVIEW_DAYS[progress.level - 1] * DAY;
  } else {
    progress.level = Math.max(0, progress.level - 1);
    progress.due = nowSeconds();
  }

  await saveEndgame(id, progress);

  return progress;
}

export const markLearned = (id) => saveEndgame(id, { ...lessonProgress(id), learned: true });

/** Welche Endspiele kamen in den eigenen Partien vor, und wie liefen sie? */
export function endgameExperience() {
  const byLesson = {};

  for (const game of store.games) {
    for (const [, lessonId, , , loss] of store.analysis.get(game.id)?.cmp?.e || []) {
      if (!lessonId) {
        continue;
      }
      const entry = (byLesson[lessonId] ??= { id: lessonId, n: 0, loss: 0, bad: 0 });
      entry.n++;
      entry.loss += loss;
      if (loss >= 20) {
        entry.bad++;
      }
    }
  }

  return byLesson;
}
