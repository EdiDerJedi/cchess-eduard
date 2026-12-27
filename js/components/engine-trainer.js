// engine-trainer.js
//
// Stellung gegen Stockfish zu Ende spielen. Wird für Endspiele und verpasste Siege benutzt.

import { Chess } from "../vendor/chess.js";
import { el } from "../core/dom.js";
import { t } from "../core/i18n.js";
import { HINT_KEY } from "../core/shortcuts.js";
import { sounds } from "../core/sounds.js";
import { figurine, formatEval, winPercent } from "../analysis/notation.js";
import { trainerEngine } from "../engine/engine.js";
import { Board } from "./board.js";

/** Bewertung aus Sicht einer Farbe. */
export const formatEvalFor = (evaluation, color) => {
  const evalText = formatEval(evaluation);
  return color === "w"
    ? evalText
    : evalText.startsWith("+")
      ? "−" + evalText.slice(1)
      : evalText.startsWith("−")
        ? "+" + evalText.slice(1)
        : evalText;
};

/** Bester Zug (best) und Bewertung aus Sicht von Weiß (ev). raw = Antwort von Stockfish. */
export async function evaluatePosition(chess, depth) {
  const result = await trainerEngine().evaluate(chess.fen(), depth);
  const sign = chess.turn() === "w" ? 1 : -1;

  return {
    raw: result,
    best: result.best,
    ev: result.mate != null ? { m: result.mate * sign } : { c: result.cp * sign },
  };
}

