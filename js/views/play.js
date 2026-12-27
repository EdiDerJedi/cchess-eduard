// play.js
//
// Seite „Spielen“: eine ganze Partie gegen Stockfish.
// Ohne laufende Partie zeigt sie die Auswahl von Stufe und Farbe, sonst das Brett.
// Die Partie steht in store.play und wird nach jedem Zug gespeichert, sie übersteht also auch ein Neuladen.

import { Chess } from "../vendor/chess.js";
import { el } from "../core/dom.js";
import { t } from "../core/i18n.js";
import { HINT_KEY, onKeys } from "../core/shortcuts.js";
import { sounds } from "../core/sounds.js";
import { sleep } from "../core/util.js";
import { figurine, parseUci, PIECE_VALUE } from "../analysis/notation.js";
import { Engine, trainerEngine } from "../engine/engine.js";
import { store } from "../store/state.js";
import { savePlay } from "../store/progress.js";
import { Board } from "../components/board.js";
import { LEVELS, levelMove } from "../training/play-levels.js";

/** So lange dauert ein Zug von Stockfish mindestens, sonst wirkt er gehetzt. */
const MIN_REPLY_MS = 600;

const DEFAULTS = { level: 800, side: "w" };

const SIDES = [
  ["w", t("Weiß"), ["wK"]],
  ["b", t("Schwarz"), ["bK"]],
  ["random", t("Zufall"), ["wK", "bK"]],
];

/** Zeichnet die Auswahl oder die Partie. */
export function render(page, rerender) {
  return store.play?.active ? renderGame(page, rerender) : renderSetup(page, rerender);
}

/** Auswahl von Stufe und Farbe. */
function renderSetup(page, rerender) {
  const choice = {
    level: store.play?.level ?? DEFAULTS.level,
    side: store.play?.side ?? DEFAULTS.side,
  };
  let index = Math.max(
    0,
    LEVELS.findIndex((level) => level.elo === choice.level),
  );

  const number = el("span", { class: "play-elo" });
  const name = el("b");
  const range = el("input", {
    type: "range",
    min: 0,
    max: LEVELS.length - 1,
    step: 1,
    "aria-label": t("Stufe"),
    oninput: () => showLevel(+range.value),
  });

  const position = (i) => i / (LEVELS.length - 1);
  const labels = LEVELS.map((level, i) =>
    el("button", { style: { "--at": position(i) }, tabindex: -1, onclick: () => showLevel(i) }, level.elo),
  );
  const slider = el("div", { class: "play-slider" }, range, labels);

  /** Zeigt die gewählte Stufe an. */
  function showLevel(newIndex) {
    index = newIndex;
    const level = LEVELS[index];
    range.value = index;
    range.setAttribute("aria-valuetext", `${level.elo}, ${level.name}`);
    slider.style.setProperty("--value", position(index));
    number.textContent = level.elo;
    name.textContent = level.name;
    labels.forEach((label, i) => {
      label.classList.toggle("on", i === index);
      label.classList.toggle("below", i < index);
    });
  }

  const sideButtons = SIDES.map(([side, label, pieces]) =>
    el(
      "button",
      { "aria-pressed": String(side === choice.side), onclick: () => chooseSide(side) },
      el(
        "span",
        { class: "play-king" + (pieces.length > 1 ? " both" : ""), "data-side": side },
        pieces.map((piece) => el("i", { class: "pc " + piece })),
      ),
      label,
    ),
  );

  /** Merkt sich die Farbe. */
  function chooseSide(side) {
    choice.side = side;
    sideButtons.forEach((button, i) => button.setAttribute("aria-pressed", String(SIDES[i][0] === side)));
  }

  /** Legt eine neue Partie an. */
  async function start() {
    const { side } = choice;
    const color = side === "random" ? (Math.random() < 0.5 ? "w" : "b") : side;
    await savePlay({ active: true, level: LEVELS[index].elo, side, color, moves: [], resigned: false });
    rerender();
  }

  showLevel(index);

  page.append(
    el("div", { class: "head" }, el("h1", null, t("Gegen Stockfish spielen"))),
    el(
      "div",
      { class: "card play-level" },
      el(
        "div",
        { class: "play-level-head" },
        number,
        el("div", null, name, el("div", { class: "muted" }, t("Regler ziehen oder Stufe anklicken"))),
      ),
      slider,
    ),
    el(
      "div",
      { class: "card play-options" },
      el("b", null, t("Du spielst")),
      el("div", { class: "play-sides" }, sideButtons),
      el("button", { class: "btn big-btn", onclick: start }, t("Partie starten")),
    ),
  );
}

