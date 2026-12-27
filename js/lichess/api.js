// api.js
//
// Zugriff auf die öffentliche Schnittstelle von Lichess und Umwandlung in das Partieformat der App,
// siehe js/chesscom/api.js. Partien von Lichess haben zusätzlich site: "lichess".
//
// Regeln von Lichess: immer nur eine Abfrage gleichzeitig, nach der Antwort 429 mindestens eine Minute warten.
// Die Partien kommen als Datenstrom, eine je Zeile, höchstens 25 pro Sekunde und die neueste zuerst.

import { t } from "../core/i18n.js";
import { gameFromPgn, openingFamily } from "../chesscom/api.js";
import { quickMoves } from "../analysis/quick-moves.js";

const SITE_URL = "https://lichess.org/";

/** Kommt so lange nichts mehr an, gilt die Verbindung als abgebrochen. */
const SILENCE_MS = 30000;

/** Bedenkzeiten von Lichess, eingeordnet in die vier Zeitklassen der App. */
const TIME_CLASS_OF = {
  ultraBullet: "bullet",
  bullet: "bullet",
  blitz: "blitz",
  rapid: "rapid",
  classical: "rapid",
  correspondence: "daily",
};

/** Diese Bedenkzeiten haben bei Lichess eine eigene Wertung, die App muss sie also auseinanderhalten. */
const OWN_RATING = ["ultraBullet", "classical"];

const LOSS_REASONS = {
  mate: "checkmated",
  resign: "resigned",
  outoftime: "timeout",
  timeout: "abandoned",
  noStart: "abandoned",
};

/** Eröffnungen, die chess.com anders nennt. So landen Partien beider Seiten in derselben Zeile. */
const CHESSCOM_NAMES = {
  "Queens Pawn Game": "Queens Pawn Opening",
  "Kings Pawn Game": "Kings Pawn Opening",
  "Kings Knight Opening": "Kings Pawn Opening",
  "Ruy Lopez": "Ruy Lopez Opening",
  "Indian Defense": "Indian Game",
  "Russian Game": "Petrovs Defense",
};

/** Ruft eine Adresse ab und reicht die Antwort an read() weiter. touch() meldet, dass noch Daten kommen. */
async function request(path, accept, read) {
  const abortController = new AbortController();
  let timer;
  const touch = () => {
    clearTimeout(timer);
    timer = setTimeout(() => abortController.abort(), SILENCE_MS);
  };
  touch();

  try {
    const response = await fetch(SITE_URL + path, {
      headers: { Accept: accept },
      cache: "no-store",
      signal: abortController.signal,
    });

    if (response.status === 404) {
      throw Object.assign(new Error("notfound"), { notFound: true });
    }
    if (response.status === 429) {
      throw new Error(t("Lichess bittet um eine kurze Pause."));
    }
    if (!response.ok) {
      throw new Error(t`Lichess antwortet mit Fehler ${response.status}.`);
    }
    return await read(response, touch);
  } catch (error) {
    throw error.name === "AbortError"
      ? new Error(t("Lichess hat nicht geantwortet."))
      : error.name === "TypeError"
        ? new Error(t("Lichess ist nicht erreichbar."))
        : error;
  } finally {
    clearTimeout(timer);
    abortController.abort();
  }
}

/** Prüft, ob es den Spieler gibt, und liefert den Namen in seiner Schreibweise. */
export const loadPlayerName = (username) =>
  request(`api/user/${encodeURIComponent(username.trim())}`, "application/json", async (response) => {
    const player = await response.json();
    return player.username || username.trim();
  });

/**
 * Lädt beendete Partien, die neueste zuerst. onBatch(games, oldest) bekommt sie in kleinen Mengen, damit bei
 * vielen Partien nicht alles am Ende kommt. oldest = Beginn (ms) der ältesten Partie, die bisher ankam.
 * Gibt onBatch false zurück, bricht das Laden ab.
 */
export function streamGames(username, { since, until, perfType, batchSize = 50 }, onBatch) {
  const query = new URLSearchParams({ pgnInJson: "true", opening: "true", clocks: "true" });
  for (const [key, value] of Object.entries({ since, until, perfType })) {
    if (value) {
      query.set(key, value);
    }
  }

  return request(
    `api/games/user/${encodeURIComponent(username.trim())}?${query}`,
    "application/x-ndjson",
    async (response, touch) => {
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let rest = "";
      let games = [];
      let received = 0;
      let oldest = 0;

      const readLine = (line) => {
        if (!line.trim()) {
          return;
        }
        const data = JSON.parse(line);
        received++;
        oldest = data.createdAt;
        const game = gameFromApi(data, username);
        if (game) {
          games.push(game);
        }
      };

      for (;;) {
        const { done, value } = await reader.read();
        touch();
        rest += done ? decoder.decode() : decoder.decode(value, { stream: true });
        const lines = rest.split("\n");
        rest = done ? "" : lines.pop();
        lines.forEach(readLine);

        if (received >= batchSize || (done && received)) {
          const batch = games;
          games = [];
          received = 0;
          if ((await onBatch(batch, oldest)) === false) {
            return;
          }
          touch();
        }
        if (done) {
          return;
        }
      }
    },
  );
}

