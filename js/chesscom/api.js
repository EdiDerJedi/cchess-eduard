// api.js
//
// Zugriff auf die öffentliche Schnittstelle von chess.com und Umwandlung in das eigene Partieformat.
// Ein Partie-Objekt hat u. a.: id, url, pgn, color ("w"/"b" = eigene Farbe), result ("win"/"draw"/"loss"),
// opp (Gegner), myRating, oppRating, tc (Zeitklasse), opening, family (Eröffnungsfamilie), end (Sekunden).

import { t } from "../core/i18n.js";
import { monthOf, rememberCopy } from "./feed-timing.js";

const API_URL = "https://api.chess.com/pub/player/";
const DRAW_REASONS = new Set([
  "agreed",
  "repetition",
  "stalemate",
  "insufficient",
  "50move",
  "timevsinsufficient",
]);

const notFoundError = () => Object.assign(new Error("notfound"), { notFound: true });

/** Datum aus einem HTTP-Kopf in Millisekunden, 0 wenn es fehlt. */
const parseHeaderDate = (text) => {
  const match = (text || "").match(/(\d+)[- ](\w+)[- ](\d+) (\d+:\d+:\d+)/);
  return match ? Date.parse(`${match[1]} ${match[2]} ${match[3]} ${match[4]} UTC`) : 0;
};

/** Lädt eine Adresse als Text und merkt sich, wie alt die Antwort ist. */
async function fetchText(url) {
  const abortController = new AbortController();
  const timer = setTimeout(() => abortController.abort(), 25000);
  const now = Date.now();

  try {
    const response = await fetch(url, { cache: "no-store", signal: abortController.signal });

    if (response.status === 404) {
      throw notFoundError();
    }
    if (!response.ok) {
      throw new Error(t`chess.com antwortet mit Fehler ${response.status}.`);
    }
    const body = await response.text();

    if (body.startsWith("Blocked")) {
      throw new Error(t("chess.com lässt gerade keine weiteren Abrufe zu."));
    }
    const expires = parseHeaderDate(response.headers.get("expires"));

    return {
      text: body,
      stand: rememberCopy(
        url,
        now,
        expires && expires - 5000,
        parseHeaderDate(response.headers.get("last-modified")),
      ),
    };
  } catch (error) {
    throw error.name === "AbortError"
      ? new Error(t("chess.com hat nicht geantwortet."))
      : error.name === "TypeError"
        ? new Error(t("chess.com ist nicht erreichbar."))
        : error;
  } finally {
    clearTimeout(timer);
  }
}

/** Eröffnungsname aus der chess.com-Adresse. */
function openingFromUrl(url) {
  if (!url) {
    return "Unbekannt";
  }
  let name = (url.split("/openings/")[1] || "").replace(/-/g, " ");
  try {
    name = decodeURIComponent(name);
  } catch {}
  return name && name !== "Undefined" ? name : "Unbekannt";
}

/** Kürzt auf die Familie, z. B. „Sicilian Defense“. */
export function openingFamily(name) {
  const match = name.match(/^(.*?\b(?:Defense|Game|Opening|Gambit|Attack|System|Countergambit))\b/);
  let family = match ? match[1] : name.split(/ \d/)[0];
  family = family.replace(/ \d+\..*$/, "");
  return family.trim() || name;
}

/** Partie aus der JSON-Antwort. */
function gameFromApi(data, username) {
  const name = username.toLowerCase();
  const color = (data.white?.username || "").toLowerCase() === name ? "w" : "b";
  const own = color === "w" ? data.white : data.black;
  const opponent = color === "w" ? data.black : data.white;
  const result = own.result === "win" ? "win" : DRAW_REASONS.has(own.result) ? "draw" : "loss";
  const opening = openingFromUrl(data.eco);

  return {
    id: data.uuid || data.url,
    url: data.url,
    end: data.end_time,
    tc: data.time_class,
    timeControl: data.time_control,
    rated: !!data.rated,
    rules: data.rules,
    color,
    result,
    reason: result === "win" ? opponent.result : own.result,
    myRating: own.rating,
    oppRating: opponent.rating,
    opp: opponent.username,
    opening,
    family: openingFamily(opening),
    pgn: data.pgn || "",
  };
}

const playerUrl = (username) => API_URL + encodeURIComponent(username.trim().toLowerCase());

/** Die drei Adressen, unter denen neue Partien auftauchen können. */
export const feedUrls = (username, month) => ({
  stats: playerUrl(username) + "/stats",
  list: `${playerUrl(username)}/games/${month}`,
  pgn: `${playerUrl(username)}/games/${month}/pgn`,
});

/** Wann hat der Spieler zuletzt gespielt? */
export async function loadStats(url) {
  const { text, stand } = await fetchText(url);
  const stats = JSON.parse(text);

  return {
    stand,
    last:
      1000 *
      Math.max(
        0,
        ...["rapid", "blitz", "bullet", "daily"].map((item) => stats["chess_" + item]?.last?.date || 0),
      ),
  };
}

