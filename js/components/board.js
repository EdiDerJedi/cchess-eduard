// board.js
//
// Das Schachbrett: Figuren ziehen (Maus, Touch oder zwei Klicks), Pfeile, Markierungen, Umwandlung.
// Beispiel:
//   const board = new Board(container, { orientation: "w", onMove: (move) => … });
//   board.set(fen, { movable: true, lastMove: "e2e4", arrows: [{ uci: "g1f3" }] });

import { Chess } from "../vendor/chess.js";
import { el, svg } from "../core/dom.js";
import { sounds } from "../core/sounds.js";

const FILES = "abcdefgh";

export class Board {
  /**
   * onMove bekommt { from, to, promotion }, sobald ein erlaubter Zug gemacht wurde.
   * alt: true steht dabei, wenn der Zug statt des zuletzt gespielten versucht wurde.
   */
  constructor(container, { orientation = "w", onMove = null } = {}) {
    this.orientation = orientation;
    this.onMove = onMove;
    this.movable = false;
    this.fen = null;
    this.sel = null;
    this.el = el("div", { class: "board" });
    this.sqEls = {};
    this.arrowSvg = svg("svg", { class: "arrows", viewBox: "0 0 8 8" });
    container.append(this.el);
    this.build();
    this.el.addEventListener("pointerdown", (event) => this.down(event));
  }

  /** Legt die 64 Felder und die Ebene für die Pfeile an. */
  build() {
    this.el.replaceChildren();
    this.sqEls = {};

    for (let i = 0; i < 8; i++) {
      for (let j = 0; j < 8; j++) {
        const fileIndex = this.orientation === "w" ? j : 7 - j;
        const rankIndex = this.orientation === "w" ? 7 - i : i;
        const square = FILES[fileIndex] + (rankIndex + 1);

        const squareElement = el("div", {
          class:
            "sq " +
            ((fileIndex + rankIndex) % 2 ? "light" : "dark") +
            (j === 7 ? " edge-r" : "") +
            (i === 0 ? " edge-t" : ""),
          "data-sq": square,
        });

        if (j === 0) {
          squareElement.append(el("span", { class: "coord rank" }, rankIndex + 1));
        }
        if (i === 7) {
          squareElement.append(el("span", { class: "coord file" }, FILES[fileIndex]));
        }
        this.sqEls[square] = squareElement;
        this.el.append(squareElement);
      }
    }

    this.el.append(this.arrowSvg);
  }

  /** Spalte und Zeile eines Feldes, so wie das Brett gerade gedreht ist. */
  xy(square) {
    const fileIndex = FILES.indexOf(square[0]);
    const rankIndex = +square[1] - 1;
    return this.orientation === "w"
      ? [fileIndex + 0.5, 7 - rankIndex + 0.5]
      : [7 - fileIndex + 0.5, rankIndex + 0.5];
  }

  /** Dreht das Brett. */
  setOrientation(orientation) {
    if (orientation !== this.orientation) {
      this.orientation = orientation;
      this.build();
      if (this.fen) {
        this.set(this.fen, this.opts);
      }
    }
  }

  /**
   * Zeigt eine Stellung. Möglich in opts:
   * lastMove (Zug hervorheben), movable (Figuren dürfen bewegt werden), arrows, badge,
   * marks (Feld → CSS-Klasse), quiet (ohne Animation) und
   * alt (Stellung vor dem letzten Zug, um dort einen anderen Zug zu versuchen).
   */
  set(fen, opts = {}) {
    const previousChess = this.chess && this.fen !== fen ? this.chess : null;

    this.fen = fen;
    this.opts = opts;
    this.sel = null;
    this.movable = !!opts.movable;
    this.chess = new Chess(fen);
    this.alt = opts.alt ? { chess: new Chess(opts.alt.fen), from: opts.alt.from, to: opts.alt.to } : null;
    this.el.querySelectorAll(".ghost").forEach((item) => item.remove());

    for (const key in this.sqEls) {
      const sqEl = this.sqEls[key];

      sqEl.querySelectorAll(".dot,.badge,.promo").forEach((item) => item.remove());
      sqEl.classList.remove("last", "selected", "hint", "hint2", "incheck", "good", "bad", "zone", "key");
      const piece = this.chess.get(key);
      const pieceClass = piece ? "pc " + piece.color + piece.type.toUpperCase() : null;

      // Nur Felder anfassen, auf denen sich etwas geändert hat
      const pieceElement = sqEl.querySelector(".pc");

      if (!(pieceElement && pieceElement.className === pieceClass && !pieceElement.style.transform)) {
        pieceElement?.remove();
        if (piece) {
          sqEl.append(el("div", { class: pieceClass }));
        }
      }
    }

    if (opts.lastMove) {
      for (const item of [opts.lastMove.slice(0, 2), opts.lastMove.slice(2, 4)]) {
        this.sqEls[item]?.classList.add("last");
      }
    }

    for (const [key, mark] of Object.entries(opts.marks || {})) {
      this.sqEls[key]?.classList.add(mark);
    }

    if (this.chess.inCheck()) {
      const turn = this.chess.turn();
      for (const key in this.sqEls) {
        const piece = this.chess.get(key);
        if (piece && piece.type === "k" && piece.color === turn) {
          this.sqEls[key].classList.add("incheck");
        }
      }
    }

    if (previousChess && !opts.quiet) {
      this.animate(previousChess);
    }
    this.putBadge(opts.badge);
    this.drawArrows(opts.arrows || []);
  }

