// analysis-queue.js
//
// Warteschlange für Stockfish: welche Partie wird als Nächstes analysiert und von wie vielen Instanzen.

import { t } from "../core/i18n.js";
import { DAY } from "../core/util.js";
import { dbClear, dbDelete, dbPut, dbPutMany } from "../core/database.js";
import { ANALYSIS_VERSION, analyzeGame, movesOf, puzzlesFromMistakes } from "../analysis/game-analysis.js";
import { gapBetweenTopTwo } from "../analysis/uci.js";
import { findBrilliants, gameAccuracy } from "../analysis/grades.js";
import { compareGame } from "../analysis/peer-stats.js";
import { engineInfo } from "../engine/stockfish-loader.js";
import { Engine } from "../engine/engine.js";
import { emit, store } from "./state.js";
import { saveSettings } from "./games.js";
import { clearPositions, evaluateOnce, learnPositions } from "./position-cache.js";

export const isAnalyzed = (game) => store.analysis.get(game.id)?.v === ANALYSIS_VERSION;
export const canAnalyze = (game) => game.rules === "chess" && game.pgn;

/** Passt die Partie zu den Einstellungen (Zeitraum, Zeitklasse)? */
function inScope(game) {
  const oldest = store.settings.months ? Date.now() / 1000 - store.settings.months * 30.5 * DAY : 0;
  return canAnalyze(game) && store.settings.classes.includes(game.tc) && game.end >= oldest;
}

const urgentQueue = [];
const recheckRequests = new Set();
const activeGames = new Set();

/** Wie viele Partien sind fertig? */
export function progress() {
  let total = 0;
  let done = 0;

  for (const game of store.games) {
    if (inScope(game)) {
      total++;
      if (isAnalyzed(game)) {
        done++;
      }
    }
  }

  return { total, done };
}

/** So viele der neuesten Partien reichen, um loszulegen. Die älteren laufen danach nebenher. */
const FIRST_BATCH = 100;

/** Fortschritt bei den neuesten Partien. null, wenn es ohnehin nicht mehr Partien gibt. */
export function firstBatchProgress() {
  const newest = [];

  // store.games ist nach Datum sortiert, die neueste Partie steht vorn
  for (const game of store.games) {
    if (inScope(game) && newest.push(game) > FIRST_BATCH) {
      newest.pop();
      return { total: FIRST_BATCH, done: newest.filter(isAnalyzed).length };
    }
  }

  return null;
}

const recheckFailed = new Set();

/** Nur mit der Lite-Version geprüft? */
const needsRecheck = (game) => {
  const analysis = store.analysis.get(game.id);
  return (
    analysis?.v === ANALYSIS_VERSION &&
    !analysis.skipped &&
    analysis.sf !== "voll" &&
    !recheckFailed.has(game.id)
  );
};

/** Wie viele Partien sind schon mit der vollen Version geprüft? */
export function recheckProgress() {
  let total = 0;
  let done = 0;

  for (const game of store.games) {
    if (inScope(game) && isAnalyzed(game) && !store.analysis.get(game.id).skipped) {
      total++;
      if (!needsRecheck(game)) {
        done++;
      }
    }
  }

  return { total, done };
}

export const isRechecking = () => !!store.settings.recheck && engineInfo.kind === "voll";

/** Schaltet die Nachprüfung aller Partien ein oder aus. */
export async function setRechecking(enabled) {
  if (enabled) {
    store.an.paused = false;
  }
  await saveSettings({ recheck: enabled });
  emit("progress");
}

/** Lässt eine einzelne Partie neu prüfen. */
export function requestReanalysis(id) {
  recheckRequests.add(id);
  analyzeFirst(id);
}

export const isReanalysisQueued = (id) => recheckRequests.has(id);
const wantsAnalysis = (game) => inScope(game) && !activeGames.has(game.id) && !isAnalyzed(game);
const wantsRecheck = (game) =>
  !activeGames.has(game.id) &&
  (recheckRequests.has(game.id) || (isRechecking() && inScope(game) && needsRecheck(game)));

/** Reihenfolge: dringende Partien, dann noch nicht analysierte (die neuesten zuerst), dann Nachprüfungen. */
function nextGame() {
  while (urgentQueue.length) {
    const game = store.byId.get(urgentQueue.shift());
    if (game && (!isAnalyzed(game) || recheckRequests.has(game.id)) && !activeGames.has(game.id)) {
      return game;
    }
  }
  return store.games.find(wantsAnalysis) || store.games.find(wantsRecheck);
}

const activePuzzles = new Set();

/** Puzzles, bei denen noch geprüft wird, ob die Lösung eindeutig ist. */
export const openPuzzleCount = () => {
  let count = 0;

  for (const puzzle of store.puzzles.values()) {
    if (puzzle.gap == null) {
      count++;
    }
  }

  return count;
};

/** Nächstes Puzzle, bei dem noch unklar ist, ob die Lösung eindeutig ist. */
function nextPuzzle() {
  for (const puzzle of store.puzzles.values()) {
    if (puzzle.gap == null && !activePuzzles.has(puzzle.id)) {
      return puzzle;
    }
  }
  return null;
}

