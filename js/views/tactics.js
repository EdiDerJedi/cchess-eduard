// tactics.js
//
// Unterseite „Puzzles“: Aufgaben aus der Lichess-Sammlung.

import { Chess } from "../vendor/chess.js";
import { el } from "../core/dom.js";
import { fmtPercent } from "../core/util.js";
import { sounds } from "../core/sounds.js";
import { figurine, lineText, parseUci, PIECE_NAME } from "../analysis/notation.js";
import { Board } from "../components/board.js";
import { createExplorer } from "../components/explorer.js";
import { explainSolution } from "../explain/explain.js";
import {
  duePuzzles,
  pickPuzzle,
  puzzleById,
  recordPuzzle,
  tacticsState,
  themeById,
  themeByKey,
  themeReason,
  THEMES,
  weightedThemes,
} from "../training/tactics.js";
import { logTraining } from "../training/daily-plan.js";
import { turnHead } from "../components/mascot.js";
import { more } from "../components/more.js";
import { factLine } from "../components/facts.js";

const view = { theme: "", cur: null, more: false };

/** Seite „Puzzles“: Aufgabe, Zahlen und Themen. */
export function renderTactics(page, rerender, query) {
  // Thema oder ein bestimmtes Puzzle aus der Adresse übernehmen
  if (query.thema != null) {
    const thema = query.thema && themeById(query.thema);
    if ((thema?.id || "") !== view.theme) {
      view.cur = null;
    }
    view.theme = thema?.id || "";
    history.replaceState(null, "", "#/training/puzzles");
  }

  if (query.p && puzzleById(query.p)) {
    view.cur = { p: puzzleById(query.p), theme: null, repeat: !!tacticsState().done[query.p] };
    history.replaceState(null, "", "#/training/puzzles");
  }

  const theme = view.theme ? themeById(view.theme) : null;

  const select = el(
    "select",
    {
      onchange: (event) => {
        view.theme = event.target.value;
        view.cur = null;
        rerender();
      },
    },
    el("option", { value: "", selected: !theme }, "Gemischt nach deinen Schwächen"),
    THEMES.map((item) => el("option", { value: item.id, selected: theme?.id === item.id }, item.name)),
  );

  page.append(el("div", { class: "head" }, el("h1", null, "Puzzles"), select));

  const tacBody = el("div", { class: "tac-body" });
  const facts = el("div");
  const body = el("div");

  page.append(tacBody, facts, body);

  /** Wertung und Zähler unter dem Brett. */
  function drawFacts() {
    const progress = tacticsState();
    const ratingBefore = progress.hist.filter((day) => day[0] !== progress.day.d).at(-1)?.[1];
    const ratingChange = ratingBefore != null && progress.day.n ? progress.r - ratingBefore : 0;

    facts.replaceChildren(
      factLine(
        [
          "Puzzle-Wertung" +
            (ratingChange ? ` (${ratingChange > 0 ? "+" : "−"}${Math.abs(ratingChange)} heute)` : ""),
          progress.r,
        ],
        ["heute gelöst", `${progress.day.ok} von ${progress.day.n}`],
        ["zum Wiederholen", duePuzzles().length],
        ["insgesamt gelöst", progress.n ? fmtPercent((100 * progress.ok) / progress.n) : "–"],
      ),
    );
  }

  /** Tabelle der Themen, die wichtigsten zuerst. */
  function drawThemes() {
    const progress = tacticsState();
    const themes = weightedThemes();
    const shownThemes = view.more ? themes : themes.slice(0, 6);

    body.replaceChildren(
      el("h2", null, "Deine Themen"),
      el(
        "div",
        { class: "card pad0" },
        el(
          "table",
          { class: "tbl tac-themes" },
          el(
            "thead",
            null,
            el(
              "tr",
              null,
              el("th", null, "Thema"),
              el("th", { class: "hide-s" }, "Warum es dir hilft"),
              el("th", null, "Gelöst"),
              el("th"),
            ),
          ),
          el(
            "tbody",
            null,
            shownThemes.map((theme) => {
              const [solved, played] = progress.th[theme.k] || [0, 0];
              return el(
                "tr",
                null,
                el("td", null, el("b", null, theme.name), el("div", { class: "muted small" }, theme.desc)),
                el("td", { class: "hide-s muted small" }, themeReason(theme) || "Gehört zum Grundwissen."),
                el(
                  "td",
                  null,
                  played
                    ? el(
                        "div",
                        { class: "wrcell" },
                        el("b", null, fmtPercent((100 * solved) / played)),
                        el(
                          "div",
                          { class: "bar" },
                          el("i", { class: "w", style: { width: (100 * solved) / played + "%" } }),
                        ),
                      )
                    : el("span", { class: "muted" }, "noch keine"),
                ),
                el(
                  "td",
                  { class: "r" },
                  el(
                    "button",
                    {
                      class: "btn ghost",
                      onclick: () => {
                        view.theme = theme.id;
                        view.cur = null;
                        rerender();
                        document.querySelector("#main").scrollTop = 0;
                      },
                    },
                    "Üben",
                  ),
                ),
              );
            }),
          ),
        ),
      ),
      el(
        "button",
        {
          class: "link",
          onclick: () => {
            view.more = !view.more;
            drawThemes();
          },
        },
        view.more ? "Weniger zeigen" : "Alle Themen zeigen",
      ),
    );
  }

  if (!view.cur) {
    view.cur = pickPuzzle(theme);
  }

  if (!view.cur) {
    tacBody.append(el("div", { class: "card center" }, el("h2", null, "Keine Puzzles gefunden")));
    drawFacts();
    return;
  }

  drawFacts();
  drawThemes();

  return renderPuzzle(tacBody, view.cur, {
    onDone: () => {
      drawFacts();
      drawThemes();
    },
    next: () => {
      view.cur = pickPuzzle(theme, view.cur?.p.id);
      rerender();
    },
  });
}

