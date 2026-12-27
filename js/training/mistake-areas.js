// mistake-areas.js
//
// Die sechs Unterpunkte von „Fehler“: Was kostet am meisten, und welche Stellungen sind dort dran?
// Gezählt werden nur die letzten 100 Partien. Geben sie zu wenig zum Üben her, füllen ältere den Stapel auf.
// Selbst Gelöstes verschwindet und kommt nach einer Woche noch einmal dran (repeat.js), egal wie alt die Partie ist.

import { t } from "../core/i18n.js";
import { MISTAKE_CATEGORIES } from "../analysis/mistakes.js";
import { MIN_GAP } from "../analysis/uci.js";
import { winPercent } from "../analysis/notation.js";
import { store } from "../store/state.js";
import { recentMistakes } from "./tactics.js";
import { isOpen, isRepeat } from "./repeat.js";
import { fixProgress, isFixed, openingMistakes } from "./opening-mistakes.js";
import { isMissedWin, winningPosition, winProgress } from "./missed-wins.js";

/** So viele der neuesten analysierten Partien zählen. */
export const RECENT_GAMES = 100;

/** So viele Stellungen liegen höchstens in einem Stapel. Ist eine gelöst, rückt die nächste nach. */
const PILE_SIZE = 20;

/** So weit zurück wird höchstens gesucht, wenn die letzten Partien den Stapel nicht füllen. */
const PILE_GAMES = 500;

/** Unter so viel verlorener Gewinnchance pro Partie gilt ein Bereich als „Im Griff“. */
const OK_BELOW = 1;

/** Ab diesem Anteil am teuersten Bereich heißt es „Zuerst üben“. */
const FIRST_FROM = 0.6;

/** cats = Fehlerarten, die dazugehören. Verpasste Siege und Eröffnungsfehler werden eigens gesammelt. */
export const AREAS = [
  { id: "gabeln", name: t("Gabeln"), piece: "N", cats: ["forkMissed", "forkAllowed"] },
  {
    id: "figuren",
    name: t("Eingestellte Figuren"),
    piece: "R",
    cats: ["hungMoved", "threatIgnored", "hungOther"],
  },
  { id: "matts", name: t("Verpasste Matts"), piece: "Q", cats: ["mateMissed"] },
  { id: "siege", name: t("Verpasste Siege"), piece: "K", cats: [] },
  { id: "eroeffnung", name: t("Eröffnungsfehler"), piece: "B", cats: ["opening"] },
  { id: "endspiel", name: t("Endspielfehler"), piece: "P", cats: ["endgame"] },
];

export const LEVEL_LABELS = { first: t("Zuerst üben"), next: t("Danach"), ok: t("Im Griff") };

const NON_TACTICAL = new Set(["opening", "positional", "endgame"]);

/** Stapel quer durch alle taktischen Fehler. */
export const MIXED_PILE = "gemischt";

/** Name eines Stapels: Unterpunkt, einzelne Fehlerart oder gemischt. Sonst null. */
export const pileName = (id) =>
  AREAS.find((area) => area.id === id)?.name ||
  (Object.hasOwn(MISTAKE_CATEGORIES, id) ? MISTAKE_CATEGORIES[id].label : null) ||
  (id === MIXED_PILE ? t("Gemischte Fehler") : null);

/** Hat das Puzzle genau eine klar beste Lösung? */
export const isClearPuzzle = (puzzle) => puzzle.gap >= MIN_GAP;

/** Selbst gelöst, auch mit Hinweis oder im zweiten Versuch. Mit „Lösen“ aufgedeckt zählt nicht. */
export const isSolved = (puzzle) => puzzle.solved > 0 || puzzle.last === "clean" || puzzle.last === "helped";

const byDrop = (a, b) => b.drop - a.drop || b.end - a.end;

const sumDrops = (items) => items.reduce((sum, item) => sum + item.drop, 0);

/**
 * Stellungen aus der Eröffnung mit den Fehlern aus den letzten Partien. Dazu gehört jeder Fehler in einer
 * Stellung, die schon mindestens zweimal schiefging, und jeder ungenaue Zug ohne Materialverlust.
 */