  /** Kleines Abzeichen an einem Feld, z. B. das Symbol der Zugbewertung. */
  putBadge(badge) {
    this.el.querySelectorAll(".badge").forEach((item) => item.remove());
    if (badge) {
      this.sqEls[badge.sq]?.append(
        badge.node
          ? el("div", { class: "badge icon" }, badge.node)
          : el("div", { class: "badge " + badge.cls }, badge.text),
      );
    }
  }

  /** Ändert nur Pfeile und Abzeichen, die Stellung bleibt. */
  decorate({ arrows = [], badge = null } = {}) {
    this.opts = { ...this.opts, arrows, badge };
    this.putBadge(badge);
    this.drawArrows(arrows);
  }

  /** Lässt die Figuren in die neue Stellung gleiten und spielt den passenden Ton. */
  animate(previousChess) {
    const pieceKey = (chess, square) => {
      const piece = chess.get(square);
      return piece ? piece.color + piece.type : "";
    };

    // Felder vergleichen: Wo ist eine Figur verschwunden, wo eine aufgetaucht?
    const vanished = [];
    const appeared = [];

    for (const key in this.sqEls) {
      const previousPiece = pieceKey(previousChess, key);
      const currentPiece = pieceKey(this.chess, key);

      if (previousPiece !== currentPiece) {
        if (previousPiece) {
          vanished.push({ sq: key, c: previousPiece });
        }
        if (currentPiece) {
          appeared.push({ sq: key, c: currentPiece });
        }
      }
    }

    // Nichts geändert oder eine ganz andere Stellung: nicht animieren
    if ((!appeared.length && !vanished.length) || appeared.length + vanished.length > 6) {
      return;
    }

    const squareDistance = (from, to) => {
      const [x1, y1] = this.xy(from);
      const [x2, y2] = this.xy(to);
      return Math.hypot(x1 - x2, y1 - y2);
    };

    const moved = [];

    /** Ordnet jeder aufgetauchten Figur die nächste passende verschwundene zu. */
    const matchPieces = (test) => {
      for (const item of appeared) {
        if (item.from) {
          continue;
        }
        let best = null;

        for (const entry of vanished) {
          if (
            !entry.used &&
            test(entry, item) &&
            (!best || squareDistance(entry.sq, item.sq) < squareDistance(best.sq, item.sq))
          ) {
            best = entry;
          }
        }

        if (best) {
          best.used = true;
          item.from = best.sq;
          moved.push(item);
        }
      }
    };

    // Erst gleiche Figuren, dann Umwandlungen (Bauer und Figur derselben Farbe)
    matchPieces((from, to) => from.c === to.c);

    matchPieces(
      (from, to) =>
        from.c[0] === to.c[0] &&
        (from.c[1] === "p" || to.c[1] === "p") &&
        squareDistance(from.sq, to.sq) < 1.6,
    );

    const hasCapture = vanished.some((item) => !item.used);

    const isCastling =
      moved.length === 2 &&
      !hasCapture &&
      moved.some((item) => item.c[1] === "k") &&
      moved.some((item) => item.c[1] === "r");

    (this.chess.inCheck()
      ? sounds.check
      : hasCapture
        ? sounds.capture
        : isCastling
          ? sounds.castle
          : sounds.move)();

    // Geschlagene Figuren ausblenden
    for (const item of vanished) {
      if (item.used) {
        continue;
      }
      const ghost = el("div", { class: "pc ghost " + item.c[0] + item.c[1].toUpperCase() });
      this.sqEls[item.sq].append(ghost);
      ghost.getBoundingClientRect();
      ghost.style.opacity = 0;
      setTimeout(() => ghost.remove(), 220);
    }

    // Bewegte Figuren vom alten Feld aus herübergleiten lassen
    for (const item of appeared) {
      const movedElement = this.sqEls[item.sq].querySelector(".pc:not(.ghost)");

      if (!movedElement) {
        continue;
      }

      if (!item.from) {
        movedElement.style.transition = "none";
        movedElement.style.opacity = 0;
        movedElement.getBoundingClientRect();
        movedElement.style.transition = "opacity .18s ease-out";
        movedElement.style.opacity = "";
        setTimeout(() => {
          movedElement.style.transition = "";
        }, 220);
        continue;
      }

      if (this.dragged && this.dragged === item.sq) {
        continue;
      }
      const [x1, y1] = this.xy(item.from);
      const [x2, y2] = this.xy(item.sq);

      movedElement.style.transition = "none";
      movedElement.style.transform = `translate3d(${(x1 - x2) * 100}%,${(y1 - y2) * 100}%,0)`;
      movedElement.style.zIndex = 15;
      movedElement.getBoundingClientRect();
      movedElement.style.transition = "transform .2s cubic-bezier(.25,.8,.3,1)";
      movedElement.style.transform = "translate3d(0,0,0)";

      const clearStyles = () => {
        movedElement.style.transition = "";
        movedElement.style.transform = "";
        movedElement.style.zIndex = "";
      };

      movedElement.addEventListener("transitionend", clearStyles, { once: true });
      setTimeout(clearStyles, 260);
    }
  }

