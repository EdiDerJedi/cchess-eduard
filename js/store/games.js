// games.js
//
// Partien im Speicher: laden, einfügen, doppelte zusammenführen, Einstellungen speichern.

import { t } from "../core/i18n.js";
import { DAY, fmtDateTime } from "../core/util.js";
import { siteOf, isLichessPgn } from "../core/sites.js";
import { dbClear, dbDelete, dbDeleteMany, dbGetAll, dbPut, dbPutMany } from "../core/database.js";
import { monthOf } from "../chesscom/feed-timing.js";
import { feedUrls, gameFromPgn, loadGames } from "../chesscom/api.js";
import { gameFromLichessPgn } from "../lichess/api.js";
import { movesOf } from "../analysis/game-analysis.js";
import { SAMPLE_ID, sampleAnalysis, sampleGame } from "../data/sample-game.js";
import { emit, hasAccount, newLichessState, store } from "./state.js";
import { sync } from "./sync.js";
import { restoreLichess, syncLichess } from "./lichess-sync.js";
import { analyzeFirst, saveAnalysis, startWorkers, stopAnalysis } from "./analysis-queue.js";

/** Lädt beim Start alles aus der Datenbank in den Speicher. */
export async function loadAll() {
  const [games, analyses, puzzles, metaRecords] = await Promise.all(
    ["games", "analysis", "puzzles", "meta"].map(dbGetAll),
  );

  setGames(games);
  store.analysis = new Map(analyses.map((analysis) => [analysis.id, analysis]));
  store.puzzles = new Map(puzzles.map((puzzle) => [puzzle.id, puzzle]));

  for (const record of metaRecords) {
    if (record.id === "settings") {
      Object.assign(store.settings, record.value);
    }
    if (record.id === "openings") {
      store.openings = record.value;
    }
    if (record.id === "opfix") {
      store.opfix = record.value;
    }
    if (record.id === "wins") {
      store.wins = record.value;
    }
    if (record.id === "trainerErr") {
      store.trainerErr = record.value;
    }
    if (record.id === "endgames") {
      store.endgames = record.value;
    }
    if (record.id === "tactics") {
      store.tactics = record.value;
    }
    if (record.id === "play") {
      store.play = record.value;
    }
  }

  const savedStand = metaRecords.find((record) => record.id === "stand");

  // Früher stand der Name fest im Programm. Wer schon Partien geladen hat, behält ihn
  if (!hasAccount() && games.length) {
    store.settings.username = savedStand?.user || ownName(store.games);
    if (store.settings.username) {
      await dbPut("meta", { id: "settings", value: store.settings });
    }
  }

  if (hasAccount() && store.byId.has(SAMPLE_ID)) {
    await removeSample();
  }

  const stand = savedStand?.user === store.settings.username ? savedStand : null;

  store.feed = { stand: stand?.stand || 0, need: 0, last: stand?.last || 0, at: 0, back: 0 };
  restoreLichess(metaRecords.find((record) => record.id === "lichess"));
  loaded = true;
  store.rev++;
  await persistMerges();
}

/** Liest den eigenen Namen aus den Kopfzeilen einer geladenen Partie. */
function ownName(games) {
  const game = games.find((item) => !item.me && item.pgn);
  return (
    game?.pgn.match(new RegExp(`\\[${game.color === "w" ? "White" : "Black"}\\s+"([^"]+)"\\]`))?.[1] || ""
  );
}

/** Wie heißt man selbst in dieser Partie? In der Beispielpartie ist man Paul Morphy. */
export const myName = (game) =>
  game.me || (siteOf(game) === "lichess" ? store.settings.lichess : store.settings.username) || t("Du");

/** Legt die Beispielpartie mit ihrer fertigen Analyse an. */
export async function addSample() {
  const game = sampleGame();
  const analysis = sampleAnalysis();

  // Vor der Partie eintragen, sonst startet addGames() Stockfish dafür
  store.analysis.set(game.id, analysis);
  await addGames([game]);
  await saveAnalysis(game, analysis);
  emit("analysis");
  // Die Partie ist fertig analysiert, ihre Puzzles muss Stockfish aber noch prüfen
  startWorkers();
  return game;
}