function openingGroups(recentIds) {
  return openingMistakes()
    .map((entry) => ({
      id: entry.id,
      entry,
      items: entry.samples
        .filter(
          ({ g: game, m: mistake }) =>
            recentIds.has(game.id) && (entry.wrong >= 2 || mistake.cat === "opening"),
        )
        .map(({ g: game, m: mistake }) => ({ id: `${game.id}:${mistake.ply}`, drop: mistake.drop })),
    }))
    .filter((group) => group.items.length);
}

/** Offene Eröffnungsstellungen. Wiederholungen ohne neuen Fehler zählen mit ihrem größten Fehler. */
function openOpenings(recentIds) {
  const recent = new Map(openingGroups(recentIds).map((group) => [group.id, sumDrops(group.items)]));

  return openingMistakes()
    .filter((entry) => {
      const progress = fixProgress(entry.id);
      return isOpen(progress, isFixed(entry)) && (recent.has(entry.id) || progress.repeatAt != null);
    })
    .map((entry) => ({
      id: entry.id,
      drop: recent.get(entry.id) ?? Math.max(...entry.samples.map((sample) => sample.m.drop)),
      end: entry.occ.at(-1).end,
      repeat: isRepeat(fixProgress(entry.id), isFixed(entry)),
    }));
}

/** Offene Partien aus „Verpasste Siege“. */
function openWins(recentIds) {
  const planned = Object.keys(store.wins || {}).filter(
    (id) => winProgress(id).repeatAt != null && store.byId.has(id),
  );

  return recentWins(new Set([...recentIds, ...planned]))
    .filter((win) => isOpen(winProgress(win.id), winProgress(win.id).won > 0))
    .map((win) => ({ ...win, repeat: isRepeat(winProgress(win.id), winProgress(win.id).won > 0) }));
}

/** Verpasste Siege der letzten Partien. drop = Gewinnchance, die der Fehler gekostet hat, der den Sieg verspielt hat. */
function recentWins(recentIds) {
  return [...recentIds]
    .map((id) => store.byId.get(id))
    .filter(isMissedWin)
    .map((game) => {
      const analysis = store.analysis.get(game.id);
      const position = winningPosition(game, analysis);
      if (!position) {
        return null;
      }
      const drops = analysis.mistakes.filter((item) => item.ply >= position.ply).map((item) => item.drop);

      // Ohne Fehler ging der Sieg anders verloren, meist durch die Uhr. Dann zählt, was das Ergebnis gekostet hat
      const drop = drops.length
        ? Math.max(...drops)
        : Math.round(winPercent(position.ev, game.color) - (game.result === "draw" ? 50 : 0));

      return { id: game.id, end: game.end, drop };
    })
    .filter(Boolean);
}

/** Die Fehler dieser Partien je Unterpunkt, als { id: Liste }. */
function mistakesByArea(gameIds) {
  const ids = new Set(gameIds);
  const openingItems = openingGroups(ids).flatMap((group) => group.items);
  const inOpening = new Set(openingItems.map((item) => item.id));
  const others = gameIds
    .flatMap((id) =>
      store.analysis.get(id).mistakes.map((mistake) => ({ ...mistake, id: `${id}:${mistake.ply}` })),
    )
    .filter((mistake) => !inOpening.has(mistake.id));

  return Object.fromEntries(
    AREAS.map(({ id, cats }) => [
      id,
      id === "siege"
        ? recentWins(ids)
        : id === "eroeffnung"
          ? openingItems
          : others.filter((mistake) => cats.includes(mistake.cat)),
    ]),
  );
}

/** Unterschied zu den Partien davor. Kleine Schwankungen sind Zufall und zählen als gleich (0). */
const trendOf = (count, before) => {
  const change = count - before;
  return Math.abs(change) >= Math.max(3, 0.2 * Math.max(count, before)) ? change : 0;
};

/**
 * Die sechs Unterpunkte mit Häufigkeit und Schaden, der teuerste zuerst. before und trend vergleichen mit den
 * 100 Partien davor und fehlen, solange die nicht alle analysiert sind.
 */
