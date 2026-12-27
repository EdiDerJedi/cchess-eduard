// game-table.js
//
// Partieliste und kleine Bausteine dazu.

import { el } from "../core/dom.js";
import { t } from "../core/i18n.js";
import { siteLogo } from "../core/site-logos.js";
import { SITES, siteOf } from "../core/sites.js";
import { fmtDateTime, fmtNumber, TIME_CLASSES, timeClassName } from "../core/util.js";
import { gradeIcon } from "../core/icons.js";
import { gameAccuracy } from "../analysis/grades.js";
import { countMoves } from "../analysis/quick-moves.js";
import { store } from "../store/state.js";
import { courseSummary } from "./course-notes.js";

export const RESULT_LABELS = { win: t("Sieg"), draw: t("Remis"), loss: t("Niederlage") };

/** Auswahl der Zeitklasse. */
export function timeClassChips(selected, onSelect, games = store.games) {
  const available = ["rapid", "blitz", "bullet", "daily"].filter((item) =>
    games.some((game) => game.tc === item),
  );
  return el(
    "div",
    { class: "chips" },
    [["all", t("Alle")], ...available.map((item) => [item, TIME_CLASSES[item]])].map(([value, label]) =>
      el(
        "button",
        { class: "chip" + (selected === value ? " on" : ""), onclick: () => onSelect(value) },
        label,
      ),
    ),
  );
}

/** Kommen die Partien von beiden Schachseiten? Nur dann ist die Unterscheidung nötig. */
const hasBothSites = () => {
  const first = store.games.length && siteOf(store.games[0]);
  return store.games.some((game) => siteOf(game) !== first);
};

/** Knopf mit dem Logo einer Schachseite. Der Name steht im Tooltip und für Vorleseprogramme. */
export const siteChip = (site, isActive, onclick) =>
  el(
    "button",
    { class: "chip sitechip" + (isActive ? " on" : ""), title: SITES[site], "aria-label": SITES[site], onclick },
    siteLogo(site),
  );

/** Auswahl der Schachseite. null, wenn es nur eine gibt. */
export function siteChips(selected, onSelect) {
  return hasBothSites()
    ? el(
        "div",
        { class: "chips" },
        el(
          "button",
          { class: "chip" + (selected === "all" ? " on" : ""), onclick: () => onSelect("all") },
          t("Beide"),
        ),
        Object.keys(SITES).map((site) => siteChip(site, selected === site, () => onSelect(site))),
      )
    : null;
}

/** Tabelle mit Partien. Ein Klick öffnet die Partie. withCourse = Vergleich mit dem Eröffnungskurs zeigen. */
export function gameTable(games, { withCourse = false } = {}) {
  const showSite = hasBothSites();
  return el(
    "table",
    { class: "tbl" },
    el(
      "tbody",
      null,
      games.map((game) => {
        const analysis = store.analysis.get(game.id);
        return el(
          "tr",
          {
            class: "click",
            onclick: () => {
              location.hash = "#/partie/" + encodeURIComponent(game.id);
            },
          },
          el("td", null, el("span", { class: "res " + game.result }, RESULT_LABELS[game.result][0])),
          el(
            "td",
            null,
            el("span", { class: "colorpip " + game.color }),
            game.opp,
            game.oppRating ? el("span", { class: "muted" }, ` (${game.oppRating})`) : null,
            brilliantBadge(analysis),
          ),
          el("td", { class: "muted hide-s" }, timeClassName(game) + (showSite ? ` · ${SITES[siteOf(game)]}` : "")),
          el(
            "td",
            { class: "muted hide-s" },
            game.opening.length > 46 ? game.opening.slice(0, 45) + "…" : t(game.opening),
            withCourse ? courseSummary(game) : null,
          ),
          el("td", { class: "r muted move-count hide-s" }, moveCountText(game)),
          el(
            "td",
            { class: "r acc hide-s", title: t("Genauigkeit (eigene Schätzung)") },
            analysis && !analysis.skipped && gameAccuracy(analysis, game.color) != null
              ? fmtNumber(gameAccuracy(analysis, game.color), 1) + t(" %")
              : "",
          ),
          el(
            "td",
            { class: "r" },
            analysis && !analysis.skipped
              ? mistakeBadges(analysis)
              : el("span", { class: "muted small" }, analysis ? "–" : t("nicht analysiert")),
          ),
          el("td", { class: "r muted" }, game.me ? "1858" : fmtDateTime(game.end)),
        );
      }),
    ),
  );
}

/** „34 Züge“, oder nichts, wenn die Züge nicht bekannt sind. */
function moveCountText(game) {
  const count = countMoves(game.pgn);
  return count ? (count === 1 ? t("1 Zug") : t`${count} Züge`) : "";
}

/** Abzeichen, wenn brillante Züge dabei waren. */
function brilliantBadge(analysis) {
  const count = analysis?.br?.length || 0;

  if (count) {
    return el(
      "span",
      {
        class: "bdg bril",
        title: count === 1 ? t("1 brillanter Zug von dir") : count + t(" brillante Züge von dir"),
      },
      gradeIcon("brilliant", 16),
      count > 1 ? "× " + count : t("Brillant"),
    );
  }

  return null;
}

/** Anzahl der Patzer (??) und Fehler (?). */
function mistakeBadges(analysis) {
  const blunderCount = analysis.mistakes.filter((mistake) => mistake.sev === "blunder").length;
  const mistakeCount = analysis.mistakes.filter((mistake) => mistake.sev === "mistake").length;
  if (!blunderCount && !mistakeCount) {
    return el("span", { class: "up small" }, t("fehlerfrei"));
  }

  return el(
    "span",
    { class: "badges" },
    blunderCount ? el("span", { class: "bdg blunder", title: t("Patzer") }, blunderCount + " ??") : null,
    mistakeCount ? el("span", { class: "bdg mistake", title: t("Fehler") }, mistakeCount + " ?") : null,
  );
}