/** Entfernt die Beispielpartie. Neben eigenen Partien würde sie die Zahlen verfälschen. */
async function removeSample() {
  setGames(store.games.filter((game) => game.id !== SAMPLE_ID));
  store.analysis.delete(SAMPLE_ID);
  await dbDelete("games", SAMPLE_ID);
  await dbDelete("analysis", SAMPLE_ID);

  for (const puzzle of [...store.puzzles.values()].filter((item) => item.gameId === SAMPLE_ID)) {
    store.puzzles.delete(puzzle.id);
    await dbDelete("puzzles", puzzle.id);
  }
}

const signatureCache = new WeakMap();

/** Schlüssel aus Farbe, Gegner und Zügen, um dieselbe Partie wiederzuerkennen. */
function gameSignature(game) {
  let signature = signatureCache.get(game);

  if (signature == null) {
    const text = (game.pgn || "")
      .replace(/^\s*\[.*\]\s*$/gm, " ")
      .replace(/\{[^}]*\}/g, " ")
      .replace(/\([^)]*\)/g, " ")
      .replace(/\$\d+/g, " ")
      .replace(/\d+\.+/g, " ")
      .replace(/(1-0|0-1|1\/2-1\/2|\*)\s*$/, " ")
      .replace(/[!?]+/g, "")
      .trim()
      .split(/\s+/)
      .join(" ");

    // Dieselben Züge gegen denselben Namen auf einer anderen Seite sind eine andere Partie
    const site = siteOf(game) === "lichess" ? "lichess " : "";
    signature = `${site}${game.color}|${(game.opp || "").toLowerCase()}|${text}`;
    signatureCache.set(game, signature);
  }

  return signature;
}

const mergeQueue = [];
let loaded = false;

/** Übernimmt die Partieliste, sortiert sie und entfernt doppelte. */
function setGames(games) {
  const byId = new Map();

  /** Geladene Partien gehen vor eingefügten, solche mit Uhrzeit vor denen ohne. */
  const rank = (game) => (game.pasted ? (game.noTime ? 0 : 1) : 2);

  for (const game of games) {
    const known = byId.get(game.id);
    if (!known || rank(game) > rank(known)) {
      byId.set(game.id, game);
    }
  }

  // Dieselbe Partie kann eingefügt und später von chess.com geladen worden sein
  const bySignature = new Map();

  for (const game of byId.values()) {
    const signature = gameSignature(game);
    const twin = bySignature.get(signature);

    if (twin === game) {
      continue;
    }

    // Sehr kurze Partien gleichen sich auch zufällig, deshalb vorsichtiger vergleichen
    const isShort = signature.split("|")[2].split(" ").length < 8;
    const differentTime = twin && !twin.pasted && !game.pasted && Math.abs(twin.end - game.end) > 60;

    if (
      !twin ||
      !game.pgn ||
      differentTime ||
      Math.abs(twin.end - game.end) > 3 * DAY ||
      (isShort && twin.end !== game.end)
    ) {
      if (!twin) {
        bySignature.set(signature, game);
      }
      continue;
    }

    byId.delete(game.id);

    // Doppelt: Die bessere Fassung bleibt
    if (rank(game) <= rank(twin)) {
      mergeQueue.push([game.id, twin.id]);
      continue;
    }

    mergeQueue.push([twin.id, game.id]);
    byId.delete(twin.id);
    delete twin.pasted;
    delete twin.noTime;
    byId.set(game.id, Object.assign(twin, game));
  }

  store.games = [...byId.values()].sort((a, b) => b.end - a.end);
  store.byId = byId;
  store.bySig = bySignature;
  if (loaded && mergeQueue.length) {
    persistMerges();
  }
}