export function mistakeAreas() {
  const { ids } = recentMistakes(2 * RECENT_GAMES);
  const recentIds = ids.slice(0, RECENT_GAMES);
  const recent = mistakesByArea(recentIds);
  const hasTrend = ids.length === 2 * RECENT_GAMES;
  const earlier = hasTrend ? mistakesByArea(ids.slice(RECENT_GAMES)) : null;

  const areas = AREAS.map((area) => {
    const count = recent[area.id].length;
    const total = sumDrops(recent[area.id]);
    const before = earlier?.[area.id].length;

    return {
      ...area,
      count,
      average: count ? total / count : 0,
      perGame: recentIds.length ? total / recentIds.length : 0,
      before,
      trend: hasTrend ? trendOf(count, before) : null,
    };
  }).sort((a, b) => b.perGame - a.perGame);

  const highest = areas[0].perGame;

  return {
    games: recentIds.length,
    hasTrend,
    list: areas.map((area) => ({
      ...area,
      level: area.perGame < OK_BELOW ? "ok" : area.perGame >= FIRST_FROM * highest ? "first" : "next",
    })),
  };
}

/**
 * Der Übungsstapel eines Unterpunkts, größter Fehler zuerst. Jeder Eintrag hat eine id: Puzzle, Partie
 * (Verpasste Siege) oder Eröffnungsstellung. unchecked = Stellungen, die Stockfish noch prüft,
 * solved = wie viele gelöst sind, repeats = fällige Wiederholungen im Stapel.
 */
export function pile(id) {
  const { ids } = recentMistakes(PILE_GAMES);
  let games = RECENT_GAMES;
  let found = openEntries(id, new Set(ids.slice(0, games)));

  // Reicht das nicht, je 100 ältere Partien dazunehmen
  while (found.entries.length < PILE_SIZE && games < ids.length) {
    games += RECENT_GAMES;
    found = openEntries(id, new Set(ids.slice(0, games)));
  }

  const { entries, unchecked, solved } = found;
  const list = entries.sort(byDrop).slice(0, PILE_SIZE);

  return { list, unchecked, solved, repeats: list.filter((entry) => entry.repeat).length };
}

/** Alles, was in diesen Partien und an fälligen Wiederholungen offen ist, unsortiert und ohne Obergrenze. */
function openEntries(id, recentIds) {
  let entries;
  let unchecked = 0;
  let solved = 0;

  if (id === "siege") {
    entries = openWins(recentIds);
    solved = recentWins(recentIds).filter(
      (win) => !isOpen(winProgress(win.id), winProgress(win.id).won > 0),
    ).length;
  } else if (id === "eroeffnung") {
    entries = openOpenings(recentIds);
    solved = openingGroups(recentIds).filter(
      ({ id, entry }) => !isOpen(fixProgress(id), isFixed(entry)),
    ).length;
  } else {
    const area = AREAS.find((area) => area.id === id);
    const inOpening = new Set(
      area ? openingGroups(recentIds).flatMap((group) => group.items.map((item) => item.id)) : [],
    );

    const matches = (puzzle) =>
      area
        ? area.cats.includes(puzzle.cat) && !inOpening.has(puzzle.id)
        : id === MIXED_PILE
          ? !NON_TACTICAL.has(puzzle.cat)
          : puzzle.cat === id;

    const all = [...store.puzzles.values()].filter(
      (puzzle) => (recentIds.has(puzzle.gameId) || puzzle.repeatAt != null) && matches(puzzle),
    );
    const open = all.filter((puzzle) => isOpen(puzzle, isSolved(puzzle)));

    entries = open
      .filter(isClearPuzzle)
      .map((puzzle) => ({ ...puzzle, repeat: isRepeat(puzzle, isSolved(puzzle)) }));
    unchecked = open.filter((puzzle) => puzzle.gap == null).length;
    solved = all.length - open.length;
  }

  return { entries, unchecked, solved };
}

// Was in dieser Sitzung schon dran war, kommt erst wieder, wenn der Rest des Stapels durch ist
const seen = new Set();

/** Der nächste Eintrag im Stapel. currentId = gerade gespielt, kommt nur wieder, wenn sonst nichts übrig ist. */
export function nextInPile(id, currentId = null) {
  const { list } = pile(id);
  if (currentId) {
    seen.add(currentId);
  }
  const fresh = list.find((entry) => !seen.has(entry.id));
  if (fresh) {
    return fresh;
  }

  // Alle waren dran: von vorn, aber nicht gleich dieselbe Stellung
  for (const entry of list) {
    seen.delete(entry.id);
  }

  return list.find((entry) => entry.id !== currentId) || list[0] || null;
}