/**
 * Ein Puzzle. positions[0] ist die Stellung vor dem ersten Zug des Gegners.
 * state.phase: intro (Gegner zieht), solve, reply (Gegner antwortet), wait (falscher Zug) oder done.
 */
function renderPuzzle(container, current, { onDone, next }) {
  const { p: puzzle, repeat } = current;
  const positions = [{ fen: puzzle.fen }];

  {
    const chess = new Chess(puzzle.fen);
    for (const move of puzzle.moves) {
      const played = chess.move(parseUci(move));
      positions.push({ fen: chess.fen(), uci: move, san: played.san, mv: played });
    }
  }

  const color = positions[1].fen.split(" ")[1];
  const state = { phase: "intro", idx: 1, hints: 0, wrong: 0, revealed: false, msg: null, view: 0, diff: 0 };
  let isClosed = false;
  let timer = null;
  const boardBox = el("div", { class: "board-wrap" });
  const sideColumn = el("div", { class: "side-col" });
  const board = new Board(boardBox, { orientation: color, onMove });
  const explorer = createExplorer({ board, backLabel: "Zurück zur Lösung", onExit: () => draw() });

  container.append(
    el(
      "div",
      { class: "review" },
      el("div", { class: "board-col" }, el("div", { class: "board-row" }, boardBox)),
      sideColumn,
    ),
  );

  /** Zeichnet Brett und Text. */
  function draw() {
    if (state.phase === "done") {
      if (!explorer.active) {
        const position = positions[state.view];
        const nextPosition = positions[state.view + 1];

        board.set(position.fen, {
          lastMove: position.uci,
          movable: true,
          arrows: nextPosition && state.view % 2 === 1 ? [{ uci: nextPosition.uci }] : [],
        });
      }
    } else {
      const position = positions[state.idx];
      const move = puzzle.moves[state.idx];
      const marks = {};
      if (state.hints >= 1) {
        marks[move.slice(0, 2)] = "hint";
      }
      if (state.hints >= 2) {
        marks[move.slice(2, 4)] = "hint2";
      }

      board.set(position.fen, {
        lastMove: position.uci,
        movable: state.phase === "solve",
        marks: state.phase === "solve" ? marks : {},
      });
    }
    drawPanel();
  }

  /** Zeichnet nur den Text rechts. */
  function drawPanel() {
    sideColumn.replaceChildren();

    if (state.phase !== "done") {
      const move = puzzle.moves[state.idx];
      const mover = move && new Chess(positions[state.idx].fen).get(move.slice(0, 2));
      const isWaiting = state.phase !== "solve";

      sideColumn.append(
        el(
          "div",
          { class: "card" },
          turnHead(
            color,
            `${color === "w" ? "Weiß" : "Schwarz"} am Zug`,
            state.idx > 1 ? "Und wie geht es weiter?" : "Finde den besten Zug.",
            state.msg?.cls === "bad" ? "oh" : isWaiting ? "denkt" : "froh",
          ),
          view.theme
            ? el("div", { class: "msg info" }, `${themeById(view.theme).name}: ${themeById(view.theme).desc}`)
            : null,
          repeat
            ? el(
                "p",
                { class: "muted small" },
                "Wiederholung: Dieses Puzzle hat beim letzten Mal nicht ohne Hilfe geklappt.",
              )
            : null,
          state.msg ? el("div", { class: "msg " + state.msg.cls }, state.msg.text) : null,
          state.hints === 1
            ? el(
                "div",
                { class: "msg hintmsg" },
                `Hinweis: Zieh mit ${mover ? (mover.type === "q" ? "der Dame" : mover.type === "p" ? "dem Bauern" : "dem " + PIECE_NAME[mover.type]) : "der markierten Figur"} (markiert).`,
              )
            : null,
          state.hints >= 2
            ? el("div", { class: "msg hintmsg" }, "Hinweis: Figur und Zielfeld sind markiert.")
            : null,
          el(
            "div",
            { class: "row puzzle-btns" },
            el(
              "button",
              {
                class: "btn ghost",
                disabled: state.hints >= 2 || isWaiting,
                onclick: () => {
                  state.hints++;
                  state.helped = true;
                  state.msg = null;
                  draw();
                },
              },
              state.hints === 0 ? "Hinweis geben" : "Noch ein Hinweis",
            ),
            el(
              "button",
              {
                class: "btn ghost",
                disabled: isWaiting,
                onclick: () => {
                  state.revealed = true;
                  finish();
                },
              },
              "Lösen",
            ),
          ),
          el(
            "p",
            { class: "muted small" },
            puzzle.moves.length > 2
              ? `Die Lösung hat ${puzzle.moves.length / 2} Züge.`
              : "Die Lösung ist ein einziger Zug.",
          ),
        ),
      );

      return;
    }

    const clean = isClean();

    const heading = clean
      ? ["✓ Richtig!", "ok"]
      : state.revealed
        ? ["Aufgelöst", "bad"]
        : ["Gelöst, mit Hilfe", "warn"];

    const themes = [...puzzle.k].map(themeByKey).filter(Boolean);
    const theme =
      (current.theme && weightedThemes().find((theme) => theme.k === current.theme.k)) ||
      weightedThemes().find((theme) => puzzle.k.includes(theme.k));
    const reason = theme ? themeReason(theme) : "";

    sideColumn.append(
      explorer.el,
      el(
        "div",
        { class: "card result " + heading[1] },
        el(
          "div",
          { class: "res-head" },
          el("h2", null, heading[0]),
          el("button", { class: "btn", id: "tac-next", onclick: next }, "Nächstes Puzzle ▸"),
        ),
        el(
          "div",
          { class: "mist-head" },
          themes.map((theme) => el("span", { class: "themetag" }, theme.name)),
          el(
            "span",
            { class: "muted small" },
            repeat
              ? "Wiederholung, ohne Wertung"
              : `Wertung ${tacticsState().r} (${state.diff >= 0 ? "+" : "−"}${Math.abs(state.diff)}) · Puzzle ${puzzle.r}`,
          ),
        ),
        el("p", null, state.why.join(" ")),
        el(
          "div",
          { class: "line" },
          el("span", { class: "muted small" }, "Lösung: "),
          lineText(positions[1].fen, puzzle.moves.slice(1), 10),
        ),
        more(
          "zugfolge",
          "Zugfolge durchspielen",
          el(
            "div",
            { class: "nav" },
            el("button", { disabled: state.view === 0, onclick: () => step(-1) }, "◀"),
            el("button", { disabled: state.view >= positions.length - 1, onclick: () => step(1) }, "▶"),
          ),
          el(
            "p",
            { class: "muted small" },
            "Du kannst auch selbst weiterspielen: Zieh auf dem Brett für beide Seiten und Stockfish bewertet jede Stellung.",
          ),
        ),
        reason && !view.theme ? el("p", { class: "muted small" }, `Warum dieses Thema? ${reason}`) : null,
        el(
          "p",
          { class: "muted small" },
          clean ? "" : "Das Puzzle kommt morgen wieder. ",
          el(
            "a",
            {
              class: "link inline",
              href: `https://lichess.org/training/${puzzle.id}`,
              target: "_blank",
              rel: "noopener",
            },
            "Auf Lichess ansehen",
          ),
        ),
      ),
    );
  }

  const isClean = () => !state.wrong && !state.revealed && !state.helped;

  const step = (delta) => {
    explorer.exit(true);
    state.view = Math.max(0, Math.min(positions.length - 1, state.view + delta));
    draw();
  };

  /** Wertet das Puzzle und zeigt die Lösung. */
  async function finish() {
    state.phase = "done";
    state.view = state.revealed ? 1 : positions.length - 1;
    state.msg = null;

    try {
      state.why = explainSolution(positions[1].fen, puzzle.moves.slice(1), positions[1].mv);
    } catch (error) {
      console.warn(error);
      state.why = [];
    }

    const solved = isClean();

    state.diff = await recordPuzzle(puzzle, solved, repeat);

    if (!state.revealed) {
      for (const key of puzzle.k) {
        await logTraining("lichess", key, false);
      }
      await logTraining("lichess");
    }

    if (!isClosed) {
      if (!state.revealed) {
        setTimeout(sounds.good, 120);
      }
      draw();
      onDone();
    }
  }

  /** Richtiger Zug: Der Gegner antwortet, dann geht es weiter. */
  function advance() {
    state.idx++;
    state.hints = 0;
    state.msg = null;
    if (state.idx >= puzzle.moves.length) {
      return finish();
    }
    state.phase = "reply";
    state.msg = { cls: "ok", text: "Richtig, weiter!" };
    draw();

    timer = setTimeout(() => {
      if (!isClosed) {
        state.idx++;
        state.phase = "solve";
        draw();
      }
    }, 650);
  }

  /** Prüft den Zug. Jedes Matt zählt als richtig. */
  function onMove(move) {
    if (state.phase === "done") {
      if (explorer.active) {
        return explorer.push(move);
      }
      const position = positions[state.view];
      return explorer.start(position.fen, { last: position.uci, move });
    }

    if (state.phase !== "solve") {
      return;
    }
    const expected = puzzle.moves[state.idx];
    const chess = new Chess(positions[state.idx].fen);
    let played;

    try {
      played = chess.move(move);
    } catch {
      return;
    }

    const uci = played.from + played.to + (played.promotion || "");

    if (uci === expected) {
      return advance();
    }

    if (chess.isCheckmate()) {
      positions.length = state.idx + 1;
      positions.push({ fen: chess.fen(), uci, san: played.san, mv: played });
      state.idx++;
      return finish();
    }

    state.wrong++;
    sounds.bad();
    state.phase = "wait";
    state.msg = { cls: "bad", text: `${figurine(played.san)} ist nicht die Lösung. Versuch es noch einmal.` };
    board.set(chess.fen(), { lastMove: uci });
    drawPanel();

    timer = setTimeout(() => {
      if (!isClosed) {
        state.phase = "solve";
        draw();
      }
    }, 750);
  }

  /** Enter oder Leertaste: nächstes Puzzle. Pfeiltasten: Lösung durchgehen. */
  const onKey = (event) => {
    if (state.phase === "done" && !/INPUT|SELECT/.test(event.target.tagName)) {
      if (explorer.active) {
        if (event.key === "ArrowLeft") {
          explorer.back();
        } else if (event.key === "Escape") {
          explorer.exit();
        }
        return;
      }
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        next();
      } else if (event.key === "ArrowRight") {
        step(1);
      } else if (event.key === "ArrowLeft") {
        step(-1);
      }
    }
  };

  window.addEventListener("keydown", onKey);
  window.__zug = () => (state.phase === "solve" ? puzzle.moves[state.idx] : null);
  board.set(puzzle.fen, {});
  drawPanel();

  timer = setTimeout(() => {
    if (!isClosed) {
      state.phase = "solve";
      draw();
    }
  }, 500);

  return () => {
    isClosed = true;
    clearTimeout(timer);
    explorer.exit(true);
    window.removeEventListener("keydown", onKey);
  };
}
