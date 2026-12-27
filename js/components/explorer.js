// explorer.js
//
// „Eigene Züge ausprobieren“: beliebige Züge auf dem Brett spielen, Stockfish bewertet sie.

import { Chess } from "../vendor/chess.js";
import { el } from "../core/dom.js";
import { t } from "../core/i18n.js";
import { gradeIcon } from "../core/icons.js";
import { figurine, formatEval, lineText, winPercent } from "../analysis/notation.js";
import { explorerEngine } from "../engine/engine.js";

const GRADE_TEXTS = {
  best: t("der beste Zug"),
  excellent: t("ausgezeichnet"),
  good: t("gut"),
  inaccuracy: t("eine Ungenauigkeit"),
  mistake: t("ein Fehler"),
  blunder: t("ein Patzer"),
};

/** Baut die Karte und gibt { el, start, push, back, exit, active } zurück. */
export function createExplorer({ board, backLabel = t("Zurück zur Partie"), onChange, onExit }) {
  const explorer = {
    active: false,
    nodes: [],
    el: el("div", { class: "card explore", style: { display: "none" } }),
  };

  let requestId = 0;
  let startMove = null;
  const lastNode = () => explorer.nodes[explorer.nodes.length - 1];

  /** Gewinnchance von Weiß, auch wenn die Variante schon zu Ende ist. */
  const whiteChance = (node) => (node.over ? node.overWp : node.ev ? winPercent(node.ev, "w") : null);

  /** Stuft den Zug ein, der zu dieser Stellung geführt hat. */
  function gradeNode(node) {
    const index = explorer.nodes.indexOf(node);
    const previousNode = explorer.nodes[index - 1];
    if (!previousNode || whiteChance(previousNode) == null || whiteChance(node) == null) {
      return;
    }

    const loss =
      new Chess(previousNode.fen).turn() === "w"
        ? whiteChance(previousNode) - whiteChance(node)
        : whiteChance(node) - whiteChance(previousNode);

    node.loss = loss;

    node.grade =
      node.uci === previousNode.ev?.b || loss <= 0.5
        ? "best"
        : loss < 2
          ? "excellent"
          : loss < 5
            ? "good"
            : loss < 10
              ? "inaccuracy"
              : loss < 20
                ? "mistake"
                : "blunder";
  }

  /** Blauer Pfeil für den besten Zug, Symbol für die Einstufung des gespielten. */
  const decoration = (node) => ({
    arrows: node.ev?.b ? [{ uci: node.ev.b, color: "var(--info)" }] : [],
    badge: node.grade && node.uci ? { sq: node.uci.slice(2, 4), node: gradeIcon(node.grade) } : null,
  });

  /** Zeigt die letzte Stellung der Variante und lässt sie bewerten. */
  function showNode() {
    const node = lastNode();
    board.set(node.fen, { lastMove: node.uci || startMove, movable: !node.over, ...decoration(node) });
    draw();
    onChange?.(node, whiteChance(node));
    evaluateNode(node);
  }

  /** Zeichnet neu, wenn die Stellung noch zu sehen ist. */
  function refresh(node) {
    if (node === lastNode() && explorer.active) {
      board.decorate(decoration(node));
      draw();
      onChange?.(node, whiteChance(node));
    }
  }

  /** Rechnet die Antwort von Stockfish in die Sicht von Weiß um. */
  const toEvaluation = (result, fen) => {
    const sign = fen.split(" ")[1] === "w" ? 1 : -1;
    const evaluation = result.mate != null ? { m: result.mate * sign } : { c: result.cp * sign };
    evaluation.b = result.best;
    return evaluation;
  };

  /**
   * Bewertet erst grob, dann immer genauer. Wird inzwischen weitergezogen, passt ownRequest nicht mehr
   * zu requestId und das Ergebnis wird verworfen.
   */
  async function evaluateNode(node) {
    const ownRequest = ++requestId;

    if (node.over) {
      gradeNode(node);
      return refresh(node);
    }

    const index = explorer.nodes.indexOf(node);
    const previousNode = explorer.nodes[index - 1];

    try {
      explorerEngine().stop();

      if (previousNode && !previousNode.ev && !previousNode.over) {
        const result = await explorerEngine().evaluate(previousNode.fen, 12);
        if (ownRequest !== requestId) {
          return;
        }
        previousNode.ev = toEvaluation(result, previousNode.fen);
      }

      for (const depth of [10, 14, 18]) {
        if (node.depth >= depth) {
          continue;
        }
        const result = await explorerEngine().evaluate(node.fen, depth);

        if (ownRequest !== requestId || (result.depth < depth && node.ev)) {
          return;
        }
        node.ev = toEvaluation(result, node.fen);
        node.pv = result.pv;
        node.depth = depth;
        gradeNode(node);
        refresh(node);
      }
    } catch (error) {
      console.warn(error);
    }
  }

  /** Zeichnet die Karte: Bewertung, Zugfolge, Einstufung, Vorschlag und Knöpfe. */
  function draw() {
    const node = lastNode();
    const ucis = explorer.nodes.slice(1).map((node) => node.uci);
    const playedNode = explorer.nodes.length > 1 ? node : null;

    explorer.el.replaceChildren(
      el(
        "div",
        { class: "ex-head" },
        el("span", { class: "ex-tag" }, t("Eigene Variante")),
        el("span", { class: "evchip" }, node.over ? node.over : node.ev ? formatEval(node.ev) : "…"),
        el(
          "span",
          { class: "muted small" },
          node.over ? "" : node.depth ? t`Tiefe ${node.depth}` : t("Stockfish rechnet …"),
        ),
      ),
      ucis.length
        ? el("div", { class: "line" }, lineText(explorer.nodes[0].fen, ucis, 60))
        : el("p", { class: "muted" }, t("Zieh eine Figur auf dem Brett, für beide Seiten.")),
      playedNode && playedNode.grade
        ? el(
            "div",
            { class: "ex-grade" },
            gradeIcon(playedNode.grade, 26),
            el(
              "div",
              null,
              el("b", null, t`${figurine(playedNode.san)} ist ${GRADE_TEXTS[playedNode.grade]}`),
              playedNode.grade !== "best" && explorer.nodes[explorer.nodes.length - 2].ev?.b
                ? el(
                    "div",
                    { class: "muted small" },
                    t("Besser war ") +
                      lineText(
                        explorer.nodes[explorer.nodes.length - 2].fen,
                        [explorer.nodes[explorer.nodes.length - 2].ev.b],
                        1,
                      ),
                  )
                : null,
            ),
          )
        : null,
      node.over
        ? el(
            "p",
            null,
            node.over === "Matt"
              ? t("Schachmatt. Hier ist die Variante zu Ende.")
              : t("Remis. Hier ist die Variante zu Ende."),
          )
        : node.pv?.length
          ? el(
              "div",
              { class: "ex-best" },
              el("span", { class: "muted small" }, t("So würde Stockfish weiterspielen (blauer Pfeil)")),
              el("div", null, lineText(node.fen, node.pv, 6)),
              el(
                "button",
                {
                  class: "link inline",
                  onclick: () => {
                    const bestUci = node.ev.b;
                    explorer.push({
                      from: bestUci.slice(0, 2),
                      to: bestUci.slice(2, 4),
                      promotion: bestUci[4],
                    });
                  },
                },
                t("Diesen Zug spielen ▸"),
              ),
            )
          : null,
      el(
        "div",
        { class: "row" },
        el("button", { class: "btn ghost", onclick: () => explorer.back() }, t("◀ Zug zurück")),
        el("button", { class: "btn", onclick: () => explorer.exit() }, backLabel),
      ),
    );
  }

  // Beginnt eine Variante bei dieser Stellung, auf Wunsch gleich mit dem ersten Zug
  explorer.start = (fen, { last = null, ev: evaluation = null, move = null } = {}) => {
    explorer.active = true;
    startMove = last;
    explorer.nodes = [
      { fen, ev: evaluation && (evaluation.c != null || evaluation.m != null) ? evaluation : null },
    ];
    explorer.el.style.display = "";

    if (move) {
      // Zieht weiter
      explorer.push(move);
    } else {
      showNode();
    }
  };

  explorer.push = (move) => {
    const chess = new Chess(lastNode().fen);
    let played;

    try {
      played = chess.move(move);
    } catch {
      return;
    }

    const node = {
      fen: chess.fen(),
      uci: played.from + played.to + (played.promotion || ""),
      san: played.san,
    };

    if (chess.isGameOver()) {
      node.over = chess.isCheckmate() ? "Matt" : "Remis";
      node.overWp = chess.isCheckmate() ? (played.color === "w" ? 100 : 0) : 50;
    }

    explorer.nodes.push(node);
    showNode();
  };

  // Nimmt den letzten Zug zurück
  explorer.back = () => {
    if (explorer.nodes.length <= 1) {
      return explorer.exit();
    }
    explorer.nodes.pop();
    showNode();
  };

  // Schließt die Variante. silent = ohne onExit
  explorer.exit = (silent) => {
    if (explorer.active) {
      explorer.active = false;
      requestId++;
      explorer.el.style.display = "none";
      try {
        explorerEngine().stop();
      } catch {}
      if (!silent) {
        onExit?.();
      }
    }
  };

  return explorer;
}