let workers = [];

/** Hält die Analyse an und beendet alle Instanzen. */
export function stopAnalysis() {
  store.an.paused = true;
  store.an.running = false;
  for (const worker of workers) {
    worker.destroy();
  }
  workers = [];
  activeGames.clear();
  activePuzzles.clear();
  store.an.active = 0;
  emit("progress");
}

/** Setzt die Analyse fort. */
export function resumeAnalysis() {
  store.an.paused = false;
  startWorkers();
}

/** Zieht eine Partie vor. */
export function analyzeFirst(id) {
  urgentQueue.unshift(id);
  store.an.paused = false;
  startWorkers();
}

/** Geschätzte Restzeit in Minuten, null ohne Erfahrungswert. */
export const minutesLeft = (games) =>
  store.an.msPerGame
    ? Math.max(1, Math.round((games * store.an.msPerGame) / Math.max(1, workers.length) / 60000))
    : null;

/**
 * Anzahl der Instanzen, automatisch höchstens eine je zwei Prozessorkerne und nie mehr als vier.
 * Die volle Version braucht viel Arbeitsspeicher: Mehr als zwei davon nur, wenn der Browser mindestens 8 GB
 * meldet. Safari und Firefox melden nichts, dort bleibt es bei zwei. Auch Handys und Tablets bekommen höchstens
 * zwei: Sie melden oft acht Kerne, werden aber schnell heiß.
 */
export function automaticWorkerCount() {
  const isMobile = matchMedia("(pointer: coarse)").matches;
  const hasMemory = engineInfo.kind !== "voll" || navigator.deviceMemory >= 8;
  const most = hasMemory && !isMobile ? 4 : 2;
  return Math.max(1, Math.min(most, Math.floor((navigator.hardwareConcurrency || 4) / 2)));
}

const workerCount = () => store.settings.engines || automaticWorkerCount();

/** Offene Arbeit. So starten nicht mehr Instanzen als nötig. */
function pendingJobs() {
  const ids = new Set(urgentQueue);

  for (const game of store.games) {
    if (wantsAnalysis(game) || wantsRecheck(game)) {
      ids.add(game.id);
    }
  }

  return ids.size + Math.ceil(openPuzzleCount() / 10);
}

let hasLearned = false;

/** Übernimmt beim ersten Start der Analyse, was aus früheren Partien schon bekannt ist. */
function learnOnce() {
  if (!hasLearned) {
    hasLearned = true;
    learnPositions(store.games.filter(isAnalyzed).map((game) => [game, store.analysis.get(game.id)]));
  }
}

/** Startet fehlende Instanzen. */
export function startWorkers() {
  if (store.an.paused) {
    return;
  }
  const missing = Math.min(workerCount() - workers.length, pendingJobs());

  if (!(missing <= 0)) {
    learnOnce();
    store.an.running = true;
    store.an.error = "";
    for (let i = 0; i < missing; i++) {
      // Alle Partien sollen mit derselben Version geprüft sein, deshalb auf die volle warten
      runWorker(new Engine({ waitForFull: true }));
    }
    emit("progress");
  }
}

/** Schleife einer Instanz: Puzzles prüfen, sonst die nächste Partie analysieren. */
async function runWorker(engine) {
  workers.push(engine);
  const isCancelled = () => store.an.paused || !workers.includes(engine);
  let game = null;
  let puzzle = null;

  try {
    while (!isCancelled() && workers.indexOf(engine) < workerCount()) {
      // Puzzles zuerst, außer jemand wartet auf eine Partie
      puzzle = urgentQueue.length ? null : nextPuzzle();

      if (puzzle) {
        activePuzzles.add(puzzle.id);
        let gap = 0;

        try {
          gap = gapBetweenTopTwo(await engine.top2(puzzle.fen, Math.max(12, store.settings.depth)));
        } catch (error) {
          if (engine.broken) {
            throw error;
          }
          console.warn(error);
        }

        if (isCancelled()) {
          return;
        }
        activePuzzles.delete(puzzle.id);
        puzzle.gap = gap;
        await dbPut("puzzles", puzzle);

        if (++checkedPuzzles % 25 === 0 || !nextPuzzle()) {
          emit("puzzles");
          emit("progress");
        }

        continue;
      }

      game = nextGame();
      if (!game) {
        break;
      }
      const isRecheck = isAnalyzed(game);
      const depth = store.settings.depth;
      const startedAt = performance.now();
      const id = game.id;

      activeGames.add(id);
      store.an.active = activeGames.size;
      emit("progress");
      let analysis;
      let gaps = null;

      try {
        analysis = await analyzeGame(game, (fen) => evaluateOnce(engine, fen, depth), depth, isCancelled);
        if (analysis && isRecheck) {
          gaps = await measureGaps(game, analysis, engine, depth, isCancelled);
        }
      } catch (error) {
        if (engine.broken) {
          throw error;
        }
        console.warn(t("Analyse fehlgeschlagen"), game.url, error);
        analysis = { id: game.id, v: ANALYSIS_VERSION, skipped: true, ev: [], mistakes: [] };
      }

      if (!analysis || isCancelled()) {
        return;
      }
      activeGames.delete(id);
      recheckRequests.delete(id);

      // Eine misslungene Nachprüfung darf die alte Analyse nicht ersetzen
      if (isRecheck && analysis.skipped) {
        recheckFailed.add(game.id);
      } else {
        analysis.sf = engine.kind;
        await saveAnalysis(game, analysis, gaps);
      }

      store.an.doneSession++;

      // Gleitender Durchschnitt für die Restzeit
      store.an.msPerGame +=
        (performance.now() - startedAt - store.an.msPerGame) * Math.max(0.05, 1 / store.an.doneSession);
      store.an.active = activeGames.size;
      game = null;
      emit("analysis");
      emit("progress");
    }
  } catch (error) {
    console.error(error);
    if (isCancelled()) {
      return;
    }
    if (game) {
      activeGames.delete(game.id);
    }
    if (puzzle) {
      activePuzzles.delete(puzzle.id);
    }

    store.an.error =
      engine.kind && error.message.includes(t("Stockfish ist abgestürzt"))
        ? t("Stockfish ist abgestürzt. „Weiter“ startet ihn neu.")
        : t("Stockfish konnte nicht gestartet werden.");
  } finally {
    engine.destroy();
    workers = workers.filter((worker) => worker !== engine);

    if (!workers.length) {
      store.an.running = false;
      emit("progress");
    }
  }
}

