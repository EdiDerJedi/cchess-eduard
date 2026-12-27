// engine.js
//
// Steuert Stockfish in einem Web Worker.
// Engine = eine Instanz. SharedEngine = eine Instanz, die mehrere Ansichten teilen und die nach einer Minute Ruhe beendet wird.

import { t } from "../core/i18n.js";
import { parseInfoLine } from "../analysis/uci.js";
import { fallBackToLite, getModule, isFullReady, workerUrl } from "./stockfish-loader.js";

/**
 * Eine Stockfish-Instanz. Befehle und Antworten laufen über das UCI-Protokoll, immer ein Auftrag nach dem
 * anderen.
 */
export class Engine {
  /**
   * w = Worker, job = laufender Auftrag, kind = lite oder voll.
   * waitForFull: nicht mit Lite anfangen, solange die volle Version noch lädt.
   * onlyLite: immer Lite, auch wenn die volle Version da ist.
   */
  constructor({ waitForFull = false, onlyLite = false } = {}) {
    this.waitForFull = waitForFull;
    this.onlyLite = onlyLite;
    this.w = null;
    this.job = null;
    this.kind = null;
    this.multiPv = 1;
    this.elo = null;
    this.dead = false;
    this.broken = false;
    this.ready = this.boot();
    this.ready.catch(() => {});
  }

  /** Startet die gewählte Version. Klappt die volle nicht, geht es mit Lite weiter. */
  async boot() {
    while (true) {
      const { kind, module } = await getModule(this.waitForFull, this.onlyLite);
      if (this.dead) {
        throw new Error("beendet");
      }

      try {
        await this.start(kind, module);
        return;
      } catch (error) {
        this.w?.terminate();

        if (kind !== "voll" || this.dead) {
          this.broken = true;
          throw error;
        }

        console.warn("Volle Version startet nicht:", error.message);
        fallBackToLite(t("Die volle Version startet hier nicht, wahrscheinlich fehlt Arbeitsspeicher."));
      }
    }
  }

  /** Legt den Worker an, schickt ihm das WebAssembly-Modul und wartet auf readyok. */
  start(kind, module) {
    this.kind = kind;
    this.broken = false;

    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error(t("Stockfish antwortet nicht"))), 90000);

      this._ready = () => {
        clearTimeout(timeout);
        resolve();
      };

      this._failed = (reason) => {
        clearTimeout(timeout);
        reject(reason);
      };

      const worker = (this.w = new Worker(workerUrl(kind)));

      worker.onerror = (event) => {
        event.preventDefault();
        if (worker === this.w) {
          this.crash(event.message);
        }
      };

      worker.onmessage = (event) => {
        if (worker === this.w) {
          this.line(String(event.data));
        }
      };

      worker.postMessage(module);
      this.send("uci");
      this.send("setoption name Hash value 32");
      this.send("isready");
    });
  }

  /** Bricht den laufenden Auftrag mit einem Fehler ab. */
  crash(message) {
    const error = new Error(t("Stockfish ist abgestürzt: ") + message);
    this.broken = true;
    this._failed(error);
    const job = this.job;
    this.job = null;
    job?.rej(error);
  }

  send(command) {
    this.w?.postMessage(command);
  }

  /** Eine Zeile von Stockfish: Zwischenstand (info) oder Ergebnis (bestmove). */
  line(line) {
    if (line === "readyok") {
      return this._ready();
    }
    if (line.startsWith("!fehler ")) {
      return this.crash(line.slice(8));
    }
    const job = this.job;
    if (!job) {
      return;
    }
    const info = parseInfoLine(line);

    if (info) {
      if (info.multipv === 1) {
        job.last = info;
      }
      if (job.top) {
        job.top[info.multipv - 1] = info;
      }
    } else if (line.startsWith("bestmove")) {
      this.job = null;
      const bestMove = line.split(" ")[1];
      if (job.onlyMove) {
        return job.res(bestMove);
      }
      job.res(
        job.top ? job.top.filter(Boolean) : job.last || { cp: 0, best: bestMove, pv: [bestMove], depth: 0 },
      );
    }
  }

  /** Wartet, bis die Engine frei ist, und startet dann die Rechnung. */
  async run(job, multiPv, positionCommand, limit, elo = null) {
    await this.ready;
    while (this.job) {
      await this.job.p;
    }
    if (this.broken) {
      throw new Error(t("Stockfish ist abgestürzt"));
    }

    job.p = new Promise((resolve, reject) => {
      job.res = resolve;
      job.rej = reject;
    });

    this.job = job;

    if (multiPv !== this.multiPv) {
      this.multiPv = multiPv;
      this.send("setoption name MultiPV value " + multiPv);
    }

    if (elo !== this.elo) {
      this.elo = elo;
      this.send("setoption name UCI_LimitStrength value " + (elo != null));
      if (elo != null) {
        this.send("setoption name UCI_Elo value " + elo);
      }
    }

    this.send(positionCommand);
    this.send("go " + limit);

    return job.p;
  }

  evaluate(fen, depth, moves) {
    return this.run({}, 1, "position fen " + fen + (moves ? " moves " + moves : ""), "depth " + depth);
  }

  top2(fen, depth) {
    return this.run({ top: [] }, 2, "position fen " + fen, "depth " + depth);
  }

  /** Bewertet alle möglichen Züge einer Stellung. */
  allMoves(positionCommand, depth) {
    return this.run({ top: [] }, 250, positionCommand, "depth " + depth);
  }

  /**
   * Der Zug, den Stockfish spielen würde. limit = Grenze für „go“, elo = gebremste Spielstärke. Gebremst ist
   * das oft nicht der beste Zug, deshalb zählt hier nur bestmove und nicht die letzte Bewertung.
   */
  bestMove(positionCommand, limit, elo) {
    return this.run({ onlyMove: true }, 1, positionCommand, limit, elo);
  }

  stop() {
    if (this.job) {
      this.send("stop");
    }
  }

  destroy() {
    this.dead = true;
    this.w?.terminate();
  }
}

const IDLE_MS = 60000;

/** Startet die Engine bei Bedarf und beendet sie, wenn sie niemand mehr braucht. */
class SharedEngine {
  constructor() {
    this.e = null;
    this.users = 0;
    this.timer = 0;
  }

  /** Führt etwas mit der Engine aus. Wird sie eine Minute nicht gebraucht, endet sie. */
  async use(action) {
    clearTimeout(this.timer);

    // Die volle Version ist inzwischen da und gerade rechnet niemand: Lite ablösen
    if (this.users === 0 && this.e?.kind === "lite" && isFullReady()) {
      this.e.destroy();
      this.e = null;
    }
    this.users++;
    const engine = (this.e ??= new Engine());

    try {
      return await action(engine);
    } catch (error) {
      if (this.e === engine) {
        engine.destroy();
        this.e = null;
      }
      throw error;
    } finally {
      if (--this.users === 0) {
        this.timer = setTimeout(() => {
          this.e?.destroy();
          this.e = null;
        }, IDLE_MS);
      }
    }
  }

  evaluate(fen, depth, moves) {
    return this.use((engine) => engine.evaluate(fen, depth, moves));
  }

  top2(fen, depth) {
    return this.use((engine) => engine.top2(fen, depth));
  }

  stop() {
    this.e?.stop();
  }
}

let trainerInstance = null;
let explorerInstance = null;

/** Engine für Training und Erklärungen. */
export const trainerEngine = () => (trainerInstance ??= new SharedEngine());

/** Engine für selbst ausprobierte Züge. */
export const explorerEngine = () => (explorerInstance ??= new SharedEngine());