  /** Zeichnet die Pfeile: [{ uci, color }]. */
  drawArrows(arrows) {
    this.arrowSvg.replaceChildren();
    for (const arrow of arrows) {
      const [x1, y1] = this.xy(arrow.uci.slice(0, 2));
      const [x2, y2] = this.xy(arrow.uci.slice(2, 4));
      const dx = x2 - x1;
      const dy = y2 - y1;
      const length = Math.hypot(dx, dy) || 1;
      const unitX = dx / length;
      const unitY = dy / length;
      const tipX = x2 - unitX * 0.32;
      const tipY = y2 - unitY * 0.32;
      const color = arrow.color || "var(--good)";

      this.arrowSvg.append(
        svg("line", {
          x1: x1 + unitX * 0.3,
          y1: y1 + unitY * 0.3,
          x2: tipX,
          y2: tipY,
          stroke: color,
          "stroke-width": 0.17,
          "stroke-linecap": "round",
          opacity: 0.85,
        }),
        svg("polygon", {
          points: `${x2 - unitX * 0.05},${y2 - unitY * 0.05} ${tipX - unitY * 0.2},${tipY + unitX * 0.2} ${tipX + unitY * 0.2},${tipY - unitX * 0.2}`,
          fill: color,
          opacity: 0.85,
        }),
      );
    }
  }

  /** Hebt die Auswahl auf. */
  clearSel() {
    this.sel = null;
    for (const key in this.sqEls) {
      this.sqEls[key].classList.remove("selected");
      this.sqEls[key].querySelectorAll(".dot").forEach((item) => item.remove());
    }
  }

  /**
   * In welcher Stellung darf die Figur auf diesem Feld ziehen? In der aktuellen, oder in der davor (alt),
   * wenn ihre Seite gerade gezogen hat. null = gar nicht.
   */
  ctxFor(src) {
    const piece = this.chess.get(src);

    if (piece) {
      if (piece.color === this.chess.turn()) {
        return { chess: this.chess, src, alt: false };
      }
      if (!this.alt || this.alt.chess.turn() !== piece.color) {
        return null;
      }
      return { chess: this.alt.chess, src: src === this.alt.to ? this.alt.from : src, alt: true };
    }

    return null;
  }