/** Zusammengeführte Partien auch in der Datenbank zusammenführen, samt Analyse und Puzzles. */
async function persistMerges() {
  let changed = false;

  while (mergeQueue.length) {
    const [oldId, keptId] = mergeQueue.shift();
    const game = store.byId.get(keptId);

    if (!game) {
      continue;
    }
    changed = true;
    await dbPut("games", game);
    await dbDelete("games", oldId);
    const analysis = store.analysis.get(oldId);

    if (analysis) {
      store.analysis.delete(oldId);
      await dbDelete("analysis", oldId);

      if (!store.analysis.has(keptId)) {
        analysis.id = keptId;
        store.analysis.set(keptId, analysis);
        await dbPut("analysis", analysis);
      }
    }

    for (const puzzle of [...store.puzzles.values()]) {
      if (puzzle.gameId !== oldId) {
        continue;
      }
      store.puzzles.delete(puzzle.id);
      await dbDelete("puzzles", puzzle.id);
      const newId = keptId + ":" + puzzle.ply;

      if (!store.puzzles.has(newId)) {
        puzzle.id = newId;
        puzzle.gameId = keptId;
        puzzle.end = game.end;
        store.puzzles.set(newId, puzzle);
        await dbPut("puzzles", puzzle);
      }
    }

    if (store.wins?.[oldId]) {
      store.wins[keptId] ??= store.wins[oldId];
      delete store.wins[oldId];
      await dbPut("meta", { id: "wins", value: store.wins });
    }
  }

  if (changed) {
    store.rev++;
    emit("games");
    emit("analysis");
    emit("puzzles");
  }
}

/** Entfernt alle Partien dieser Seiten samt Analysen und Puzzles, auch die Beispielpartie. */
async function removeSites(sites) {
  const isGone = (game) => game.id === SAMPLE_ID || sites.includes(siteOf(game));
  const kept = store.games.filter((game) => !isGone(game));

  if (kept.length) {
    const goneIds = new Set(store.games.filter(isGone).map((game) => game.id));
    const gonePuzzles = [...store.puzzles.values()].filter((puzzle) => goneIds.has(puzzle.gameId));

    await dbDeleteMany("games", goneIds);
    await dbDeleteMany("analysis", goneIds);
    await dbDeleteMany(
      "puzzles",
      gonePuzzles.map((puzzle) => puzzle.id),
    );
    goneIds.forEach((id) => store.analysis.delete(id));
    gonePuzzles.forEach((puzzle) => store.puzzles.delete(puzzle.id));
  } else {
    await Promise.all(["games", "analysis", "puzzles"].map(dbClear));
    store.analysis = new Map();
    store.puzzles = new Map();
  }

  setGames(kept);
}

/**
 * Speichert Einstellungen. Ein neuer Name (username für chess.com, lichess für Lichess) löscht die bisherigen
 * Partien von dieser Seite, die der anderen bleiben.
 */
export async function saveSettings(patch) {
  const isNew = (key) =>
    patch[key] != null && patch[key].trim().toLowerCase() !== store.settings[key].toLowerCase();
  const newSites = [isNew("username") && "chesscom", isNew("lichess") && "lichess"].filter(Boolean);

  Object.assign(store.settings, patch);
  await dbPut("meta", { id: "settings", value: store.settings });

  if (newSites.length) {
    stopAnalysis();
    store.an.paused = false;
    if (newSites.includes("chesscom")) {
      store.feed = { stand: 0, need: 0, last: 0, at: 0, back: 0 };
      Object.assign(store.sync, { state: "idle", msg: "" });
      await dbDelete("meta", "stand");
    }
    if (newSites.includes("lichess")) {
      store.lichess = newLichessState();
      await dbDelete("meta", "lichess");
    }
    await dbDelete("meta", "plan");
    await removeSites(newSites);
    store.rev++;
    emit("games");
    emit("analysis");
    sync(Date.now() - 3000);
    syncLichess();
    startWorkers();
  } else {
    emit("settings");
    startWorkers();
  }
}

/** Errät die Eröffnung aus einer eigenen Partie mit gleichen Anfangszügen. */
function guessOpening(game) {
  const moves = gameSignature(game).split("|")[2].split(" ");
  let bestMatch = null;
  let bestLength = 3;

  for (const other of store.games) {
    if (other.opening === "Unbekannt") {
      continue;
    }
    const otherMoves = gameSignature(other).split("|")[2].split(" ");
    let length = 0;
    while (length < 16 && length < moves.length && moves[length] === otherMoves[length]) {
      length++;
    }

    if (length > bestLength) {
      bestLength = length;
      bestMatch = other;
    }
  }

  if (bestMatch) {
    game.opening = bestMatch.opening;
    game.family = bestMatch.family;
  }
}