/** Alle Monate mit Partien, neuester zuerst. */
export async function loadMonths(username) {
  const { text } = await fetchText(playerUrl(username) + "/games/archives");
  return [...new Set([...JSON.parse(text).archives.map((archive) => archive.slice(-7)), monthOf(Date.now())])]
    .sort()
    .reverse();
}

/** Partien eines Monats, als JSON oder PGN. */
export async function loadGames(url, username, since = 0) {
  const { text, stand } = await fetchText(url);
  const name = username.trim().toLowerCase();

  if (!url.endsWith("/pgn")) {
    return {
      stand,
      games: JSON.parse(text)
        .games.filter(
          (game) =>
            game.pgn && [game.white, game.black].some((game) => game?.username?.toLowerCase() === name),
        )
        .map((game) => gameFromApi(game, name)),
    };
  }

  const games = [];

  for (const part of text.split(/\r?\n\r?\n(?=\[Event )/)) {
    let parsed;

    try {
      parsed = gameFromPgn(part, name);
    } catch {
      continue;
    }

    if (parsed.end * 1000 < since - 86400000) {
      break;
    }
    games.push(parsed);
  }

  return { stand, games };
}

/** Partie aus eingefügtem PGN-Text. */
export function gameFromPgn(pgn, username) {
  /** Liest eine Kopfzeile, z. B. [White "Name"]. */
  const header = (key) => (pgn.match(new RegExp("\\[" + key + '\\s+"([^"]*)"\\]')) || [])[1] || "";
  const name = username.trim().toLowerCase();
  const white = header("White");
  const black = header("Black");

  if (!white || !black) {
    throw new Error(
      t("Das ist weder ein Spielername noch ein PGN. Das PGN findest du bei chess.com unter „Teilen“."),
    );
  }

  const color = white.toLowerCase() === name ? "w" : black.toLowerCase() === name ? "b" : null;

  if (!color) {
    throw new Error(t`In dieser Partie spielt „${username}“ nicht mit (${white} gegen ${black}).`);
  }
  const resultTag = header("Result");

  if (!["1-0", "0-1", "1/2-1/2"].includes(resultTag)) {
    throw new Error(t("Die Partie ist noch nicht beendet."));
  }
  const result = resultTag === "1/2-1/2" ? "draw" : (resultTag === "1-0") == (color === "w") ? "win" : "loss";
  const termination = header("Termination").toLowerCase();

  // Grund für das Ende, erkannt am Text der Kopfzeile Termination
  const reason =
    result === "draw"
      ? termination.includes("repetition")
        ? "repetition"
        : termination.includes("stalemate")
          ? "stalemate"
          : termination.includes("insufficient")
            ? "insufficient"
            : "agreed"
      : termination.includes("checkmate")
        ? "checkmated"
        : termination.includes("time")
          ? "timeout"
          : termination.includes("abandon")
            ? "abandoned"
            : "resigned";

  // Ende der Partie. Ohne Uhrzeit gilt 12 Uhr, bei ganz frischen Partien der jetzige Zeitpunkt
  const date = (header("EndDate") || header("UTCDate") || header("Date")).replace(/\./g, "-");
  const time = header("EndTime") || header("UTCTime");
  const safeTime = (/^\d\d:\d\d:\d\d/.test(time) ? time : "12:00:00").slice(0, 8);
  let end = Date.parse(`${date}T${safeTime}Z`) / 1000;
  const nowSeconds = Date.now() / 1000;
  const hasNoTime = !/^\d\d:\d\d:\d\d/.test(time) || !isFinite(end);

  if (!isFinite(end) || end > nowSeconds || (hasNoTime && nowSeconds - end < 36 * 3600)) {
    end = nowSeconds;
  }

  // Zeitklasse nach der Grundbedenkzeit in Sekunden
  const timeControl = header("TimeControl") || "600";
  const baseSeconds = +timeControl.split("+")[0];

  const timeClass = timeControl.includes("/")
    ? "daily"
    : baseSeconds < 180
      ? "bullet"
      : baseSeconds < 600
        ? "blitz"
        : "rapid";

  const opening = openingFromUrl(header("ECOUrl"));
  const link = header("Link");

  // Im PGN steht keine Kennung, deshalb eine eigene aus den Daten der Partie
  let hash = 0;

  for (const item of white + black + date + safeTime + pgn.length) {
    hash = (hash * 31 + item.charCodeAt(0)) | 0;
  }

  return {
    id: "pgn-" + (hash >>> 0).toString(36),
    url: link || "https://www.chess.com/games/archive/" + name,
    end,
    tc: timeClass,
    timeControl,
    rated: true,
    rules: header("Variant").toLowerCase() || "chess",
    color,
    result,
    reason,
    myRating: +header(color === "w" ? "WhiteElo" : "BlackElo") || 0,
    oppRating: +header(color === "w" ? "BlackElo" : "WhiteElo") || 0,
    opp: color === "w" ? black : white,
    opening,
    family: openingFamily(opening),
    pgn: pgn.trim(),
    pasted: true,
    ...(hasNoTime ? { noTime: true } : {}),
  };
}
