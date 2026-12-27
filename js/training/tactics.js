// tactics.js
//
// Taktiktraining mit der freien Puzzle-Sammlung von Lichess (data/puzzles.txt).
// Die Themen werden nach den eigenen Fehlern gewichtet: Was oft schiefgeht, kommt öfter dran.

import { siteOf } from "../core/sites.js";
import { t } from "../core/i18n.js";
import { DAY, nowSeconds } from "../core/util.js";
import { MISTAKE_CATEGORIES } from "../analysis/mistakes.js";
import { store } from "../store/state.js";
import { saveTactics } from "../store/progress.js";

/** k ist der Buchstabe, mit dem das Thema in puzzles.txt steht. */
export const THEMES = [
  { k: "f", id: "gabel", name: t("Gabel"), desc: t("Ein Zug greift zwei Figuren gleichzeitig an.") },
  {
    k: "h",
    id: "haengend",
    name: t("Hängende Figur"),
    desc: t("Eine Figur ist nicht oder zu wenig gedeckt."),
  },
  { k: "a", id: "matt1", name: t("Matt in 1"), desc: t("Ein Zug setzt sofort matt.") },
  { k: "b", id: "matt2", name: t("Matt in 2"), desc: t("Zwei Züge bis zum Matt.") },
  { k: "c", id: "matt3", name: t("Matt in 3"), desc: t("Drei Züge bis zum Matt.") },
  {
    k: "g",
    id: "grundreihe",
    name: t("Grundreihenmatt"),
    desc: t("Der König ist hinter seinen Bauern eingesperrt."),
  },
  { k: "w", id: "abwehr", name: t("Verteidigung"), desc: t("Finde den einen Zug, der die Stellung hält.") },
  {
    k: "p",
    id: "fesselung",
    name: t("Fesselung"),
    desc: t("Eine Figur darf nicht weg, weil dahinter eine wichtigere steht."),
  },
  {
    k: "s",
    id: "spiess",
    name: t("Spieß"),
    desc: t("Die wichtige Figur muss weg, die dahinter geht verloren."),
  },
  {
    k: "d",
    id: "abzug",
    name: t("Abzugsangriff"),
    desc: t("Eine Figur zieht weg und macht einer anderen die Linie frei."),
  },
  { k: "t", id: "gefangen", name: t("Gefangene Figur"), desc: t("Eine Figur hat kein sicheres Feld mehr.") },
  {
    k: "l",
    id: "ablenkung",
    name: t("Ablenken und Hinlenken"),
    desc: t("Eine Figur wird auf ein schlechtes Feld gezwungen."),
  },
  {
    k: "v",
    id: "verteidiger",
    name: t("Verteidiger beseitigen"),
    desc: t("Erst fällt die Deckung, dann die Figur."),
  },
  { k: "k", id: "koenig", name: t("Angriff auf den König"), desc: t("Der offene König ist das Ziel.") },
  { k: "u", id: "freibauer", name: t("Freibauer"), desc: t("Ein Bauer läuft durch oder droht damit.") },
  { k: "e", id: "bauernend", name: t("Bauernendspiel"), desc: t("Nur noch Könige und Bauern.") },
  { k: "r", id: "turmend", name: t("Turmendspiel"), desc: t("Türme und Bauern.") },
];

export const themeById = (id) => THEMES.find((theme) => theme.id === id);
export const themeByKey = (key) => THEMES.find((theme) => theme.k === key);

let puzzleList = [];
let puzzlesById = new Map();

/**
 * Lädt die Puzzle-Sammlung. Läuft beim Start einmal (siehe main.js), danach sind alle Puzzles ohne Warten da.
 *
 * Eine Zeile in puzzles.txt: Kennung|Stellung|Züge|Wertung|Themen
 * Zum Beispiel: EV5lK|3r1rk1/p1p2ppp/… w|e1e5 d8d1 e5e1 d1e1|412|gb
 * Der erste Zug gehört dem Gegner, danach ist man selbst dran.
 */
export async function loadPuzzles() {
  let text = "";

  try {
    const response = await fetch(new URL("../../data/puzzles.txt", import.meta.url));
    if (!response.ok) {
      throw new Error("Status " + response.status);
    }
    text = await response.text();
  } catch (error) {
    // Ohne Sammlung läuft der Rest der App normal weiter
    console.error("data/puzzles.txt konnte nicht geladen werden:", error);
  }

  puzzleList = text.trim().split(/\r?\n/).filter(Boolean).map(parsePuzzle);
  puzzlesById = new Map(puzzleList.map((puzzle) => [puzzle.id, puzzle]));
}

