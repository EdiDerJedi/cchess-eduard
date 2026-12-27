// brilliant.js
//
// Seite „Brillante Züge“.

import { el } from "../core/dom.js";
import { t } from "../core/i18n.js";
import { fmtDate, TIME_CLASSES } from "../core/util.js";
import { dbPut } from "../core/database.js";
import { GRADE_COLORS, gradeIcon } from "../core/icons.js";
import { figurine } from "../analysis/notation.js";
import { movesOf } from "../analysis/game-analysis.js";
import { RESULT_LABELS } from "../components/game-table.js";
import { store } from "../store/state.js";
import { progress } from "../store/analysis-queue.js";
import { brilliantJob } from "../store/background-jobs.js";
import { Board } from "../components/board.js";
import { brilliantText, resolveSacrifice } from "../explain/brilliant-text.js";

const view = { limit: 30 };

/** Alle brillanten Züge aus allen Partien. */
function allBrilliants() {
  const entries = [];

  for (const game of store.games) {
    const analysis = store.analysis.get(game.id);
    if (analysis?.br?.length) {
      for (const brilliant of analysis.br) {
        entries.push({ g: game, a: analysis, b: brilliant });
      }
    }
  }

  return entries;
}

let shownList = null;
let isResolving = false;
const failed = new WeakSet();

const needsLine = ({ b: sacrifice }) => sacrifice.line == null && !failed.has(sacrifice);

/** Rechnet für die sichtbaren Einträge nacheinander die genaue Zugfolge aus. */
async function resolveShown() {
  if (!isResolving) {
    isResolving = true;

    for (let entry; (entry = shownList?.shown.find(needsLine)); shownList?.rerender()) {
      const { g: game, a: record, b: sacrifice } = entry;
      try {
        if (
          (await resolveSacrifice(sacrifice, movesOf(game)[sacrifice.ply])) &&
          store.analysis.get(game.id) === record
        ) {
          await dbPut("analysis", record);
        }
      } catch (error) {
        console.warn(error);
        failed.add(sacrifice);
      }
    }

    isResolving = false;
  }
}

/** Erklärung zu einem Zug, mit einem einfachen Satz als Ersatz. */
function textFor({ a: analysis, b: sacrifice }, move) {
  try {
    return brilliantText(sacrifice, move, {
      me: true,
      reply: analysis.ev[sacrifice.ply + 1]?.b,
      evAfter: analysis.ev[sacrifice.ply + 1],
    });
  } catch {
    return t`Mit ${figurine(move.san)} opferst du eine Figur, und es war der beste Zug in der Stellung.`;
  }
}

/** Zeichnet die Seite „Brillante Züge“. */
export function render(page, rerender) {
  const entries = allBrilliants();
  const analysisProgress = progress();

  page.append(
    el(
      "div",
      { class: "head" },
      el(
        "div",
        null,
        el("h1", null, t("Brillante Züge")),
        el(
          "div",
          { class: "muted" },
          t`Züge, mit denen du eine Figur opferst und die trotzdem der beste Zug waren · ${analysisProgress.done} von ${analysisProgress.total} Partien analysiert`,
        ),
      ),
    ),
  );

  page.append(
    el(
      "div",
      { class: "tiles" },
      el(
        "div",
        { class: "tile static" },
        el("div", { class: "tile-label" }, t("Brillante Züge")),
        el("div", { class: "big" }, entries.length),
      ),
      el(
        "div",
        { class: "tile static" },
        el("div", { class: "tile-label" }, t("Partien mit brillantem Zug")),
        el("div", { class: "big" }, new Set(entries.map((entry) => entry.g.id)).size),
      ),
      el(
        "div",
        { class: "tile static" },
        el("div", { class: "tile-label" }, t("Davon gewonnen")),
        el(
          "div",
          { class: "big" },
          new Set(entries.filter((entry) => entry.g.result === "win").map((entry) => entry.g.id)).size,
        ),
      ),
    ),
  );

  if (brilliantJob.left > 0) {
    page.append(
      el(
        "div",
        { class: "card" },
        el(
          "span",
          { class: "muted" },
          t`Deine bisherigen Partien werden noch durchsucht (${brilliantJob.left} offen). Die Liste füllt sich von selbst.`,
        ),
      ),
    );
  }

  if (!entries.length) {
    page.append(
      el(
        "div",
        { class: "card center" },
        el("h2", null, t("Noch kein brillanter Zug gefunden")),
        el(
          "p",
          { class: "muted" },
          t(
            "Brillante Züge sind selten. Sobald du in einer analysierten Partie einen spielst, erscheint er hier. Neue Partien kommen automatisch dazu.",
          ),
        ),
      ),
    );
    return;
  }

  const shown = entries.slice(0, view.limit);

  page.append(
    el(
      "div",
      { class: "opfix-list" },
      shown.map((item) => {
        const { g: game, b: sacrifice } = item;
        let move;

        try {
          move = movesOf(game)[sacrifice.ply];
        } catch {
          return null;
        }

        const miniBoard = el("div", { class: "mini bril" });

        new Board(miniBoard, { orientation: game.color }).set(move.after, {
          lastMove: move.from + move.to,
          arrows: [{ uci: move.from + move.to, color: GRADE_COLORS.brilliant }],
          badge: { sq: move.to, node: gradeIcon("brilliant") },
        });

        return el(
          "div",
          { class: "card opfix" },
          miniBoard,
          el(
            "div",
            { class: "opfix-body" },
            el(
              "div",
              { class: "opfix-top" },
              el(
                "b",
                null,
                `${Math.floor(sacrifice.ply / 2) + 1}${sacrifice.ply % 2 ? "…" : "."} ${figurine(move.san)}`,
              ),
              gradeIcon("brilliant", 26),
              el(
                "span",
                { class: "muted small" },
                el("span", { class: "colorpip " + game.color }),
                t`gegen ${game.opp}${game.oppRating ? ` (${game.oppRating})` : ""} · ${fmtDate(game.end)} · ${TIME_CLASSES[game.tc] || game.tc}`,
              ),
              el(
                "span",
                { class: "res " + game.result, style: { marginLeft: "auto" } },
                RESULT_LABELS[game.result][0],
              ),
            ),
            el("div", { class: "muted small" }, t(game.opening)),
            el(
              "p",
              { style: { margin: "4px 0" } },
              textFor(item, move),
              needsLine(item)
                ? el("span", { class: "muted" }, t(" Stockfish rechnet gerade die genaue Zugfolge aus …"))
                : null,
            ),
          ),
          el(
            "a",
            { class: "btn", href: `#/partie/${encodeURIComponent(game.id)}?ply=${sacrifice.ply}` },
            t("In der Partie ansehen"),
          ),
        );
      }),
    ),
  );

  if (entries.length > view.limit) {
    page.append(
      el(
        "button",
        {
          class: "link",
          onclick: () => {
            view.limit += 30;
            rerender();
          },
        },
        t("Mehr laden"),
      ),
    );
  }

  shownList = { shown, rerender };
  resolveShown();

  // Aufräumen beim Verlassen der Seite
  return () => {
    shownList = null;
  };
}
