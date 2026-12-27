// daily-plan.js
//
// Stellt den Trainingsplan für heute zusammen und zählt mit, was erledigt ist.

import { DAY, nowSeconds } from "../core/util.js";
import { MISTAKE_CATEGORIES } from "../analysis/mistakes.js";
import { MIN_GAP } from "../analysis/uci.js";
import { COMPARE_VERSION } from "../analysis/peer-stats.js";
import { emit, store } from "../store/state.js";
import { savePlan } from "../store/progress.js";
import { LESSONS } from "../data/endgame-lessons.js";
import { dueLessons, lessonProgress, lessonStatus } from "./endgame-progress.js";
import {
  recentMistakes,
  themeByKey,
  themeReason,
  THEMES_FOR_MISTAKE,
  today,
  weightedThemes,
} from "./tactics.js";
import { isDue, openingMistakeSummary } from "../views/opening-mistakes.js";
import { nextLine } from "../views/openings.js";
import { missedWins } from "./missed-wins.js";

const NON_TACTICAL = new Set(["opening", "positional", "endgame", "stalemate"]);

/** Fortlaufende Nummer des Tages. Damit wechselt der Plan täglich. */
const dayNumber = () => {
  const date = new Date();
  return Math.floor((date.getTime() - date.getTimezoneOffset() * 60000) / 86400000);
};

const countText = (count, singular, plural) => `${count} ${count === 1 ? singular : plural}`;
export const isClearPuzzle = (puzzle) => puzzle.gap >= MIN_GAP;

const newPlan = () => ({ d: today(), log: {}, last: store.plan?.last || {}, tasks: null, round: 0 });

const todaysPlan = () => (store.plan?.d === today() ? store.plan : (store.plan = newPlan()));

/** Meldet eine erledigte Übung, z. B. logTraining("lichess", "f"). */
export async function logTraining(kind, key = "*", countTotal = true) {
  const plan = todaysPlan();
  for (const item of new Set(countTotal ? [key, "*"] : [key])) {
    plan.log[kind + ":" + item] = (plan.log[kind + ":" + item] || 0) + 1;
  }
  plan.last[kind] = Math.round(nowSeconds());
  await savePlan(plan);
  emit("plan");
}

const loggedCount = (plan, task) => plan.log[task.kind + ":" + task.key] || 0;
export const taskDone = (task) =>
  Math.max(0, Math.min(task.goal, loggedCount(todaysPlan(), task) - (task.from || 0)));
export const isTaskDone = (task) => taskDone(task) >= task.goal;

/** Fehlerarten nach verlorener Gewinnchance, mit Vergleich zu den Gegnern. */
export function costlyMistakes() {
  const { games, list, ids } = recentMistakes(60);
  const peerCounts = {};
  let gamesWithPeers = 0;

  for (const item of ids) {
    const cmp = store.analysis.get(item)?.cmp;
    if (cmp?.v === COMPARE_VERSION && cmp.op) {
      gamesWithPeers++;
      for (const [key, value] of Object.entries(cmp.op.f)) {
        peerCounts[key] = (peerCounts[key] || 0) + value;
      }
    }
  }

  return {
    games,
    list: list.map((entry) => ({
      ...entry,
      loss: entry.drop / games,
      peer: gamesWithPeers === games ? peerCounts[entry.cat] || 0 : null,
    })),
  };
}

/** Verlorene Gewinnchance je Partie in einer Phase. */
const lossInPhase = (phase) => {
  const { ids, games } = recentMistakes(60);
  let loss = 0;

  for (const item of ids) {
    for (const mistake of store.analysis.get(item).mistakes) {
      if (mistake.phase === phase) {
        loss += Math.min(mistake.drop || 0, 60);
      }
    }
  }

  return games ? loss / games : 0;
};

const focusText = (mistake, games) =>
  `${mistake.n}-mal in deinen letzten ${games} Partien${mistake.peer != null ? `, bei deinen Gegnern ${mistake.peer}-mal` : ""}`;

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

/** Endspiel-Lektion: fällige zuerst, dann die mit teuren Fehlern in eigenen Partien, dann neue. */
function nextLesson(excludeId) {
  const experience = endgameExperience();
  const due = dueLessons().find((item) => item.id !== excludeId);

  if (due) {
    return { l: due, why: "Diese Lektion ist zur Wiederholung fällig." };
  }
  const notMastered = LESSONS.filter(
    (lesson) => lesson.id !== excludeId && lessonStatus(lesson.id).cls !== "ok",
  );
  const costly = notMastered
    .filter((item) => experience[item.id]?.n >= 2 && experience[item.id].loss > 0)
    .sort((a, b) => experience[b.id].loss - experience[a.id].loss)[0];

  if (costly && experience[costly.id].loss >= 30) {
    const stats = experience[costly.id];
    return {
      l: costly,
      why: `Dieses Endspiel hattest du in ${stats.n} Partien${stats.bad ? `. Dabei ist dir ${stats.bad}-mal viel Gewinnchance verloren gegangen` : ""}.`,
    };
  }

  if (notMastered[0]) {
    return {
      l: notMastered[0],
      why: lessonProgress(notMastered[0].id).runs
        ? "Diese Lektion sitzt noch nicht."
        : "Diese Grundlage hast du noch nicht geübt.",
    };
  }

  return null;
}

