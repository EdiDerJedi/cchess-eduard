// summary.js
//
// Auswertung über mehrere Partien: Winrate, Wertung, Eröffnungen, Serien.

import { t } from "../core/i18n.js";
import { siteOf } from "../core/sites.js";
import { DAY } from "../core/util.js";

const PERIODS = [
  { key: "today", label: t("Heute") },
  { key: "7d", label: t("7 Tage"), days: 7 },
  { key: "30d", label: t("30 Tage"), days: 30 },
  { key: "90d", label: t("3 Monate"), days: 90 },
  { key: "365d", label: t("1 Jahr"), days: 365 },
  { key: "all", label: t("Gesamt") },
];

/** Beginn eines Zeitraums in Sekunden. */
function periodStart(period, now = Date.now() / 1000) {
  if (period.key === "today") {
    const date = new Date(now * 1000);
    date.setHours(0, 0, 0, 0);
    return date.getTime() / 1000;
  }
  return period.key === "all" ? 0 : now - period.days * DAY;
}

/** Siege, Remis, Niederlagen und Winrate. */
export function summary(games) {
  const totals = { n: games.length, win: 0, draw: 0, loss: 0 };
  for (const game of games) {
    totals[game.result]++;
  }
  totals.winrate = totals.n ? (100 * totals.win) / totals.n : NaN;
  return totals;
}

/** Auswertung für jeden Zeitraum aus PERIODS. */
export function summaryByPeriod(games, now) {
  return PERIODS.map((period) => {
    const start = periodStart(period, now);
    return { ...period, ...summary(games.filter((game) => game.end >= start)) };
  });
}

const TIME_CLASS_ORDER = ["rapid", "blitz", "bullet", "daily"];

/**
 * Wertungsverlauf je Schachseite und Bedenkzeit, denn beide Seiten rechnen verschieden.
 * Liefert [{ key, site, tc, speed, points }]. speed gibt es nur für Klassisch und UltraBullet von Lichess.
 */
export function ratingSeries(games) {
  const byKey = new Map();

  for (const game of games) {
    const site = siteOf(game);

    // Varianten wie Chess960 haben bei Lichess eine eigene Wertung
    if (!game.rated || !game.myRating || (site === "lichess" && game.rules !== "chess")) {
      continue;
    }
    const key = `${site}-${game.speed || game.tc}`;
    if (!byKey.has(key)) {
      byKey.set(key, { key, site, tc: game.tc, speed: game.speed, points: [] });
    }
    byKey.get(key).points.push({ t: game.end, y: game.myRating });
  }

  const rank = ({ site, tc, speed }) =>
    (site === "lichess" ? 10 : 0) + TIME_CLASS_ORDER.indexOf(tc) + (speed ? 0.5 : 0);
  const list = [...byKey.values()].sort((a, b) => rank(a) - rank(b));

  for (const { points } of list) {
    points.sort((a, b) => a.t - b.t);
  }
  return list;
}

/** Ergebnisse je Eröffnungsfamilie und Farbe. */
export function openingStats(games, mistakeCountOf) {
  const groups = new Map();

  for (const game of games) {
    const key = game.family + "|" + game.color;
    let entry = groups.get(key);

    if (!entry) {
      groups.set(
        key,
        (entry = {
          family: game.family,
          color: game.color,
          n: 0,
          win: 0,
          draw: 0,
          loss: 0,
          an: 0,
          mist: 0,
          vars: new Map(),
        }),
      );
    }

    entry.n++;
    entry[game.result]++;
    const variation = entry.vars.get(game.opening) || { name: game.opening, n: 0, win: 0, draw: 0, loss: 0 };

    variation.n++;
    variation[game.result]++;
    entry.vars.set(game.opening, variation);
    const mistakeCount = mistakeCountOf?.(game);

    if (mistakeCount != null) {
      entry.an++;
      entry.mist += mistakeCount;
    }
  }

  return [...groups.values()]
    .map((group) => ({
      ...group,
      winrate: (100 * group.win) / group.n,
      vars: [...group.vars.values()].sort((a, b) => b.n - a.n),
    }))
    .sort((a, b) => b.n - a.n);
}

/** Aktuelle Serie gleicher Ergebnisse. */
export function currentStreak(games) {
  const sorted = [...games].sort((a, b) => b.end - a.end);
  if (!sorted.length) {
    return null;
  }
  let length = 0;

  for (const item of sorted) {
    if (item.result === sorted[0].result) {
      length++;
    } else {
      break;
    }
  }

  return { result: sorted[0].result, n: length };
}

export const REASON_LABELS = {
  checkmated: t("Matt"),
  resigned: t("Aufgabe"),
  timeout: t("Zeit abgelaufen"),
  abandoned: t("Partie verlassen"),
  agreed: t("Remis vereinbart"),
  repetition: t("Zugwiederholung"),
  stalemate: t("Patt"),
  insufficient: t("Zu wenig Material"),
  "50move": t("50-Züge-Regel"),
  timevsinsufficient: t("Zeit gegen zu wenig Material"),
};

/** Wodurch Partien gewonnen oder verloren wurden. */
export function reasonStats(games, result) {
  const counts = {};
  let total = 0;

  for (const game of games) {
    if (game.result === result) {
      counts[game.reason] = (counts[game.reason] || 0) + 1;
      total++;
    }
  }

  return Object.entries(counts)
    .map(([key, value]) => ({
      key,
      label: REASON_LABELS[key] || key,
      n: value,
      share: (100 * value) / total,
    }))
    .sort((a, b) => b.n - a.n);
}
