// missed-wins.js
//
// Unterseite „Verpasste Siege“: Gewinnstellungen gegen Stockfish zu Ende spielen.

import { el } from "../core/dom.js";
import { fmtDate, TIME_CLASSES } from "../core/util.js";
import { figurine, winPercent } from "../analysis/notation.js";
import { store } from "../store/state.js";
import { REASON_LABELS } from "../stats/summary.js";
import { Board } from "../components/board.js";
import { createEngineTrainer, formatEvalFor } from "../components/engine-trainer.js";
import { missedWins, saveWinProgress, winningPosition, winProgress } from "../training/missed-wins.js";
import { logTraining } from "../training/daily-plan.js";
import { turnHead } from "../components/mascot.js";
import { factLine } from "../components/facts.js";

/** Liste der verpassten Siege. */
export function renderList(page, rerender) {
  const wins = missedWins();
  const openGames = wins.filter((win) => !winProgress(win.id).won);

  page.append(
    el(
      "div",
      { class: "head" },
      el(
        "div",
        null,
        el("h1", null, "Verpasste Siege"),
        el(
          "div",
          { class: "muted" },
          "Partien, in denen du klar auf Gewinn standest und nicht gewonnen hast. Spiel sie gegen Stockfish zu Ende.",
        ),
      ),
      openGames.length
        ? el(
            "a",
            { class: "btn", href: "#/training/siege/" + encodeURIComponent(openGames[0].id) },
            "Nächste Stellung spielen ▸",
          )
        : null,
    ),
  );

  if (!wins.length) {
    page.append(
      el(
        "div",
        { class: "card center" },
        el("h2", null, "Noch nichts gefunden"),
        el(
          "p",
          { class: "muted" },
          "Sobald Stockfish Partien findet, in denen du einen Gewinn verschenkt hast, erscheinen sie hier.",
        ),
      ),
    );
    return;
  }

  page.append(
    factLine(["noch offen", openGames.length], ["nachträglich gewonnen", wins.length - openGames.length]),
  );

  const cards = wins
    .slice(0, 60)
    .map((win) => ({ g: win, s: winningPosition(win, store.analysis.get(win.id)) }))
    .filter((item) => item.s);

  page.append(
    el(
      "div",
      { class: "course-grid" },
      cards.map(({ g: game, s: analysis }) => {
        const miniBoard = el("div", { class: "mini" });
        new Board(miniBoard, { orientation: game.color }).set(analysis.fen, {});
        const progress = winProgress(game.id);

        return el(
          "a",
          { class: "card course", href: "#/training/siege/" + encodeURIComponent(game.id) },
          miniBoard,
          el(
            "div",
            { class: "course-body" },
            el(
              "div",
              { class: "course-side" },
              el("span", { class: "colorpip " + game.color }),
              `${fmtDate(game.end)} · ${TIME_CLASSES[game.tc] || game.tc}`,
            ),
            el("h3", null, "Gegen " + game.opp),
            el(
              "div",
              { class: "muted small" },
              `Zug ${Math.floor(analysis.ply / 2) + 1} · du standest bei ${formatEvalFor(analysis.ev, game.color)}`,
            ),
            el(
              "div",
              { class: "small" },
              "Ausgang der Partie: ",
              el(
                "b",
                { class: game.result === "loss" ? "down" : "" },
                game.result === "loss" ? "verloren" : "remis",
              ),
              ` (${REASON_LABELS[game.reason] || game.reason})`,
            ),
            el(
              "div",
              null,
              progress.won
                ? el("span", { class: "lstat ok" }, progress.clean ? "✓ Gewonnen, ohne Hilfe" : "✓ Gewonnen")
                : progress.tries
                  ? el("span", { class: "lstat due" }, "Versucht, noch offen")
                  : el("span", { class: "lstat new" }, "Offen"),
            ),
          ),
        );
      }),
    ),
  );
}