/**
 * Wählt die Aufgaben: Wiederholungen, Schwerpunkt-Taktik, eigene Fehler, dann Eröffnung, Endspiel oder
 * verpasste Siege.
 */
function buildTasks(plan) {
  const seed = dayNumber() + plan.round;
  const tasks = [];
  const { games, list } = costlyMistakes();

  /** Nimmt eine Aufgabe auf. from = was heute schon vor dieser Runde erledigt war. */
  const addTask = (task) => {
    if (task) {
      tasks.push({
        id: `${plan.round}-${tasks.length}`,
        from: plan.round ? loggedCount(plan, task) : 0,
        ...task,
      });
    }
  };

  // 1. Fällige Wiederholungen
  const puzzles = [...store.puzzles.values()].filter(isClearPuzzle);
  const puzzleCount = puzzles.filter((puzzle) => puzzle.tries > 0 && puzzle.due <= nowSeconds()).length;

  if (puzzleCount) {
    const dueCount = Math.min(puzzleCount, 8);
    addTask({
      kind: "wdh",
      key: "*",
      goal: dueCount,
      min: dueCount,
      title: `${countText(dueCount, "eigenen Fehler", "eigene Fehler")} wiederholen`,
      why: `${countText(puzzleCount, "Puzzle ist", "Puzzles sind")} zur Wiederholung fällig.`,
      href: "#/training/fehler?cat=all",
    });
  }

  // 2. Schwerpunkt: einer der drei teuersten taktischen Fehler, täglich wechselnd
  const tactical = list.filter((entry) => !NON_TACTICAL.has(entry.cat) && entry.n >= 2).slice(0, 3);
  const mistake = tactical.length ? tactical[[0, 1, 0, 2][seed % 4] % tactical.length] : null;

  plan.focus = mistake && { cat: mistake.cat, n: mistake.n, games, loss: mistake.loss, peer: mistake.peer };

  if (mistake) {
    const themeWeights = Object.entries(THEMES_FOR_MISTAKE[mistake.cat]).sort((a, b) => b[1] - a[1]);
    const theme = themeByKey(themeWeights[(seed >> 1) % Math.min(3, themeWeights.length)][0]);
    const ownPuzzles = puzzles.filter(
      (puzzle) => puzzle.cat === mistake.cat && (puzzle.tries === 0 || puzzle.due <= nowSeconds()),
    ).length;

    addTask({
      kind: "lichess",
      key: theme.k,
      goal: 8,
      min: 8,
      title: `8 Puzzles zum Thema ${theme.name}`,
      why: `Hilft gegen „${MISTAKE_CATEGORIES[mistake.cat].label}“: ${focusText(mistake, games)}.`,
      href: "#/training/puzzles?thema=" + theme.id,
    });

    // Dazu eigene Stellungen derselben Art, wenn es genug gibt, sonst gemischte
    const category = ownPuzzles >= 3 ? mistake.cat : null;
    const openPuzzles = puzzles.filter(
      (puzzle) => !NON_TACTICAL.has(puzzle.cat) && (puzzle.tries === 0 || puzzle.due <= nowSeconds()),
    ).length;
    const puzzleGoal = Math.min(5, category ? ownPuzzles : openPuzzles);

    if (puzzleGoal) {
      addTask({
        kind: "fehler",
        key: category || "*",
        goal: puzzleGoal,
        min: puzzleGoal,
        title: category
          ? `${countText(puzzleGoal, "eigener Fehler", "eigene Fehler")}: ${MISTAKE_CATEGORIES[category].label}`
          : `${countText(puzzleGoal, "eigener Fehler", "eigene Fehler")} aus deinen Partien`,
        why: "Stellungen aus deinen Partien. Finde den Zug, den du dort gebraucht hättest.",
        href: "#/training/fehler?cat=" + (category || "tactics"),
      });
    }
  } else {
    const theme = weightedThemes()[seed % 3];
    addTask({
      kind: "lichess",
      key: "*",
      goal: 10,
      min: 10,
      title: "10 gemischte Puzzles",
      why: themeReason(theme) || "Taktik entscheidet auf deinem Niveau die meisten Partien.",
      href: "#/training/puzzles?thema=",
    });
  }

  // 3. Eröffnung, Endspiel oder verpasste Siege
  const wins = missedWins();
  const recentIds = new Set(recentMistakes(60).ids);
  const winCount = wins.filter((win) => recentIds.has(win.id)).length;
  const win = wins.find((win) => !store.wins?.[win.id]?.won);

  const daysSince = (kinds) => {
    const lastTime = Math.max(...kinds.map((kind) => plan.last[kind] || 0));
    return lastTime ? Math.min(7, (nowSeconds() - lastTime) / DAY) : 7;
  };

  const openingFixes = openingMistakeSummary();
  const repeated = openingFixes.repeated.filter(isDue);
  const next = nextLine();
  const lesson = nextLesson(plan.round ? plan.lesson : null);

  /** Eröffnungsfehler korrigieren oder die nächste Variante lernen. */
  const openingTask = () => {
    if (repeated.length && (seed % 2 || !next)) {
      const goal = Math.min(3, repeated.length);
      return {
        kind: "opfix",
        key: "*",
        goal,
        min: 2 * goal,
        title: `${countText(goal, "Eröffnungsfehler", "Eröffnungsfehler")} korrigieren`,
        why: `In ${countText(openingFixes.repeated.length, "Stellung", "Stellungen")} spielst du in den ersten 12 Zügen immer wieder denselben schwachen Zug.`,
        href: "#/eroeffnungen/fehler/" + repeated[0].id,
      };
    }

    if (next) {
      return {
        kind: "kurs",
        key: "*",
        goal: 1,
        min: 4,
        title: `Variante ${next.learned ? "üben" : "lernen"}: ${next.course}, ${next.name}`,
        why: next.why,
        href: next.href,
      };
    }

    return null;
  };

  // w = Gewicht: Was viel kostet und lange nicht dran war, kommt zuerst
  const candidates = [
    { w: Math.sqrt(lossInPhase("opening")) * (1 + daysSince(["opfix", "kurs"])), f: openingTask },
    {
      w: Math.sqrt(Math.max(lossInPhase("end"), 2)) * (1 + daysSince(["endspiel"])),
      f: () => {
        if (lesson) {
          plan.lesson = lesson.l.id;
          return {
            kind: "endspiel",
            key: "*",
            goal: 1,
            min: 6,
            title: `Endspiel: ${lesson.l.name}`,
            why: lesson.why,
            href: `#/training/endspiele/${lesson.l.id}${lessonProgress(lesson.l.id).learned ? "?modus=ueben" : ""}`,
          };
        }
        return null;
      },
    },
    {
      w: games ? Math.sqrt((winCount * 40) / games) * (1 + daysSince(["sieg"])) : 0,
      f: () => {
        if (win) {
          return {
            kind: "sieg",
            key: "*",
            goal: 1,
            min: 5,
            title: "Einen verpassten Sieg nachholen",
            why: `In ${winCount || wins.length} ${winCount ? `deiner letzten ${games} Partien` : "Partien"} standest du klar auf Gewinn und hast nicht gewonnen.`,
            href: "#/training/siege/" + encodeURIComponent(win.id),
          };
        }
        return null;
      },
    },
  ].sort((a, b) => b.w - a.w);

  let added = 0;

  for (const candidate of candidates) {
    if (added >= (puzzleCount ? 2 : 3)) {
      break;
    }
    const task = candidate.f();

    if (task) {
      addTask(task);
      added++;
    }
  }

  plan.tasks = tasks;
  plan.basis = games;

  return plan;
}

