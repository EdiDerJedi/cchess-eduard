// background-jobs.js
//
// Rechnet nach dem Start im Hintergrund Werte nach, die älteren Analysen noch fehlen.

import { dbPut, dbPutMany } from "../core/database.js";
import { movesOf } from "../analysis/game-analysis.js";
import { findBrilliants } from "../analysis/grades.js";
import { COMPARE_VERSION, compareGame } from "../analysis/peer-stats.js";
import { emit, store } from "./state.js";

export const brilliantJob = { left: 0 };

/** Brillante Züge in alten Analysen suchen. */
export async function computeBrilliants() {
  const records = [...store.analysis.values()].filter(
    (analysis) => !analysis.skipped && analysis.ev?.length && analysis.brv !== 3,
  );
  brilliantJob.left = records.length;
  let done = 0;

  for (const record of records) {
    if (store.analysis.get(record.id) !== record) {
      brilliantJob.left--;
      continue;
    }

    const game = store.byId.get(record.id);

    try {
      record.br = game ? findBrilliants(movesOf(game), record, game.color) : [];
    } catch {
      record.br = [];
    }

    record.brv = 3;
    await dbPut("analysis", record);
    brilliantJob.left--;

    if (++done % 8 === 0) {
      if (done % 80 === 0) {
        emit("brilliant");
      }
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }

  if (records.length) {
    emit("brilliant");
  }
}

export const compareJob = { left: 0, total: 0 };

/** Kennzahlen für den Vergleich berechnen. */
export async function computeComparisons() {
  if (compareJob.left) {
    return;
  }

  const games = store.games.filter((game) => {
    const analysis = store.analysis.get(game.id);
    return analysis && !analysis.skipped && analysis.ev?.length && analysis.cmp?.v !== COMPARE_VERSION;
  });

  compareJob.total = compareJob.left = games.length;
  let batch = [];
  let done = 0;

  for (const game of games) {
    const analysis = store.analysis.get(game.id);

    if (analysis && analysis.cmp?.v !== COMPARE_VERSION) {
      try {
        analysis.cmp = compareGame(game, movesOf(game), analysis);
      } catch {
        analysis.cmp = { v: COMPARE_VERSION };
      }
      batch.push(analysis);
    }

    compareJob.left--;
    done++;

    if (batch.length >= 20 || !compareJob.left) {
      const changedRecords = batch.filter((item) => store.analysis.get(item.id) === item);
      batch = [];
      if (changedRecords.length) {
        await dbPutMany("analysis", changedRecords);
      }
    }

    if (done % 60 === 0) {
      emit("peers");
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  if (done) {
    emit("peers");
  }
}