/** options bestimmt Startstellung, Ziel (terminal, verdict) und Texte (head, note, after, buttons). */
export function createEngineTrainer(options) {
  const me = options.me;
  const depth = options.depth;
  const chess = new Chess(options.fen);

  // phase: play oder done, busy: Stockfish rechnet, helped: Hilfe wurde benutzt,
  // failed: schon einmal gescheitert, playOn: nach der Aufgabe des Gegners weitergespielt
  const state = {
    phase: "play",
    busy: false,
    last: options.last || null,
    ev: options.ev || null,
    helped: false,
    failed: false,
    moves: 0,
    playOn: false,
    hint: null,
    msg: null,
    result: null,
    counted: false,
  };

  let isStopped = false;
  let timer = 0;
  const boardBox = el("div", { class: "board-wrap" });

  const evalBar =
    options.bar === false
      ? null
      : el(
          "div",
          { class: "evalbar " + (me === "w" ? "bg-black" : "bg-white") },
          el("i", { class: me === "w" ? "white" : "black" }),
          el("span"),
        );

  const board = new Board(boardBox, { orientation: me, onMove });
  const sideColumn = el("div", { class: "side-col" });

  const review = el(
    "div",
    { class: "review" },
    el("div", { class: "board-col" }, el("div", { class: "board-row" }, evalBar, boardBox)),
    sideColumn,
  );

  /** Zeichnet Brett, Bewertungsbalken und den Kasten rechts. */
  function draw(quiet) {
    const movable = chess.turn() === me && state.phase === "play" && !state.busy;

    board.set(chess.fen(), {
      lastMove: state.last,
      movable,
      arrows: state.hint && movable ? [{ uci: state.hint }] : [],
      marks: options.marks?.(chess, state) || {},
      quiet,
    });

    if (evalBar && state.ev) {
      const chance = winPercent(state.ev, "w");
      evalBar.firstChild.style.height = (me === "w" ? chance : 100 - chance) + "%";
      evalBar.lastChild.textContent = formatEval(state.ev).replace(/^[+−]/, "");
    }

    const sans = chess.history();
    const movesLine = sans.length
      ? el("div", { class: "line" }, sans.slice(-10).map(figurine).join("  "))
      : null;

    sideColumn.replaceChildren();

    if (state.phase === "play") {
      sideColumn.append(
        el(
          "div",
          { class: "card" },
          options.head(state, chess),
          options.note?.(state, chess),
          state.msg ? el("div", { class: "msg " + state.msg.cls }, state.msg.text) : null,
          movesLine,
          el(
            "div",
            { class: "row puzzle-btns" },
            el(
              "button",
              { class: "btn ghost", ...HINT_KEY, disabled: state.busy || !!state.hint, onclick: giveHint },
              t("Hinweis geben"),
            ),
            el(
              "button",
              { class: "btn ghost", disabled: state.busy || !state.moves, onclick: takeBack },
              t("↩ Zug zurück"),
            ),
            el(
              "button",
              { class: "btn ghost", disabled: state.busy || !sans.length, onclick: options.restart },
              t("⟲ Neu starten"),
            ),
          ),
        ),
        options.side?.(state, chess) || "",
      );
      return;
    }

    const outcome = state.result;

    sideColumn.append(
      el(
        "div",
        { class: "card result " + (outcome.win ? "ok" : "bad") },
        el("h2", null, outcome.title),
        el("p", null, outcome.text),
        movesLine,
        options.after?.(outcome, state),
        el(
          "div",
          { class: "row" },
          outcome.resign
            ? el(
                "button",
                {
                  class: "btn ghost",
                  onclick: () => {
                    state.playOn = true;
                    state.phase = "play";
                    state.result = null;
                    playReply(outcome.best);
                  },
                },
                t("Bis zum Matt weiterspielen"),
              )
            : null,
          !outcome.win && state.moves && outcome.undo
            ? el(
                "button",
                {
                  class: "btn",
                  onclick: () => {
                    state.phase = "play";
                    state.result = null;
                    takeBack();
                  },
                },
                t("↩ Zug zurück"),
              )
            : null,
          options.buttons?.(outcome, state),
        ),
      ),
      options.side?.(state, chess) || "",
    );
  }

  /** Beendet die Übung. result = { win, title, text, undo, resign }. */
  async function finish(result) {
    state.phase = "done";
    state.result = result;
    state.busy = false;
    if (!result.win) {
      state.failed = true;
    }
    await options.onEnd?.(result, state);

    if (!isStopped) {
      draw(true);
      timer = setTimeout(result.win ? sounds.done : sounds.bad, 150);
    }
  }

  /** Eigener Zug: prüfen, ob die Übung entschieden ist, sonst antwortet Stockfish. */
  async function onMove(userMove) {
    if (state.phase !== "play" || state.busy || chess.turn() !== me) {
      return;
    }
    let move;

    try {
      move = chess.move({ ...userMove, promotion: userMove.promotion });
    } catch {
      return;
    }

    state.last = move.from + move.to;
    state.hint = null;
    state.msg = null;
    state.moves++;
    const ending = options.terminal(chess, state);

    if (ending) {
      draw();
      return finish(ending);
    }

    state.busy = true;
    draw();
    let evaluated;

    try {
      evaluated = await (options.think ? options.think(chess, state) : evaluatePosition(chess, depth));
    } catch {
      evaluated = null;
    }

    if (isStopped) {
      return;
    }

    if (!evaluated) {
      state.busy = false;
      state.msg = { cls: "bad", text: t("Stockfish antwortet nicht. Bitte neu starten.") };
      return draw(true);
    }

    if (evaluated.ev) {
      state.ev = evaluated.ev;
    }
    const verdict = options.verdict(evaluated, chess, state, move);

    if (verdict) {
      return finish(verdict);
    }
    playReply(evaluated.best);
  }

  /** Spielt den Zug des Gegners. */
  function playReply(uci) {
    state.busy = false;

    try {
      const reply = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      state.last = reply.from + reply.to;
    } catch {}

    const ending = options.terminal(chess, state);
    draw();
    if (ending) {
      finish(ending);
    }
  }

  /** Zeigt den besten Zug als Pfeil. */
  async function giveHint() {
    state.busy = true;
    state.helped = true;
    draw(true);

    try {
      const hint = await (options.hint
        ? options.hint(chess)
        : evaluatePosition(chess, depth).then((result) => result.best));
      if (!isStopped) {
        state.hint = hint;
      }
    } catch {}

    state.busy = false;
    if (!isStopped) {
      draw(true);
    }
  }

  /** Nimmt den eigenen Zug und die Antwort darauf zurück. */
  function takeBack() {
    state.helped = true;
    state.hint = null;
    state.msg = null;
    state.moves = Math.max(0, state.moves - 1);
    chess.undo();
    if (chess.turn() !== me) {
      chess.undo();
    }
    const played = chess.history({ verbose: true });

    state.last = played.length ? played.at(-1).from + played.at(-1).to : options.last || null;
    draw(true);
  }

  /** Erste Anzeige. Ist der Gegner am Zug, zieht er nach einer halben Sekunde. */
  function begin() {
    draw(true);
    if (chess.turn() !== me) {
      state.busy = true;
      draw(true);

      timer = setTimeout(async () => {
        try {
          const result = await (options.think ? options.think(chess, state) : evaluatePosition(chess, depth));
          if (!isStopped) {
            playReply(result.best);
          }
        } catch {
          state.busy = false;
          if (!isStopped) {
            draw(true);
          }
        }
      }, 500);
    }
  }

  // Hilfe zum Testen: __zug() in der Browser-Konsole nennt den gesuchten Zug
  window.__zug = () => (state.phase === "play" && !state.busy ? state.hint : null);
  begin();

  return {
    el: review,
    st: state,
    chess,
    draw,
    stop() {
      isStopped = true;
      clearTimeout(timer);
    },
  };
}
