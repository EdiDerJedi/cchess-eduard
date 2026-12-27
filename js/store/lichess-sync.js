// lichess-sync.js
//
// Holt neue Partien von Lichess. Anders als chess.com liefert Lichess immer den neuesten Stand,
// deshalb genügt hier eine Abfrage, sobald jemand zur App zurückkommt.
// store.lichess.stand = bis zu diesem Zeitpunkt (ms) sind alle Partien geladen.

import { LOCALE, t } from "../core/i18n.js";
import { dbGet, dbPut } from "../core/database.js";
import { loadPlayerName, streamGames } from "../lichess/api.js";
import { emit, newLichessState, store } from "./state.js";
import { addGames } from "./games.js";

const MINUTE = 60000;

/** Gefiltert wird nach dem Beginn einer Partie. Beim letzten Abruf kann sie noch gelaufen sein. */
const LONGEST_GAME = 6 * 60 * MINUTE;

/** Fernpartien dauern Wochen. Danach fragt die App getrennt und seltener. */
const LONGEST_DAILY_GAME = 90 * 24 * 60 * MINUTE;
const CHECK_DAILY_EVERY = 30 * MINUTE;

let running = null;
let retryTimer = 0;
let failures = 0;

/** Ändert den Status und meldet ihn an die Anzeige. */
function setStatus(state, patch) {
  if (state === store.lichess) {
    Object.assign(state, patch);
    emit(store.games.length ? "status" : "sync");
  }
}

const save = (user, { stand, start, until }) => dbPut("meta", { id: "lichess", user, stand, start, until });

/** Startet den Abgleich. Läuft schon einer, wird dieser zurückgegeben. */
export function syncLichess() {
  if (!store.settings.lichess) {
    return Promise.resolve();
  }
  return (running ??= (async () => {
    let state;

    // Ein neuer Name setzt store.lichess neu, dann geht es damit von vorn los
    do {
      state = store.lichess;
      await run(state);
    } while (state !== store.lichess && store.settings.lichess);

    running = null;
  })());
}

/** Aufruf, wenn jemand zur App zurückkommt. */
export const wakeLichess = (awayMs) =>
  !store.lichess.stand || awayMs > 40000 ? syncLichess() : Promise.resolve();

/** Regelmäßige Prüfung im Hintergrund. */
export function autoRefreshLichess() {
  if (store.lichess.state === "idle" && Date.now() - store.lichess.stand > 5 * MINUTE) {
    syncLichess();
  }
}

/** Ein kompletter Abgleich. */
async function run(state) {
  const username = store.settings.lichess;
  const isCurrent = () => state === store.lichess;
  const isFirstLoad = !state.stand;
  let added = 0;

  clearTimeout(retryTimer);
  setStatus(state, { state: "loading", msg: isFirstLoad ? t("Lade Partien …") : t("Suche neue Partien …") });

  try {
    // Vielleicht hat ein anderer Tab schon neuere Partien gespeichert
    const saved = await dbGet("meta", "lichess");
    if (saved?.user === username && saved.stand > state.stand) {
      state.stand = saved.stand;
    }

    // Lichess antwortet bei unbekannten Namen nicht immer mit einem Fehler, deshalb vorher nachsehen
    if (!state.stand && !state.start) {
      await loadPlayerName(username);
    }

    const now = Date.now();

    if (!state.stand) {
      // Erster Start. Bricht er ab, geht es beim nächsten Mal bei der ältesten geladenen Partie weiter
      state.start ||= now;
      await streamGames(username, { until: state.until }, async (games, oldest) => {
        if (!isCurrent()) {
          return false;
        }
        added += await addGames(games);
        if (!isCurrent()) {
          return false;
        }
        state.until = oldest;
        await save(username, state);
        setStatus(state, { msg: t`Lade Partien … ${added.toLocaleString(LOCALE)} von Lichess` });
      });
      if (!isCurrent()) {
        return;
      }
      state.stand = state.start;
    }

    const collect = async (games) => {
      if (!isCurrent()) {
        return false;
      }
      added += await addGames(games);
    };

    // Auch nach dem ersten Laden, denn das kann Minuten dauern
    await streamGames(username, { since: state.stand - LONGEST_GAME }, collect);

    if (!isFirstLoad && isCurrent() && now - state.dailyAt > CHECK_DAILY_EVERY) {
      await streamGames(username, { since: now - LONGEST_DAILY_GAME, perfType: "correspondence" }, collect);
      state.dailyAt = now;
    }

    if (!isCurrent()) {
      return;
    }
    failures = 0;
    Object.assign(state, { stand: now, start: 0, until: 0 });
    await save(username, state);
    setStatus(state, { state: "idle", msg: "", found: added, at: 0 });
  } catch (error) {
    if (!isCurrent()) {
      return;
    }

    // Lichess verlangt nach einer Ablehnung mindestens eine Minute Pause. Danach jedes Mal doppelt so lange
    const wait = Math.min(10, 2 ** failures++) * MINUTE + 5000;

    setStatus(state, {
      state: "error",
      at: error.notFound ? 0 : Date.now() + wait,
      msg: error.notFound
        ? t`Den Spieler „${username}“ gibt es auf Lichess nicht.`
        : error instanceof SyntaxError
          ? t("Die Antwort von Lichess war unlesbar.")
          : error.message,
    });

    if (!error.notFound) {
      retryTimer = setTimeout(() => {
        if (!document.hidden) {
          syncLichess();
        }
      }, wait);
    }
  }
}

/** Übernimmt den gespeicherten Stand beim Start der App. */
export function restoreLichess(saved) {
  store.lichess = {
    ...newLichessState(),
    ...(saved && saved.user === store.settings.lichess
      ? { stand: saved.stand || 0, start: saved.start || 0, until: saved.until || 0 }
      : {}),
  };
}