/** Eröffnungsname in der Schreibweise von chess.com und die Familie dazu. */
function openingOf(name) {
  if (!name || name === "?") {
    return { opening: "Unbekannt", family: "Unbekannt" };
  }
  const [head, ...details] = name.replace(/['’]/g, "").replace(/-/g, " ").split(/[:,] */);
  const start = CHESSCOM_NAMES[head] || head;

  return { opening: [start, ...details].join(" "), family: openingFamily(start) };
}

/** Lichess meldet jedes Remis gleich. Den Grund verrät erst die Schlussstellung. */
function drawReason(pgn) {
  const moves = quickMoves(pgn);
  if (!moves?.length) {
    return "agreed";
  }
  // Ohne die beiden Zähler am Ende ist es dieselbe Stellung
  const positions = moves.map((move) => move.after.split(" ").slice(0, 4).join(" "));
  const last = positions.at(-1);

  if (positions.filter((position) => position === last).length >= 3) {
    return "repetition";
  }
  if (+moves.at(-1).after.split(" ")[4] >= 100) {
    return "50move";
  }
  const pieces = last.split(" ")[0].replace(/[^a-z]/gi, "").replace(/k/gi, "");
  return /^[bn]?$/i.test(pieces) ? "insufficient" : "agreed";
}

/** Partie aus der JSON-Antwort. null bei Partien, die nicht zählen: abgebrochen, ohne Züge, gegen den Computer. */
export function gameFromApi(data, username) {
  const name = username.trim().toLowerCase();
  const { white, black } = data.players;
  const color = white.user?.name.toLowerCase() === name ? "w" : "b";
  const [own, opponent] = color === "w" ? [white, black] : [black, white];

  if (
    own.user?.name.toLowerCase() !== name ||
    opponent.aiLevel ||
    !data.moves ||
    ["created", "started", "aborted"].includes(data.status)
  ) {
    return null;
  }

  const pgn = (data.pgn || "").trim();
  const result = !data.winner ? "draw" : (data.winner === "white") === (color === "w") ? "win" : "loss";
  const reason =
    result !== "draw"
      ? LOSS_REASONS[data.status] || "resigned"
      : data.status === "stalemate"
        ? "stalemate"
        : data.status === "outoftime" || data.status === "insufficientMaterialClaim"
          ? "timevsinsufficient"
          : drawReason(pgn);

  // Lichess nennt die Wertung vor der Partie, chess.com die danach
  const ratingAfter = (player) => (player.rating ? player.rating + (player.ratingDiff || 0) : 0);

  return {
    id: "lichess-" + data.id,
    site: "lichess",
    url: SITE_URL + data.id + (color === "b" ? "/black" : ""),
    end: Math.round(data.lastMoveAt / 1000),
    tc: TIME_CLASS_OF[data.speed] || "rapid",
    ...(OWN_RATING.includes(data.speed) ? { speed: data.speed } : {}),
    timeControl: data.clock
      ? `${data.clock.initial}+${data.clock.increment}`
      : `1/${(data.daysPerTurn || 0) * 86400}`,
    rated: !!data.rated,
    rules: data.variant === "standard" ? "chess" : data.variant,
    color,
    result,
    reason,
    myRating: ratingAfter(own),
    oppRating: ratingAfter(opponent),
    opp: opponent.user?.name || opponent.name || "Anonymous",
    ...openingOf(data.opening?.name),
    pgn,
  };
}

/** Partie aus eingefügtem PGN-Text von Lichess. */
export function gameFromLichessPgn(pgn, username) {
  const game = gameFromPgn(pgn, username);
  const header = (key) => (pgn.match(new RegExp(`\\[${key}\\s+"([^"]*)"\\]`)) || [])[1] || "";
  const id = header("GameId") || header("Site").match(/lichess\.org\/(?:game\/)?(\w{8})/)?.[1];
  const [base, increment] = header("TimeControl").split("+").map(Number);

  // Lichess rechnet mit 40 Zügen: Grundbedenkzeit plus 40-mal der Zuschlag
  const seconds = base + 40 * (increment || 0);
  const speed = !isFinite(seconds)
    ? "correspondence"
    : seconds < 30
      ? "ultraBullet"
      : seconds < 180
        ? "bullet"
        : seconds < 480
          ? "blitz"
          : seconds < 1500
            ? "rapid"
            : "classical";

  const variant = header("Variant");
  const diffOf = (color) => +header(color === "w" ? "WhiteRatingDiff" : "BlackRatingDiff") || 0;
  const isMate = /#\s*(?:\{[^}]*\}\s*)*(?:1-0|0-1)\s*$/.test(pgn);

  return {
    ...game,
    ...(id ? { id: "lichess-" + id, url: SITE_URL + id + (game.color === "b" ? "/black" : "") } : {}),
    site: "lichess",
    tc: TIME_CLASS_OF[speed],
    ...(OWN_RATING.includes(speed) ? { speed } : {}),
    rated: /^rated/i.test(header("Event")),
    rules: !variant || variant === "Standard" ? "chess" : variant,
    reason: isMate ? "checkmated" : game.result === "draw" ? drawReason(pgn) : game.reason,
    myRating: game.myRating && game.myRating + diffOf(game.color),
    oppRating: game.oppRating && game.oppRating + diffOf(game.color === "w" ? "b" : "w"),
    ...openingOf(header("Opening")),
  };
}