  /** Erlaubte Züge. In der Stellung davor fehlt der Zug, der schon gespielt wurde. */
  movesOf(context) {
    let moves = context.chess.moves({ square: context.src, verbose: true });
    if (context.alt && context.src === this.alt.from) {
      moves = moves.filter((move) => move.to !== this.alt.to);
    }
    return moves;
  }

  /** Wählt eine Figur aus und zeigt ihre Zielfelder. */
  select(square) {
    this.clearSel();
    const selCtx = this.ctxFor(square);
    const moves = selCtx ? this.movesOf(selCtx) : [];

    if (moves.length) {
      this.sel = square;
      this.selCtx = selCtx;
      this.sqEls[square].classList.add("selected");
      for (const move of moves) {
        this.sqEls[move.to].append(el("div", { class: "dot" + (move.captured ? " cap" : "") }));
      }
    }
  }

  /** Führt den Zug aus, wenn er erlaubt ist, und gibt zurück, ob er es war. */
  tryMove(from, to) {
    const selCtx = this.sel === from && this.selCtx ? this.selCtx : this.ctxFor(from);
    const move = selCtx ? this.movesOf(selCtx).find((move) => move.to === to) : null;

    this.clearSel();
    if (!move) {
      return false;
    }
    const input = { from: selCtx.src, to, ...(selCtx.alt ? { alt: true } : {}) };

    if (move.promotion) {
      this.askPromotion(input, move.color);
    } else {
      this.onMove?.(input);
    }

    return true;
  }

  /** Auswahl von Dame, Turm, Läufer oder Springer bei der Umwandlung. */
  askPromotion(move, color) {
    const promo = el(
      "div",
      { class: "promo" },
      ["q", "r", "b", "n"].map((promotion) =>
        el("div", {
          class: "pc " + color + promotion.toUpperCase(),
          onclick: (event) => {
            event.stopPropagation();
            promo.remove();
            this.onMove?.({ ...move, promotion });
          },
        }),
      ),
    );

    if (this.xy(move.to)[1] > 4) {
      promo.classList.add("up");
    }
    this.sqEls[move.to].append(promo);
  }

  /** Maus oder Finger gedrückt: Figur auswählen, ziehen oder auf ein Zielfeld setzen. */
  down(event) {
    if (event.target.closest(".promo") || !this.movable || event.button > 0) {
      return;
    }
    this.el.querySelector(".promo")?.remove();
    const squareElement = event.target.closest(".sq");

    if (!squareElement) {
      return;
    }
    const square = squareElement.dataset.sq;
    const piece = this.chess.get(square);

    if (this.sel && this.sel !== square && this.tryMove(this.sel, square)) {
      return;
    }
    if (!piece || !this.ctxFor(square)) {
      return this.clearSel();
    }
    this.select(square);
    if (!this.sel) {
      return;
    }
    const pieceElement = squareElement.querySelector(".pc");
    const rect = this.el.getBoundingClientRect();
    const squareSize = rect.width / 8;
    let isDragging = false;

    /** Ab 4 Pixeln Bewegung gilt es als Ziehen, sonst als Klick. */
    const onPointerMove = (moveEvent) => {
      const dx = moveEvent.clientX - event.clientX;
      const dy = moveEvent.clientY - event.clientY;

      if (!(!isDragging && Math.hypot(dx, dy) < 4)) {
        isDragging = true;
        pieceElement.classList.add("drag");
        pieceElement.style.transform = `translate(${dx}px,${dy}px) scale(1.1)`;
      }
    };

    /** Losgelassen: Zielfeld ausrechnen und den Zug versuchen. */
    const onPointerUp = (upEvent) => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      pieceElement.classList.remove("drag");
      pieceElement.style.transform = "";
      if (!isDragging) {
        return;
      }
      const column = Math.floor((upEvent.clientX - rect.left) / squareSize);
      const row = Math.floor((upEvent.clientY - rect.top) / squareSize);

      if (column < 0 || column > 7 || row < 0 || row > 7) {
        return;
      }
      const fileIndex = this.orientation === "w" ? column : 7 - column;
      const rankIndex = this.orientation === "w" ? 7 - row : row;
      const dragged = FILES[fileIndex] + (rankIndex + 1);

      if (dragged !== square) {
        this.dragged = dragged;
        this.tryMove(square, dragged);
        setTimeout(() => {
          this.dragged = null;
        }, 0);
      }
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    event.preventDefault();
  }
}
