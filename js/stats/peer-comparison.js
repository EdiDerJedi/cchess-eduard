// peer-comparison.js
//
// Vergleicht die eigenen Kennzahlen mit denen der Gegner aus denselben Partien.
// Aus den Werten in peer-values.js wird geschätzt, welcher Wertung ein Ergebnis entspricht.

import { t } from "../core/i18n.js";
import { siteOf } from "../core/sites.js";
import { DAY } from "../core/util.js";
import { MISTAKE_CATEGORIES } from "../analysis/mistakes.js";
import { COMPARE_VERSION } from "../analysis/peer-stats.js";
import { store } from "../store/state.js";
import { PEER_VALUES } from "../data/peer-values.js";

const TACTICAL_CATEGORIES = [
  "hungMoved",
  "threatIgnored",
  "hungOther",
  "captureMissed",
  "forkMissed",
  "forkAllowed",
  "mateMissed",
  "mateAllowed",
  "tacticMissed",
  "tacticAllowed",
];

const sumMistakes = (stats, categories) =>
  categories.reduce((sum, category) => sum + (stats.f[category] || 0), 0);
const moveCount = (stats) => stats.z[0] + stats.z[2] + stats.z[4];

/** Je Kennzahl eine Funktion, die [Summe, Anzahl] einer Partie liefert. */
const METRICS = {
  eroeffnung: (stats) => [stats.z[1], stats.z[0]],
  mittelspiel: (stats) => [stats.z[3], stats.z[2]],
  endspiel: (stats) => [stats.z[5], stats.z[4]],
  gesamt: (stats) => [stats.z[1] + stats.z[3] + stats.z[5], moveCount(stats)],
  taktik: (stats) => [100 * sumMistakes(stats, TACTICAL_CATEGORIES), moveCount(stats)],
  verwerten: (stats) => (stats.x ? [stats.r === 1 ? 100 : 0, 1] : [0, 0]),
  bester: (stats) => [100 * stats.b[1], stats.b[0]],
  chancen: (stats) => [100 * stats.o[1], stats.o[0]],
};

const LOWER_IS_BETTER = new Set(["taktik", ...Object.keys(MISTAKE_CATEGORIES)]);

const AREAS = [
  {
    id: "eroeffnung",
    name: t("Eröffnung"),
    what: t("Genauigkeit in den ersten 10 Zügen"),
    href: "#/eroeffnungen",
    min: 60,
  },
  {
    id: "taktik",
    name: t("Taktik"),
    what: t("Taktische Fehler je 100 Züge"),
    href: "#/training/puzzles",
    min: 200,
  },
  {
    id: "mittelspiel",
    name: t("Mittelspiel"),
    what: t("Genauigkeit im Mittelspiel"),
    href: "#/fehler",
    min: 60,
  },
  {
    id: "endspiel",
    name: t("Endspiel"),
    what: t("Genauigkeit im Endspiel"),
    href: "#/training/endspiele",
    min: 60,
  },
  {
    id: "verwerten",
    name: t("Vorteil verwerten"),
    what: t("Klar bessere Stellungen gewonnen"),
    href: "#/fehler/siege",
    min: 15,
  },
];

const DETAIL_STATS = [
  ["eroeffnung", t("Genauigkeit in der Eröffnung")],
  ["mittelspiel", t("Genauigkeit im Mittelspiel")],
  ["endspiel", t("Genauigkeit im Endspiel")],
  ["bester", t("Bester Zug gefunden")],
  ["chancen", t("Fehler des Gegners ausgenutzt")],
  ["verwerten", t("Klar bessere Stellungen gewonnen")],
];

/** Durchschnittswert bei dieser Wertung, zwischen den Stützstellen interpoliert. */
function peerValue(timeClass, key, rating) {
  const values = PEER_VALUES[timeClass]?.[key];
  if (!values) {
    return null;
  }
  const position = Math.max(0, Math.min(values.length - 1, rating / 100 - 1));
  const lower = Math.min(values.length - 2, Math.floor(position));

  return values[lower] + (values[lower + 1] - values[lower]) * (position - lower);
}

const MIN_RATING = 100;
const MAX_RATING = 1600;

/** Summe (a), Anzahl (b) und Durchschnitt (v). who = me oder op (Gegner). */
function average(games, who, metric) {
  let sum = 0;
  let weight = 0;

  for (const game of games) {
    const [value, count] = metric(game[who]);
    sum += value;
    weight += count;
  }

  return { a: sum, b: weight, v: weight ? sum / weight : null };
}

/** Partien mit fertigen Kennzahlen, passend zu Schachseite, Zeitklasse und Zeitraum. */
export function comparableGames(site, timeClass, days = 0) {
  const oldest = days ? Date.now() / 1000 - days * DAY : 0;
  const entries = [];

  for (const game of store.games) {
    // Klassische Partien haben eine eigene Wertung und würden den Schnitt verschieben
    if (siteOf(game) !== site || game.speed) {
      continue;
    }
    if (game.tc !== timeClass || game.end < oldest || !game.oppRating || !game.myRating) {
      continue;
    }
    const cmp = store.analysis.get(game.id)?.cmp;
    if (cmp?.v === COMPARE_VERSION && cmp.me) {
      entries.push({ g: game, me: cmp.me, op: cmp.op, e: cmp.e || [] });
    }
  }

  return entries;
}

