// sync.js
//
// Holt neue Partien von chess.com, ohne unnötig oft anzufragen. Lichess hat eigene Regeln, siehe lichess-sync.js.
// wake, refreshNow und autoRefresh stoßen beide an.
// store.feed.stand = bis zu diesem Zeitpunkt (ms) sind alle Partien geladen.

import { t } from "../core/i18n.js";
import { sleep } from "../core/util.js";
import { dbGet, dbGetAll, dbPut } from "../core/database.js";
import { cachedUntil, monthEnd, monthOf, nextSource } from "../chesscom/feed-timing.js";
import { feedUrls, loadGames, loadMonths, loadStats } from "../chesscom/api.js";
import { emit, store } from "./state.js";
import { addGames } from "./games.js";
import { autoRefreshLichess, syncLichess, wakeLichess } from "./lichess-sync.js";

/** Ändert den Status und meldet ihn an die Anzeige. */
const setSync = (patch) => {
  Object.assign(store.sync, patch);
  emit(store.games.length ? "status" : "sync");
};

const currentUrls = () => feedUrls(store.settings.username, monthOf(store.feed.stand || Date.now()));
export const isWaitingForFeed = () => store.feed.at > 0 && store.sync.state !== "error";

/** Zeitpunkt einer Partie, die es schon gibt, die chess.com aber noch nicht herausgibt. Sonst 0. */
export const pendingGameTime = () =>
  store.feed.last > store.feed.stand &&
  !store.games.some((game) => Math.abs(game.end * 1000 - store.feed.last) < 3000)
    ? store.feed.last
    : 0;

let syncPromise = null;
let retryTimer = 0;
let failures = 0;

/** Startet den Abgleich. Läuft schon einer, wird dieser zurückgegeben. */
export function sync(need = 0) {
  if (!store.settings.username) {
    return Promise.resolve();
  }
  store.feed.need = Math.max(store.feed.need, need);
  return (syncPromise ??= (async () => {
    let feed;

    do {
      feed = store.feed;
      await syncFeed(feed);
    } while (feed !== store.feed && store.settings.username);

    syncPromise = null;
  })());
}

/** Aufruf, wenn jemand zur App zurückkommt. */
export function wake(awayMs) {
  wakeLichess(awayMs);
  if (!store.settings.username) {
    return Promise.resolve();
  }
  const now = Date.now();
  const shouldCheck = awayMs > 75000 || (awayMs > 40000 && now >= cachedUntil(currentUrls().stats));
  if (awayMs > 40000) {
    store.feed.back = now;
  }
  return sync(shouldCheck ? now : 0);
}

/** Knopf „Jetzt prüfen“. */
export async function refreshNow() {
  syncLichess();
  if (!syncPromise && store.settings.username) {
    setSync({ state: "loading", msg: t("Suche neue Partien …") });
    await sleep(400);
    return sync(Date.now() - 3000);
  }
}

/** Regelmäßige Prüfung im Hintergrund. */
export function autoRefresh() {
  autoRefreshLichess();
  if (
    store.settings.username &&
    store.sync.state === "idle" &&
    Date.now() - store.feed.stand > 1860000 &&
    Date.now() >= cachedUntil(currentUrls().stats)
  ) {
    sync(Date.now() - 3000);
  }
}

const saveStand = (username, { stand, last }) => dbPut("meta", { id: "stand", user: username, stand, last });