let checkedPuzzles = 0;

/** Abstand zum zweitbesten Zug für jeden Fehler. */
async function measureGaps(game, analysis, engine, depth, isCancelled) {
  const gaps = {};
  const moves = analysis.mistakes.length ? movesOf(game) : [];

  for (const mistake of analysis.mistakes) {
    if (isCancelled()) {
      return gaps;
    }
    gaps[mistake.ply] = gapBetweenTopTwo(await engine.top2(moves[mistake.ply].before, Math.max(12, depth)));
  }

  return gaps;
}

/** Speichert eine Analyse, ergänzt Kennzahlen und legt Puzzles an. */
export async function saveAnalysis(game, analysis, gaps) {
  if (store.byId.get(game.id) !== game) {
    return;
  }
  analysis.id = game.id;
  const previous = store.analysis.get(game.id);
  let moves = null;

  if (!analysis.skipped && analysis.ev.length) {
    try {
      moves = movesOf(game);
      analysis.br = findBrilliants(moves, analysis, game.color, previous?.br);
      analysis.brv = 3;
      analysis.cmp = compareGame(game, moves, analysis);
    } catch {
      analysis.br ??= [];
    }
  }

  // Altes Lite-Ergebnis merken, die Partieseite zeigt den Unterschied
  if (previous && previous.sf !== "voll" && analysis.sf === "voll") {
    analysis.vor = { sf: "lite", acc: gameAccuracy(previous, game.color), n: previous.mistakes.length };
  }
  store.analysis.set(game.id, analysis);
  store.rev++;
  await dbPut("analysis", analysis);
  const puzzles = analysis.mistakes.length ? puzzlesFromMistakes(game, analysis, moves || movesOf(game)) : [];

  if (gaps) {
    return mergePuzzles(game, puzzles, gaps);
  }
  const newPuzzles = puzzles.filter((puzzle) => !store.puzzles.has(puzzle.id));

  for (const puzzle of newPuzzles) {
    store.puzzles.set(puzzle.id, puzzle);
  }
  if (newPuzzles.length) {
    await dbPutMany("puzzles", newPuzzles);
  }
}

const PROGRESS_FIELDS = ["box", "due", "tries", "solved", "last", "lastAt"];

/** Ersetzt die Puzzles einer Partie und behält den Lernstand. */
async function mergePuzzles(game, puzzles, gaps) {
  const currentIds = new Set(puzzles.map((puzzle) => puzzle.id));

  for (const puzzle of [...store.puzzles.values()]) {
    if (puzzle.gameId === game.id && !currentIds.has(puzzle.id)) {
      store.puzzles.delete(puzzle.id);
      await dbDelete("puzzles", puzzle.id);
    }
  }

  const merged = puzzles.map((puzzle) => {
    puzzle.gap = gaps[puzzle.ply];
    const old = store.puzzles.get(puzzle.id);
    if (!old) {
      return puzzle;
    }
    for (const progressField of PROGRESS_FIELDS) {
      delete puzzle[progressField];
    }

    return Object.assign(old, puzzle);
  });

  for (const item of merged) {
    store.puzzles.set(item.id, item);
  }
  if (merged.length) {
    await dbPutMany("puzzles", merged);
  }
  emit("puzzles");
}

/** „Alles neu analysieren“. */
export async function resetAnalysis() {
  stopAnalysis();
  clearPositions();
  await dbClear("analysis");
  await dbClear("puzzles");
  store.analysis = new Map();
  store.puzzles = new Map();
  store.rev++;
  emit("analysis");
  resumeAnalysis();
}
