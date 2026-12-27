// line-player.js
//
// Spielt eine Zugfolge automatisch auf dem Brett ab, z. B. „So geht es weiter“ bei Erklärungen.

import { Chess } from "../vendor/chess.js";
import { el } from "../core/dom.js";
import { t } from "../core/i18n.js";
import { figurine } from "../analysis/notation.js";

/** Baut die Karte und gibt { el, start, step, current, exit, active } zurück. */
export function createLinePlayer({ board, onExit, onStep }) {
  const player = { active: false, el: el("div", { class: "card lineplay", style: { display: "none" } }) };
  let positions = [];
  let index = 0;
  let autoPlayUntil = 0;
  let timer = null;
  let title = "";
  let color = "var(--good)";
  let startMove = null;

  /** Spielt nach einer kurzen Pause den nächsten Zug, bis autoPlayUntil erreicht ist. */
  const playNext = () => {
    clearTimeout(timer);
    timer =
      index < autoPlayUntil
        ? setTimeout(
            () => {
              index++;
              show();
              playNext();
            },
            index ? 900 : 650,
          )
        : null;
  };

  /** Zeigt die aktuelle Stellung der Zugfolge. */
  function show() {
    const position = positions[index];
    const next = positions[index + 1];

    board.set(position.fen, {
      lastMove: position.uci || startMove,
      movable: true,
      arrows: index < autoPlayUntil && next ? [{ uci: next.uci, color }] : [],
    });

    onStep?.(position, index);
    draw();
  }

  /** Springt zu einem Zug und hält das Abspielen an. */
  const jumpTo = (target) => {
    clearTimeout(timer);
    timer = null;
    autoPlayUntil = positions.length - 1;
    index = Math.max(0, Math.min(positions.length - 1, target));
    show();
  };

  /** Zeichnet Zugliste und Knöpfe. */
  function draw() {
    let moveNumber = +positions[0].fen.split(" ")[5];
    let whiteToMove = positions[0].fen.split(" ")[1] === "w";

    const moveButtons = positions.slice(1).map((position, i) => {
      const numberText = whiteToMove ? moveNumber + ". " : i === 0 ? moveNumber + "… " : "";
      if (!whiteToMove) {
        moveNumber++;
      }
      whiteToMove = !whiteToMove;

      return el(
        "button",
        { class: "lp-mv" + (index === i + 1 ? " cur" : ""), onclick: () => jumpTo(i + 1) },
        numberText ? el("i", null, numberText) : null,
        figurine(position.san),
      );
    });

    player.el.style.setProperty("--gc", color);

    player.el.replaceChildren(
      el(
        "div",
        { class: "ex-head" },
        el("span", { class: "ex-tag" }, title),
        el("span", { class: "muted small" }, t`Zug ${index} von ${positions.length - 1}`),
      ),
      el("div", { class: "lp-moves" }, moveButtons),
      el(
        "div",
        { class: "nav" },
        el("button", { disabled: index === 0, onclick: () => jumpTo(index - 1), title: t("Zurück") }, "◀"),
        el(
          "button",
          { disabled: index >= positions.length - 1, onclick: () => jumpTo(index + 1), title: t("Vor") },
          "▶",
        ),
        el("button", { class: "ghost", onclick: () => player.exit() }, t("Zurück zur Stellung")),
      ),
      el("div", { class: "muted small" }, t("Du kannst von hier aus auch selbst weiterziehen.")),
    );
  }

  // line = { fen, ucis, show }. show = so viele Züge laufen von selbst ab
  player.start = (line, options = {}) => {
    const chess = new Chess(line.fen);

    positions = [{ fen: line.fen }];

    for (const uci of line.ucis) {
      let move;

      try {
        move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      } catch {
        break;
      }

      positions.push({ fen: chess.fen(), uci, san: move.san });
    }

    title = options.title || t("Zugfolge");
    color = options.color || "var(--good)";
    startMove = options.last || null;
    index = 0;
    autoPlayUntil = Math.min(line.show || positions.length - 1, positions.length - 1);
    player.active = true;
    player.el.style.display = "";
    show();
    playNext();
  };

  player.step = (delta) => jumpTo(index + delta);
  player.current = () => ({ fen: positions[index].fen, last: positions[index].uci || startMove });

  player.exit = (silent) => {
    if (player.active) {
      clearTimeout(timer);
      timer = null;
      player.active = false;
      player.el.style.display = "none";
      if (!silent) {
        onExit?.();
      }
    }
  };

  return player;
}
