// missed-wins.js
//
// Übung zu „Verpasste Siege“ unter „Fehler“: Gewinnstellungen gegen Stockfish zu Ende spielen.

import { el } from "../core/dom.js";
import { t } from "../core/i18n.js";
import { NEXT_KEY } from "../core/shortcuts.js";
import { fmtDate } from "../core/util.js";
import { figurine, winPercent } from "../analysis/notation.js";
import { store } from "../store/state.js";
import { REASON_LABELS } from "../stats/summary.js";
import { createEngineTrainer, formatEvalFor } from "../components/engine-trainer.js";
import { saveWinProgress, winningPosition, winProgress } from "../training/missed-wins.js";
import { nextInPile } from "../training/mistake-areas.js";
import { isRepeat, nextRepeat, REPEAT_LABEL, solvedText } from "../training/repeat.js";
import { turnHead } from "../components/mascot.js";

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
        el("h2", null, t("Stellung nicht gefunden")),
        el("a", { class: "link", href: "#/fehler" }, t("Zu deinen Fehlern")),
      ),
    );
    return;
  }

  const color = game.color;
  const repeat = isRepeat(winProgress(game.id), winProgress(game.id).won > 0);

  /** Knopf zur nächsten offenen Stellung. */
  const nextButton = () => {
    const win = nextInPile("siege", game.id);

    if (win && win.id !== game.id) {
      return el(
        "a",
        { class: "btn", ...NEXT_KEY, href: "#/fehler/siege/" + encodeURIComponent(win.id) },
        t("Nächste Stellung ▸"),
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
        state.busy ? t("Stockfish überlegt …") : t("Du bist am Zug"),
        t`Du stehst auf Gewinn (${formatEvalFor(state.ev, color)}). Bring die Partie nach Hause.`,
        state.busy ? "denkt" : "froh",
      ),
    note: () => [
      repeat ? el("div", { class: "note" }, REPEAT_LABEL) : null,
      el(
        "div",
        { class: "note dim" },
        t`In der Partie hast du hier ${game.result === "loss" ? t("noch verloren") : t("nur remis gespielt")} (${REASON_LABELS[game.reason] || game.reason}).`,
      ),
    ],
    terminal(chess) {
      if (chess.isCheckmate()) {
        if (chess.turn() === color) {
          return {
            win: false,
            title: t("Matt gesetzt worden"),
            text: t("Stockfish hat dich mattgesetzt. Nimm den letzten Zug zurück oder fang neu an."),
            undo: true,
          };
        }
        return {
          win: true,
          title: t("✓ Schachmatt!"),
          text: t("Du hast die Gewinnstellung diesmal verwertet."),
        };
      }

      if (chess.isStalemate()) {
        return {
          win: false,
          title: t("Patt, nur remis"),
          text: t(
            "Der Gegner hat keinen Zug mehr, steht aber nicht im Schach. Lass ihm immer ein Feld oder gib Schach.",
          ),
          undo: true,
        };
      }

      if (chess.isDraw()) {
        return {
          win: false,
          title: t("Remis"),
          text: chess.isThreefoldRepetition()
            ? t("Dreimal dieselbe Stellung. Such dir einen neuen Plan statt Züge zu wiederholen.")
            : t("Die Partie ist remis."),
          undo: true,
        };
      }

      return null;
    },
    verdict({ ev: evals, raw, best }, chess, state, move) {
      if (winPercent(evals, color) < 60) {
        return {
          win: false,
          title: t("Vorteil verspielt"),
          text: t`Nach ${figurine(move.san)} steht es nur noch ${formatEvalFor(evals, color)}. Nimm den Zug zurück und such etwas Besseres.`,
          undo: true,
        };
      }

      if ((raw.mate != null ? raw.mate < 0 : raw.cp <= -1200) && state.moves >= 3 && !state.playOn) {
        return {
          win: true,
          resign: true,
          best,
          title: t("✓ Stockfish gibt auf"),
          text: t`Die Stellung ist für deinen Gegner hoffnungslos (${formatEvalFor(evals, color)}). Du hast den Gewinn verwertet.`,
        };
      }

      return null;
    },
    after: (outcome, state) => {
      if (outcome.win) {
        return el(
          "p",
          { class: "muted small" },
          t`${state.helped ? t("Mit Hilfe") : t("Ohne Hilfe")} gewonnen. ${solvedText(winProgress(game.id))}`,
        );
      }
      return null;
    },
    buttons: (outcome) => [
      el(
        "button",
        { class: "btn" + (outcome.win || outcome.undo ? " ghost" : ""), onclick: rerender },
        t("⟲ Nochmal von vorn"),
      ),
      outcome.win ? nextButton() : null,
      el(
        "a",
        { class: "btn ghost", href: `#/partie/${encodeURIComponent(game.id)}?ply=${position.ply}` },
        t("Partie ansehen"),
      ),
    ],
    async onEnd(outcome, state) {
      // Nach einer Niederlage kann man den Zug zurücknehmen und doch noch gewinnen. Das zählt auch
      if (state.won || (state.counted && !outcome.win)) {
        return;
      }
      const progress = { ...winProgress(game.id) };

      if (!state.counted) {
        progress.tries++;
      }
      state.counted = true;
      state.won = outcome.win;
      progress.repeatAt = nextRepeat(progress, progress.won > 0, outcome.win);

      if (outcome.win) {
        progress.won++;
        if (!state.helped) {
          progress.clean++;
        }
      }

      await saveWinProgress(game.id, progress);
    },
  });

  page.append(
    el(
      "div",
      { class: "head" },
      el(
        "div",
        null,
        el("h1", null, t("Gewinn verwerten")),
        el(
          "div",
          { class: "muted" },
          t`Deine Partie gegen ${game.opp} vom ${fmtDate(game.end)} · ab Zug ${Math.floor(position.ply / 2) + 1}`,
        ),
      ),
    ),
    trainer.el,
  );

  return trainer.stop;
}