/** Bereiche, Einzelwerte, Fehlerarten und Wochenverlauf. */
export function compare(games, timeClass) {
  const gameCount = games.length;

  if (!gameCount) {
    return { n: 0, areas: [], stats: [], mistakes: [], weeks: [] };
  }
  const meanOf = (pick) => games.reduce((sum, game) => sum + pick(game), 0) / gameCount;
  const rating = meanOf((entry) => entry.g.myRating);
  const opponent = meanOf((entry) => entry.g.oppRating);

  /** Eigener Wert, Wert der Gegner und erwarteter Wert bei 200 Punkten mehr (up). */
  const measure = (key, metric) => {
    const mine = average(games, "me", metric);
    const theirs = average(games, "op", metric);
    const lowerIsBetter = LOWER_IS_BETTER.has(key);
    const peerNow = peerValue(timeClass, key, opponent);
    const peerStronger = peerValue(timeClass, key, opponent + 200);

    if (mine.v == null || theirs.v == null) {
      return { key, mine: mine.v, theirs: theirs.v, w: mine.b, ok: false };
    }

    const strongerValue =
      peerNow == null
        ? null
        : lowerIsBetter
          ? peerNow > 0
            ? (theirs.v * peerStronger) / peerNow
            : null
          : Math.min(100, theirs.v + peerStronger - peerNow);

    return {
      key,
      mine: mine.v,
      theirs: theirs.v,
      up: strongerValue,
      w: mine.b,
      wt: theirs.b,
      m: mine,
      t: theirs,
      rate: lowerIsBetter,
    };
  };

  const areas = AREAS.map((area) => {
    const result = { ...area, ...measure(area.id, METRICS[area.id]) };

    if (result.ok === false || result.w < area.min || result.wt < area.min) {
      return { ...result, ok: false };
    }

    // Fehlerraten werden logarithmisch verglichen, Prozentwerte direkt
    const scale = result.rate ? (value) => Math.log(Math.max(value, 0.05)) : (value) => value;
    const slope = result.rate ? (value) => 1 / Math.max(value, 0.05) : () => 1;
    const difference = scale(result.mine) - scale(result.theirs);
    const metric = METRICS[area.id];

    // Wie sicher ist der Unterschied? Streuung über die einzelnen Partien
    let variance = 0;

    for (const game of games) {
      const [mySum, myCount] = metric(game.me);
      const [theirSum, theirCount] = metric(game.op);

      variance +=
        (((mySum - result.mine * myCount) / result.m.b) * slope(result.mine) -
          ((theirSum - result.theirs * theirCount) / result.t.b) * slope(result.theirs)) **
        2;
    }

    const peerScore = (rating) => scale(peerValue(timeClass, area.id, rating));
    const higherIsBetter = !result.rate;
    const targetScore = peerScore(opponent) + difference;

    // Um wie viel ändert sich die Kennzahl je Wertungspunkt?
    const pointsPerRating =
      Math.abs(
        peerScore(Math.min(MAX_RATING, opponent + 100)) - peerScore(Math.max(MIN_RATING, opponent - 100)),
      ) /
      (Math.min(MAX_RATING, opponent + 100) - Math.max(MIN_RATING, opponent - 100));

    // Wertung suchen, deren Durchschnitt zum eigenen Wert passt
    let equivalent = MIN_RATING;

    while (
      equivalent < MAX_RATING &&
      (higherIsBetter ? peerScore(equivalent) < targetScore : peerScore(equivalent) > targetScore)
    ) {
      equivalent += 5;
    }

    const edge = equivalent <= MIN_RATING ? t("unter") : equivalent >= MAX_RATING ? t("über") : "";

    // Ungenauigkeit in Wertungspunkten. Ab 170 wäre die Aussage zu vage
    const err = Math.sqrt(variance) / Math.max(pointsPerRating, 0.000001);

    return { ...result, eq: equivalent, edge, diff: equivalent - opponent, err, ok: err < 170 };
  });

  const stats = DETAIL_STATS.map(([value, name]) => ({ name, ...measure(value, METRICS[value]) })).filter(
    (item) => item.mine != null && item.theirs != null,
  );

  const mistakes = Object.keys(MISTAKE_CATEGORIES)
    .filter((category) => category !== "stalemate")
    .map((category) => ({
      cat: category,
      name: MISTAKE_CATEGORIES[category].label,
      ...measure(category, (stats) => [10 * (stats.f[category] || 0), 1]),
    }))
    .filter((item) => item.mine + item.theirs > 0)
    .sort((a, b) => b.mine - b.theirs - (a.mine - a.theirs));

  // Verlauf je Woche, sie beginnt am Montag
  const byWeek = new Map();

  for (const game of games) {
    const date = new Date(game.g.end * 1000);
    date.setHours(12, 0, 0, 0);
    date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
    const week = date.getTime() / 1000;
    (byWeek.get(week) || byWeek.set(week, []).get(week)).push(game);
  }

  const weeks = [...byWeek]
    .map(([time, games]) => ({
      t: time,
      n: games.length,
      mine: average(games, "me", METRICS.gesamt).v,
      theirs: average(games, "op", METRICS.gesamt).v,
    }))
    .filter((item) => item.n >= 5 && item.mine != null && item.theirs != null)
    .sort((a, b) => a.t - b.t);

  return { n: gameCount, rating, opp: opponent, areas, stats, mistakes, weeks };
}

/** Rapid oder Blitz, je nachdem, was öfter gespielt wurde. */
export const mainTimeClass = (site) => {
  const counts = {
    rapid: comparableGames(site, "rapid").length,
    blitz: comparableGames(site, "blitz").length,
  };
  return counts.blitz > counts.rapid ? "blitz" : "rapid";
};