/** Eine Zeile aus puzzles.txt: Nummer | Stellung | Züge | Wertung | Themen. */
function parsePuzzle(line) {
  const [id, fenText, moveText, ratingText, themeKeys] = line.split("|");
  const parts = fenText.split(" ");

  return {
    id,
    fen: `${parts[0]} ${parts[1]} ${parts[2] || "-"} ${parts[3] || "-"} 0 1`,
    moves: moveText.split(" "),
    r: +ratingText,
    k: themeKeys,
  };
}

const allPuzzles = () => puzzleList;

export const puzzleById = (id) => puzzlesById.get(id);

const REVIEW_DAYS = [1, 3, 7, 16, 35];

/** Heutiges Datum als Schlüssel, z. B. 2026-1-31. */
export const today = () => {
  const date = new Date();
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
};

/** Startwert der Puzzle-Wertung, abgeleitet aus der letzten Partie. */
const startRating = () => {
  const game =
    [...store.games].sort((a, b) => b.end - a.end).find((game) => game.tc === "rapid") || store.games[0];
  // Die Puzzles haben Wertungen von Lichess, die von chess.com liegen etwa 300 Punkte darunter
  const rating = game && siteOf(game) === "lichess" ? game.myRating || 800 : (game?.myRating || 500) + 300;
  return Math.max(600, Math.min(1500, Math.round(rating)));
};

/** Lernstand mit Standardwerten: r = Wertung, n = gespielt, ok = gelöst, th = je Thema, done = je Puzzle. */
export function tacticsState() {
  const tactics = store.tactics;
  return {
    r: tactics.r ?? startRating(),
    n: tactics.n || 0,
    ok: tactics.ok || 0,
    th: tactics.th || {},
    done: tactics.done || {},
    hist: tactics.hist || [],
    day: tactics.day?.d === today() ? tactics.day : { d: today(), n: 0, ok: 0, th: {} },
  };
}

/** Nummern der Puzzles, deren Wiederholung fällig ist. */
export const duePuzzles = (themeKey = null) => {
  const now = nowSeconds();
  return Object.entries(tacticsState().done)
    .filter(
      ([key, value]) =>
        value[1] < REVIEW_DAYS.length &&
        value[2] &&
        value[2] <= now &&
        (!themeKey || puzzleById(key)?.k.includes(themeKey)),
    )
    .map(([key]) => key);
};

/** Welche Themen helfen gegen welche Fehler? Die Zahlen sind Gewichte. */
export const THEMES_FOR_MISTAKE = {
  forkMissed: { f: 1 },
  forkAllowed: { f: 0.7, w: 0.3 },
  captureMissed: { h: 1 },
  hungMoved: { h: 0.6, w: 0.4 },
  threatIgnored: { h: 0.5, w: 0.5 },
  hungOther: { h: 0.4, w: 0.3, v: 0.3 },
  mateMissed: { a: 0.4, b: 0.3, g: 0.15, k: 0.15 },
  mateAllowed: { w: 0.4, g: 0.25, a: 0.2, k: 0.15 },
  tacticMissed: { p: 0.2, d: 0.2, s: 0.15, l: 0.15, v: 0.15, t: 0.15 },
  tacticAllowed: { w: 0.4, p: 0.15, d: 0.15, s: 0.1, t: 0.1, v: 0.1 },
  endgame: { e: 0.4, r: 0.3, u: 0.3 },
};

/** Fehler der letzten Partien, sortiert nach verlorener Gewinnchance. */
export function recentMistakes(count = 60) {
  const games = [...store.games]
    .filter((game) => store.analysis.get(game.id)?.mistakes && !store.analysis.get(game.id).skipped)
    .sort((a, b) => b.end - a.end)
    .slice(0, count);

  const byCategory = {};

  for (const game of games) {
    for (const mistake of store.analysis.get(game.id).mistakes) {
      const entry = (byCategory[mistake.cat] ??= { cat: mistake.cat, n: 0, drop: 0 });
      entry.n++;
      entry.drop += Math.min(mistake.drop || 0, 60);
    }
  }

  return {
    games: games.length,
    ids: games.map((game) => game.id),
    list: Object.values(byCategory).sort((a, b) => b.drop - a.drop),
  };
}

let weightsCache = null;
let weightsCacheKey = "";

/** Alle Themen, das wichtigste zuerst. */
export function weightedThemes() {
  const cacheKey = store.rev + ":" + store.analysis.size;

  if (weightsCache && weightsCacheKey === cacheKey) {
    return weightsCache;
  }
  const { games, list } = recentMistakes();
  const weights = {};
  const reasons = {};
  let total = 0;

  for (const entry of list) {
    for (const [key, value] of Object.entries(THEMES_FOR_MISTAKE[entry.cat] || {})) {
      const weight = entry.drop * value;
      weights[key] = (weights[key] || 0) + weight;
      total += weight;
      if (!reasons[key] || weight > reasons[key].v) {
        reasons[key] = { v: weight, cat: entry.cat, n: entry.n };
      }
    }
  }

  // Kleines Grundgewicht, damit jedes Thema ab und zu vorkommt
  const baseWeight = total ? (0.25 * total) / THEMES.length : 1;

  const result = THEMES.map((theme) => ({
    ...theme,
    w: (weights[theme.k] || 0) + baseWeight,
    share: total ? (weights[theme.k] || 0) / total : 0,
    why: reasons[theme.k] ? { cat: reasons[theme.k].cat, n: reasons[theme.k].n, games } : null,
  })).sort((a, b) => b.w - a.w);

  weightsCache = result;
  weightsCacheKey = cacheKey;

  return result;
}