/** Plan für heute. Neu gebaut wird er auch, wenn inzwischen viel mehr Partien analysiert sind. */
export function currentPlan() {
  const plan = todaysPlan();
  const games = recentMistakes(60).games;

  if (!(
    plan.tasks &&
    !(plan.basis < 20 && games >= plan.basis * 1.5 + 5 && !plan.tasks.some((task) => taskDone(task)))
  )) {
    buildTasks(plan);
    savePlan(plan);
  }

  return plan;
}

/** „Weitere Aufgaben vorschlagen“. */
export function nextRound() {
  const plan = todaysPlan();
  plan.round = (plan.round || 0) + 1;
  buildTasks(plan);
  savePlan(plan);
  activeTaskId = null;

  return plan;
}

const TASK_ROUTES = {
  wdh: "#/training/fehler",
  fehler: "#/training/fehler",
  lichess: "#/training/puzzles",
  endspiel: "#/training/endspiele",
  sieg: "#/training/siege",
  opfix: "#/eroeffnungen",
  kurs: "#/eroeffnungen",
};

let activeTaskId = null;

export const setActiveTask = (task) => {
  activeTaskId = task.id;
};

/** Die Aufgabe, an der gerade gearbeitet wird, falls die Seite dazu passt. */
export function activeTask(hash) {
  const plan = store.plan;
  if (!activeTaskId || plan?.d !== today() || !plan.tasks) {
    return null;
  }
  const index = plan.tasks.findIndex((task) => task.id === activeTaskId);
  const task = plan.tasks[index];

  if (task && hash.startsWith(TASK_ROUTES[task.kind])) {
    return {
      t: task,
      i: index,
      n: plan.tasks.length,
      next: plan.tasks.find((task) => !isTaskDone(task)) || null,
    };
  }

  return null;
}