/** Eine Gewinnstellung gegen Stockfish zu Ende spielen. */
export function renderTrainer(page, rerender, id) {
  const game = store.byId.get(decodeURIComponent(id || ""));
  const analysis = game && store.analysis.get(game.id);
  const position = game && analysis && !analysis.skipped ? winningPosition(game, analysis) : null;

  if (!position) {
    page.append(
      el(
        "div",
        { class: "card center" },
        el("h2", null, "Stellung nicht gefunden"),
        el("a", { class: "link", href: "#/training/siege" }, "Zur Liste"),
      ),
    );
    return;
  }

  const color = game.color;

  /** Knopf zur nächsten offenen Stellung. */
  const nextButton = () => {
    const win = missedWins().find((win) => win.id !== game.id && !winProgress(win.id).won);

    if (win) {
      return el(
        "a",
        { class: "btn", href: "#/training/siege/" + encodeURIComponent(win.id) },
        "Nächste Stellung ▸",
      );
    }

    return null;
  };

  // Regeln der Übung: Unter 60 % Gewinnchance ist der Vorteil verspielt,
  // bei hoffnungsloser Stellung gibt Stockfish auf
  const trainer = createEngineTrainer({
    fen: position.fen,
    me: color,
    last: position.prev,
    ev: position.ev,
    depth: Math.max(12, store.settings.depth),
    restart: rerender,
    head: (state) =>
      turnHead(
        color,
        state.busy ? "Stockfish überlegt …" : "Du bist am Zug",
        `Du stehst auf Gewinn (${formatEvalFor(state.ev, color)}). Bring die Partie nach Hause.`,
        state.busy ? "denkt" : "froh",
      ),
    note: () =>
      el(
        "div",
        { class: "note dim" },
        `In der Partie hast du hier ${game.result === "loss" ? "noch verloren" : "nur remis gespielt"} (${REASON_LABELS[game.reason] || game.reason}).`,
      ),
    terminal(chess) {
      if (chess.isCheckmate()) {
        if (chess.turn() === color) {
          return {
            win: false,
            title: "Matt gesetzt worden",
            text: "Stockfish hat dich mattgesetzt. Nimm den letzten Zug zurück oder fang neu an.",
            undo: true,
          };
        }
        return { win: true, title: "✓ Schachmatt!", text: "Du hast die Gewinnstellung diesmal verwertet." };
      }

      if (chess.isStalemate()) {
        return {
          win: false,
          title: "Patt, nur remis",
          text: "Der Gegner hat keinen Zug mehr, steht aber nicht im Schach. Lass ihm immer ein Feld oder gib Schach.",
          undo: true,
        };
      }

      if (chess.isDraw()) {
        return {
          win: false,
          title: "Remis",
          text: chess.isThreefoldRepetition()
            ? "Dreimal dieselbe Stellung. Such dir einen neuen Plan statt Züge zu wiederholen."
            : "Die Partie ist remis.",
          undo: true,
        };
      }

      return null;
    },
    verdict({ ev: evals, raw, best }, chess, state, move) {
      if (winPercent(evals, color) < 60) {
        return {
          win: false,
          title: "Vorteil verspielt",
          text: `Nach ${figurine(move.san)} steht es nur noch ${formatEvalFor(evals, color)}. Nimm den Zug zurück und such etwas Besseres.`,
          undo: true,
        };
      }

      if ((raw.mate != null ? raw.mate < 0 : raw.cp <= -1200) && state.moves >= 3 && !state.playOn) {
        return {
          win: true,
          resign: true,
          best,
          title: "✓ Stockfish gibt auf",
          text: `Die Stellung ist für deinen Gegner hoffnungslos (${formatEvalFor(evals, color)}). Du hast den Gewinn verwertet.`,
        };
      }

      return null;
    },
    after: (outcome, state) => {
      if (outcome.win) {
        return el(
          "p",
          { class: "muted small" },
          state.helped
            ? "Mit Hilfe gewonnen. Versuch es später noch einmal ohne."
            : "Ohne Hilfe gewonnen. Stark!",
        );
      }
      return null;
    },
    buttons: (outcome) => [
      el(
        "button",
        { class: "btn" + (outcome.win || outcome.undo ? " ghost" : ""), onclick: rerender },
        "⟲ Nochmal von vorn",
      ),
      outcome.win ? nextButton() : null,
      el(
        "a",
        { class: "btn ghost", href: `#/partie/${encodeURIComponent(game.id)}?ply=${position.ply}` },
        "Partie ansehen",
      ),
    ],
    async onEnd(outcome, state) {
      if (state.counted) {
        return;
      }
      state.counted = true;
      const progress = { ...winProgress(game.id) };

      progress.tries++;

      if (outcome.win) {
        progress.won++;
        if (!state.helped) {
          progress.clean++;
        }
      }

      await saveWinProgress(game.id, progress);
      if (outcome.win) {
        await logTraining("sieg", game.id);
      }
    },
  });

  page.append(
    el(
      "div",
      { class: "head" },
      el(
        "div",
        null,
        el("h1", null, "Gewinn verwerten"),
        el(
          "div",
          { class: "muted" },
          `Deine Partie gegen ${game.opp} vom ${fmtDate(game.end)} · ab Zug ${Math.floor(position.ply / 2) + 1}`,
        ),
      ),
      el("a", { class: "btn ghost", href: "#/training/siege" }, "Zurück zur Liste"),
    ),
    trainer.el,
  );

  return trainer.stop;
}