/** Ein kompletter Abgleich. */
async function syncFeed(feed) {
  const username = store.settings.username;
  const report = (msg) => setSync({ state: "loading", msg });
  const at = feed.at;

  clearTimeout(retryTimer);
  let added = 0;
  let didFetch = false;
  let nextTry = 0;

  try {
    // Vielleicht hat ein anderer Tab schon neuere Partien gespeichert
    const saved = await dbGet("meta", "stand");

    if (saved?.user === username && saved.stand > feed.stand) {
      await addGames(await dbGetAll("games"));
      feed.stand = saved.stand;
    }

    // Erster Start: alles laden
    if (!feed.stand) {
      report(t("Lade Partien …"));
      added = await firstLoad(username, feed, report);
      didFetch = true;
    }

    // Abfragen, bis alles da ist. Ein neuer Benutzername setzt store.feed neu und beendet die Schleife
    while (feed === store.feed) {
      const month = monthOf(feed.stand);
      const urls = feedUrls(username, month);
      const end = monthEnd(month);
      const now = Date.now();

      const source = nextSource(
        { stats: cachedUntil(urls.stats), list: cachedUntil(urls.list), pgn: cachedUntil(urls.pgn) },
        feed,
        now,
        now >= end ? end + 60000 : 0,
      );

      if (!source) {
        break;
      }

      // Erst später wieder fragen
      if (source.at - now > 15000) {
        nextTry = source.at;
        break;
      }

      report(t("Suche neue Partien …"));

      if (source.at) {
        await sleep(source.at - now);
        continue;
      }

      // Die Statistik verrät, ob es neue Partien gibt
      if (source.src === "stats") {
        const { last, stand } = await loadStats(urls.stats);
        feed.last = Math.max(feed.last, last);
        if (feed.last <= feed.stand) {
          feed.stand = Math.max(feed.stand, stand);
        }
      } else {
        const { games, stand } = await loadGames(urls[source.src], username, feed.stand);
        if (feed !== store.feed) {
          return;
        }
        added += await addGames(games);
        const newest = games.reduce((sum, game) => Math.max(sum, game.end * 1000), stand);
        feed.stand = Math.max(feed.stand, Math.min(newest, end));
      }

      didFetch = true;
      if (feed === store.feed) {
        await saveStand(username, feed);
      }
    }

    if (feed !== store.feed) {
      return;
    }
    failures = 0;
    if (didFetch) {
      store.sync.found = added;
    }
    feed.at = nextTry;
    setSync({ state: "idle", msg: "" });
  } catch (error) {
    if (feed !== store.feed) {
      return;
    }

    // Nach jedem Fehler doppelt so lange warten, höchstens 10 Minuten
    feed.at = nextTry = error.notFound ? 0 : Date.now() + Math.min(10, 2 ** failures++) * 60000;

    setSync({
      state: "error",
      msg: error.notFound
        ? t`Den Spieler „${username}“ gibt es auf chess.com nicht.`
        : error instanceof SyntaxError
          ? t("Die Antwort von chess.com war unlesbar.")
          : error.message,
    });
  }

  if (feed.at !== at) {
    emit("feed");
  }

  if (nextTry) {
    retryTimer = setTimeout(() => {
      if (!document.hidden) {
        sync();
      }
    }, nextTry - Date.now());
  }
}

/** Erster Start: alle Monate laden. */
async function firstLoad(username, feed, report) {
  /** Bis zu vier Versuche mit wachsender Pause. */
  const withRetry = async (task) => {
    for (let i = 1; ; i++) {
      try {
        return await task();
      } catch (error) {
        if (error.notFound || i === 4) {
          throw error;
        }
        await sleep(4000 * i);
      }
    }
  };

  const months = await withRetry(() => loadMonths(username));
  let added = 0;
  let stand = Date.now();

  for (const [index, month] of months.entries()) {
    if (months.length > 1) {
      report(t`Lade Partien … Monat ${index + 1} von ${months.length}`);
    }
    const { games, stand: monthStand } = await withRetry(() =>
      loadGames(feedUrls(username, month).list, username),
    );
    if (feed !== store.feed) {
      return 0;
    }
    added += await addGames(games);
    if (monthStand < monthEnd(month)) {
      stand = Math.min(stand, monthStand);
    }
    if (index < months.length - 1) {
      await sleep(500);
    }
  }

  feed.stand = stand;
  await saveStand(username, feed);

  return added;
}