/** Satz, warum dieses Thema gerade hilft. */
export const themeReason = (theme) =>
  theme.why
    ? t`„${MISTAKE_CATEGORIES[theme.why.cat].label}“ kam in deinen letzten ${theme.why.games} Partien ${theme.why.n}-mal vor.`
    : "";

let lastWasRepeat = false;

/** Wählt das nächste Puzzle: fällige Wiederholungen und neue im Wechsel. */
export function pickPuzzle(theme = null, excludeId = null) {
  const progress = tacticsState();
  const themeKey = theme ? theme.k : null;
  const puzzles = allPuzzles();

  if (!puzzles.length) {
    return null;
  }
  const due = duePuzzles(themeKey).filter((item) => item !== excludeId);

  // Sind Wiederholungen fällig, ist jedes zweite Puzzle eine davon
  if (due.length && !lastWasRepeat) {
    lastWasRepeat = true;
    return { p: puzzleById(due[Math.floor(Math.random() * due.length)]), repeat: true };
  }

  lastWasRepeat = false;
  let chosen = theme;

  if (!chosen) {
    const themes = weightedThemes();
    const totalWeight = themes.reduce((sum, theme) => sum + theme.w, 0);

    // Thema nach Gewicht auslosen
    let pick = Math.random() * totalWeight;
    chosen = themes.find((theme) => (pick -= theme.w) <= 0) || themes[0];
  }

  // Etwas leichter als die eigene Wertung, mit Streuung
  const targetRating = progress.r - 40 + (Math.random() - 0.5) * 160;

  let choices = ((key) =>
    puzzles
      .filter((puzzle) => puzzle.k.includes(key) && !progress.done[puzzle.id] && puzzle.id !== excludeId)
      .sort((a, b) => Math.abs(a.r - targetRating) - Math.abs(b.r - targetRating))
      .slice(0, 10))(chosen.k);

  if (!choices.length) {
    choices = puzzles.filter((puzzle) => puzzle.k.includes(chosen.k) && puzzle.id !== excludeId);
  }

  return choices.length
    ? { p: choices[Math.floor(Math.random() * choices.length)], theme: chosen, repeat: false }
    : null;
}

/** Speichert das Ergebnis und gibt die Änderung der Wertung zurück. */
export async function recordPuzzle(puzzle, solved, isRepeat) {
  const progress = tacticsState();
  const now = nowSeconds();
  const previous = progress.done[puzzle.id];

  // Elo-Formel. Am Anfang ändert sich die Wertung schneller
  const factor = progress.n < 15 ? 48 : progress.n < 40 ? 32 : 20;
  const expected = 1 / (1 + 10 ** ((puzzle.r - progress.r) / 400));
  const change = isRepeat ? 0 : Math.round(factor * ((solved ? 1 : 0) - expected));
  const level = solved ? (previous ? Math.min(previous[1] + 1, REVIEW_DAYS.length) : REVIEW_DAYS.length) : 0;

  // Gespeichert wird [zuletzt gespielt, Stufe, fällig ab]
  progress.done[puzzle.id] = [
    Math.round(now),
    level,
    level < REVIEW_DAYS.length ? Math.round(now + REVIEW_DAYS[level] * DAY) : 0,
  ];

  const day = {
    ...progress.day,
    n: progress.day.n + 1,
    ok: progress.day.ok + (solved ? 1 : 0),
    th: { ...progress.day.th },
  };

  const themes = { ...progress.th };

  for (const item of puzzle.k) {
    const [solvedCount, playedCount] = themes[item] || [0, 0];
    themes[item] = [solvedCount + (solved ? 1 : 0), playedCount + 1];
    day.th[item] = (day.th[item] || 0) + 1;
  }

  const newRating = Math.max(300, Math.min(2600, progress.r + change));

  const hist = progress.hist
    .filter((item) => item[0] !== day.d)
    .concat([[day.d, newRating]])
    .slice(-400);

  await saveTactics({
    r: newRating,
    n: progress.n + 1,
    ok: progress.ok + (solved ? 1 : 0),
    th: themes,
    done: progress.done,
    hist,
    day,
  });

  return change;
}