/** Ergebnis der Partie als { cls, title, text }, null solange sie läuft. */
function resultOf(chess, play) {
  if (play.resigned) {
    return { cls: "bad", title: t("Aufgegeben"), text: t("Stockfish gewinnt.") };
  }
  if (chess.isCheckmate()) {
    return chess.turn() === play.color
      ? { cls: "bad", title: t("Schachmatt"), text: t("Stockfish gewinnt.") }
      : { cls: "ok", title: t("Schachmatt!"), text: t("Du hast gewonnen.") };
  }
  if (chess.isStalemate()) {
    return {
      cls: "",
      title: t("Remis durch Patt"),
      text: t("Wer am Zug ist, hat keinen erlaubten Zug mehr."),
    };
  }
  if (chess.isThreefoldRepetition()) {
    return { cls: "", title: t("Remis"), text: t("Dreimal dieselbe Stellung.") };
  }
  if (chess.isInsufficientMaterial()) {
    return { cls: "", title: t("Remis"), text: t("Mit diesen Figuren kann keiner mehr mattsetzen.") };
  }
  if (chess.isDraw()) {
    return {
      cls: "",
      title: t("Remis"),
      text: t("50 Züge lang wurde nichts geschlagen und kein Bauer gezogen."),
    };
  }
  return null;
}

/** Geschlagene Figuren einer Farbe, die wertvollsten zuerst. */
const capturedPieces = (history, color) =>
  history
    .filter((move) => move.captured && move.color !== color)
    .map((move) => move.captured)
    .sort((a, b) => PIECE_VALUE[b] - PIECE_VALUE[a]);

/** Materialvorsprung von Weiß in Bauern. */
function whiteLead(chess) {
  let lead = 0;
  for (const piece of chess.board().flat()) {
    if (piece) {
      lead += (piece.color === "w" ? 1 : -1) * PIECE_VALUE[piece.type];
    }
  }
  return lead;
}