/** Fügt eine Partie aus PGN-Text ein. */
async function addPgn(pgn) {
  const { username, lichess } = store.settings;
  const game = isLichessPgn(pgn)
    ? gameFromLichessPgn(pgn, lichess || username)
    : gameFromPgn(pgn, username || lichess);

  try {
    if (!movesOf(game).length) {
      throw new Error("leer");
    }
  } catch {
    throw new Error(t("Die Züge im PGN konnten nicht gelesen werden. Ist der Text vollständig kopiert?"));
  }

  const known = store.bySig.get(gameSignature(game));

  if (store.byId.has(game.id)) {
    return store.byId.get(game.id);
  }
  if (known && Math.abs(known.end - game.end) <= 3 * DAY) {
    return known;
  }
  if (game.opening === "Unbekannt") {
    guessOpening(game);
  }
  await dbPut("games", game);
  setGames([...store.games, game]);
  emit("games");
  analyzeFirst(game.id);

  return game;
}

/** Sucht beim Gegner nach der gemeinsamen Partie. Dort ist sie oft früher sichtbar. */
async function addFromOpponent(opponent) {
  const username = store.settings.username;
  const urls = feedUrls(opponent, monthOf(Date.now()));

  if (opponent.toLowerCase() === username.toLowerCase()) {
    throw new Error(t("Das bist du selbst. Gib den Namen deines Gegners ein."));
  }
  let ownGames = [];
  let theirGames = [];

  try {
    for (const item of ["list", "pgn"]) {
      const found = (await loadGames(urls[item], username)).games;
      if (found.length) {
        ownGames = found;
      }
      theirGames = ownGames.filter(
        (game) => !store.byId.has(game.id) && !store.bySig.has(gameSignature(game)),
      );
      if (theirGames.length) {
        break;
      }
    }
  } catch (error) {
    throw error.notFound
      ? new Error(t`Den Spieler „${opponent}“ gibt es auf chess.com nicht. Stimmt die Schreibweise?`)
      : error;
  }

  const latest = (games) => games.reduce((sum, game) => (game.end > sum.end ? game : sum));

  if (!ownGames.length) {
    throw new Error(
      t`Bei „${opponent}“ steht diesen Monat keine Partie gegen dich. Stimmt der Name? Sonst füge das PGN der Partie ein.`,
    );
  }

  if (!theirGames.length) {
    throw new Error(
      t`Bei „${opponent}“ steht keine neue Partie. Eure letzte vom ${fmtDateTime(latest(ownGames).end)} Uhr ist schon geladen.`,
    );
  }

  await addGames(theirGames);
  const game = latest(theirGames);

  analyzeFirst(game.id);

  return game;
}

/** Verarbeitet die Eingabe „Name des Gegners oder PGN“. */
export function addText(text) {
  if (!hasAccount()) {
    throw new Error(t("Trag zuerst in den Einstellungen (drei Striche im Menü) deinen Namen ein."));
  }
  const opponent = text
    .trim()
    .match(/^(?:https?:\/\/(?:www\.)?chess\.com\/(?:\w+\/)?member\/)?([\w-]{3,25})\/?(?:\s*\(\d+\))?$/)?.[1];

  if (opponent ? !store.settings.username : /^\s*(https?:\/\/)?lichess\.org\/\S*\s*$/.test(text)) {
    throw new Error(
      t("Partien von Lichess lädt die App von selbst. Eine einzelne kannst du hier als PGN einfügen."),
    );
  }
  return opponent ? addFromOpponent(opponent) : addPgn(text);
}

/** Speichert neue Partien und gibt zurück, wie viele es waren. */
export async function addGames(games) {
  const newGames = games.filter((game) => {
    if (store.byId.has(game.id)) {
      return false;
    }
    const known = store.bySig.get(gameSignature(game));
    return !known || !game.pasted || (known.noTime && !game.noTime);
  });

  if (!newGames.length) {
    return 0;
  }
  await dbPutMany("games", newGames);
  const gameCount = store.games.length;

  setGames([...store.games, ...newGames]);
  const addedCount = Math.max(0, store.games.length - gameCount);

  emit("games");
  if (addedCount) {
    startWorkers();
  }

  return addedCount;
}