/** Die laufende oder gerade beendete Partie. */
function renderGame(page, rerender) {
  const play = store.play;
  const me = play.color;
  const opponent = me === "w" ? "b" : "w";
  const level = LEVELS.find((item) => item.elo === play.level) ?? LEVELS[0];
  const chess = new Chess();

  for (const uci of play.moves) {
    chess.move(parseUci(uci));
  }

  // Die gebremsten Stufen laufen immer mit Lite, damit sie auf jedem Rechner gleich stark sind
  const engine = new Engine({ onlyLite: !!(level.spread || level.limited) });

  // viewed: angesehener Halbzug (null: aktuelle Stellung), asking: Rückfrage bei „resign“ oder „new“,
  // turnId: wird bei jeder Änderung erhöht, damit veraltete Antworten von Stockfish verfallen
  const state = { hinting: false, hint: null, viewed: null, asking: null, error: "" };
  let turnId = 0;
  let isStopped = false;

  const boardBox = el("div", { class: "board-wrap" });
  const board = new Board(boardBox, { orientation: me, onMove });
  const opponentStrip = el("div", { class: "pstrip" });
  const myStrip = el("div", { class: "pstrip" });
  const statusCard = el("div", { class: "card play-status", "aria-live": "polite" });
  const moveList = el("div", { class: "moves" });
  const buttons = el("div", { class: "play-buttons" });

  page.append(
    el(
      "div",
      { class: "review play-game" },
      el("div", { class: "board-col" }, opponentStrip, el("div", { class: "board-row" }, boardBox), myStrip),
      el("div", { class: "side-col" }, statusCard, el("div", { class: "card pad0" }, moveList), buttons),
    ),
  );

  /** Name, Stufe und geschlagene Figuren über und unter dem Brett. */
  function drawStrip(strip, color, name, note, history, lead) {
    const captured = capturedPieces(history, color === "w" ? "b" : "w");
    strip.replaceChildren(
      el("span", { class: "avatar " + color }, name[0]),
      el("b", null, name),
      el("span", { class: "muted" }, note),
      el(
        "span",
        { class: "play-captured" },
        captured.map((type) => el("i", { class: `pc ${color === "w" ? "b" : "w"}${type.toUpperCase()}` })),
        lead > 0 ? el("b", { class: "muted" }, "+" + lead) : null,
      ),
    );
  }

  /** Zeichnet alles neu. quiet = ohne Bewegung und Ton. */
  function draw(quiet) {
    const history = chess.history({ verbose: true });
    const result = resultOf(chess, play);
    const isLive = state.viewed == null;
    const myTurn = !result && chess.turn() === me;
    const shown = isLive ? history.length : state.viewed;
    const lastMove = history[shown - 1];
    const fen = lastMove ? lastMove.after : new Chess().fen();
    const shownHistory = history.slice(0, shown);

    board.set(fen, {
      lastMove: lastMove ? lastMove.from + lastMove.to : null,
      movable: isLive && myTurn && !state.hinting,
      arrows: isLive && myTurn && state.hint ? [{ uci: state.hint }] : [],
      quiet,
    });

    const lead = whiteLead(new Chess(fen)) * (me === "w" ? 1 : -1);
    drawStrip(opponentStrip, opponent, t("Stockfish"), t("Stufe ") + level.elo, shownHistory, -lead);
    drawStrip(myStrip, me, t("Du"), "", shownHistory, lead);

    const title = result
      ? result.title
      : state.error
        ? t("Stockfish antwortet nicht")
        : myTurn
          ? t("Du bist am Zug")
          : t("Stockfish überlegt …");

    statusCard.className = "card play-status " + (result?.cls ?? "");
    statusCard.replaceChildren(
      ...[
        el("h2", null, title),
        result ? el("p", null, result.text) : null,
        !result && state.error
          ? el("button", { class: "link", onclick: reply }, t("Noch einmal versuchen"))
          : null,
        isLive
          ? null
          : el(
              "button",
              { class: "link", onclick: () => view(null) },
              t("Du siehst eine frühere Stellung. Zurück zur aktuellen"),
            ),
      ].filter(Boolean),
    );

    drawMoves(history, shown);

    const ask = (key, label, question, action) =>
      el(
        "button",
        {
          class: "btn ghost" + (state.asking === key ? " sure" : ""),
          onclick: () => {
            if (state.asking === key) {
              action();
            } else {
              state.asking = key;
              draw(true);
            }
          },
        },
        state.asking === key ? question : label,
      );

    const canTakeBack = history.some((move) => move.color === me) && !state.hinting && (result || myTurn);

    buttons.replaceChildren(
      el(
        "button",
        {
          class: "btn ghost",
          ...HINT_KEY,
          disabled: !myTurn || !isLive || state.hinting || !!state.hint,
          onclick: giveHint,
        },
        state.hinting ? t("Sucht …") : t("Hinweis geben"),
      ),
      el("button", { class: "btn ghost", disabled: !canTakeBack, onclick: takeBack }, t("↩ Zug zurück")),
      result || !history.length
        ? el("button", { class: "btn ghost", disabled: true }, t("Aufgeben"))
        : ask("resign", t("Aufgeben"), t("Wirklich aufgeben?"), resign),
      result || !history.length
        ? el("button", { class: "btn" + (result ? "" : " ghost"), onclick: newGame }, t("Neue Partie"))
        : ask("new", t("Neue Partie"), t("Diese abbrechen?"), newGame),
    );
  }

  /** Zugliste. Ein Klick zeigt die Stellung nach diesem Zug. */
  function drawMoves(history, shown) {
    const cell = (ply) =>
      history[ply - 1]
        ? el(
            "span",
            { class: "mv" + (ply === shown ? " cur" : ""), onclick: () => view(ply) },
            figurine(history[ply - 1].san),
          )
        : el("span");

    const rows = [];
    for (let ply = 1; ply <= history.length; ply += 2) {
      rows.push(
        el(
          "div",
          { class: "mrow" },
          el("span", { class: "no" }, (ply + 1) / 2 + "."),
          cell(ply),
          cell(ply + 1),
        ),
      );
    }

    moveList.replaceChildren(
      ...(rows.length ? rows : [el("div", { class: "muted play-empty" }, t("Noch keine Züge"))]),
    );

    // Nur die Liste rollen, nicht die ganze Seite
    const current = moveList.querySelector(".cur")?.parentElement;
    if (current) {
      const top = current.offsetTop - moveList.offsetTop;
      if (
        top < moveList.scrollTop ||
        top + current.offsetHeight > moveList.scrollTop + moveList.clientHeight
      ) {
        moveList.scrollTop = top - moveList.clientHeight + current.offsetHeight + 10;
      }
    }
  }

  /** Zeigt eine frühere Stellung, null zeigt wieder die aktuelle. */
  function view(ply) {
    state.viewed = ply === chess.history().length ? null : ply;
    draw(true);
  }

  /** Nach jeder Änderung: speichern und veraltete Antworten verwerfen. */
  function changed() {
    turnId++;
    state.hint = null;
    state.hinting = false;
    state.viewed = null;
    state.asking = null;
    state.error = "";
    savePlay(play).catch((error) => console.warn("Partie nicht gespeichert:", error));
  }

  /** Führt einen Zug aus und zeigt ihn. */
  function playMove(move) {
    const played = chess.move(move);
    play.moves.push(played.lan);
    changed();
    draw();

    const result = resultOf(chess, play);
    if (result) {
      setTimeout(() => !isStopped && (result.cls === "bad" ? sounds.bad() : sounds.done()), 250);
    }
    return result;
  }

  /** Eigener Zug auf dem Brett. */
  function onMove({ from, to, promotion }) {
    if (!playMove({ from, to, promotion })) {
      reply();
    }
  }

  /** Stockfish zieht. */
  async function reply() {
    const id = turnId;
    state.error = "";
    draw(true);

    try {
      const [uci] = await Promise.all([levelMove(engine, level, play.moves), sleep(MIN_REPLY_MS)]);
      if (!isStopped && id === turnId) {
        playMove(parseUci(uci));
      }
    } catch (error) {
      if (!isStopped && id === turnId) {
        console.warn("Partie gegen Stockfish:", error);
        state.error = String(error.message || error);
        draw(true);
      }
    }
  }

  /** Zeigt den besten Zug als Pfeil. Dafür rechnet Stockfish ungebremst. */
  async function giveHint() {
    const id = turnId;
    state.hinting = true;
    draw(true);
    let best = null;

    try {
      best = (await trainerEngine().evaluate(chess.fen(), Math.max(12, store.settings.depth))).best;
    } catch (error) {
      console.warn("Hinweis:", error);
    }

    if (!isStopped && id === turnId) {
      state.hinting = false;
      state.hint = best;
      draw(true);
    }
  }

  /** Nimmt den letzten eigenen Zug und die Antwort darauf zurück. */
  function takeBack() {
    if (play.resigned) {
      play.resigned = false;
      changed();
      draw(true);
      if (chess.turn() !== me) {
        reply();
      }
      return;
    }

    do {
      chess.undo();
      play.moves.pop();
    } while (chess.turn() !== me);
    changed();
    draw(true);
  }

  function resign() {
    play.resigned = true;
    changed();
    draw(true);
    sounds.bad();
  }

  /** Zurück zur Auswahl. Stufe und Farbe bleiben gemerkt. */
  async function newGame() {
    turnId++;
    await savePlay({ active: false, level: play.level, side: play.side });
    rerender();
  }

  /** Pfeiltasten, Pos1 und Ende blättern durch die Züge, Esc zeigt wieder die aktuelle Stellung. */
  const offKeys = onKeys((event) => {
    const last = chess.history().length;
    const shown = state.viewed ?? last;
    const target = { ArrowLeft: shown - 1, ArrowRight: shown + 1, Home: 0, End: last, Escape: last }[
      event.key
    ];

    if (target != null) {
      event.preventDefault();
      if (target !== shown && target >= 0 && target <= last) {
        view(target);
      }
    }
  });

  draw(true);
  if (!resultOf(chess, play) && chess.turn() !== me) {
    reply();
  }

  return () => {
    offKeys();
    isStopped = true;
    engine.destroy();
  };
}
