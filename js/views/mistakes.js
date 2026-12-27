// mistakes.js
//
// Seite „Eigene Fehler“ (#/fehler): Diagramm und sechs Unterpunkte. Ein Klick darauf startet sofort die Übung mit
// dem größten Fehler. #/fehler/alle zeigt die ausführliche Auswertung.

import { el } from "../core/dom.js";
import { t } from "../core/i18n.js";
import { fmtNumber } from "../core/util.js";
import { store } from "../store/state.js";
import { progress } from "../store/analysis-queue.js";
import { tabBar } from "../components/tabs.js";
import { LEVEL_LABELS, mistakeAreas, nextInPile, pile, pileName } from "../training/mistake-areas.js";
import { render as renderAll } from "./all-mistakes.js";
import { renderPuzzles } from "./mistake-puzzles.js";
import { renderTrainer as renderWin } from "./missed-wins.js";
import { renderTrainer as renderOpening } from "./opening-mistakes.js";

/** Diese beiden Unterpunkte haben eine eigene Übung, alle anderen zeigen Puzzles. */
const TRAINERS = { siege: renderWin, eroeffnung: renderOpening };

const areaUrl = (id) => "#/fehler/" + id;

/** Verteilt auf Übersicht, Auswertung und Übungen. */
export function render(page, rerender, param, query) {
  const [id, entryId] = (param || "").split("/");

  if (id === "alle") {
    page.append(areaTabs(null));
    return renderAll(page, rerender);
  }
  if (!pileName(id)) {
    return renderOverview(page);
  }

  page.append(areaTabs(id));
  const trainer = TRAINERS[id];

  if (!trainer) {
    return renderPuzzles(page, rerender, id, query);
  }
  if (entryId) {
    return trainer(page, rerender, entryId);
  }

  const next = nextInPile(id);
  if (!next) {
    page.append(el("div", { class: "head" }, el("h1", null, pileName(id))), emptyPile(id));
    return;
  }

  // Die Stellung in die Adresse schreiben, damit „Nochmal“ und Neuladen bei ihr bleiben
  history.replaceState(null, "", `${areaUrl(id)}/${encodeURIComponent(next.id)}`);
  return trainer(page, rerender, encodeURIComponent(next.id));
}

/** Großes Brett bei Looks mit Bühne: die erste Aufgabe aus dem wichtigsten Stapel. Siehe js/components/stage.js. */
export function stage(page, param) {
  if (param || !page.querySelector(".mirror")) {
    return null;
  }

  for (const area of mistakeAreas().list) {
    const puzzle = TRAINERS[area.id] ? null : nextInPile(area.id);
    if (puzzle) {
      return {
        puzzle,
        text: t`Findest du den besseren Zug? Rot ist der, den du gespielt hast. Aus „${area.name}“.`,
        href: `${areaUrl(area.id)}?p=${encodeURIComponent(puzzle.id)}`,
        label: t("Aufgabe lösen"),
        cards: [],
      };
    }
  }

  return null;
}

const areaTabs = (current) =>
  tabBar(
    [["#/fehler", t("Übersicht")], ...mistakeAreas().list.map((area) => [areaUrl(area.id), area.name])],
    current && areaUrl(current),
  );

/** Karte für einen leeren Stapel. */
export function emptyPile(id) {
  const { unchecked, solved } = pile(id);
  const { done, total } = progress();

  return el(
    "div",
    { class: "card center" },
    el(
      "h2",
      null,
      unchecked
        ? t("Puzzles werden vorbereitet …")
        : done < total
          ? t("Hier ist noch nichts")
          : solved
            ? t("Alles gelöst")
            : t("Hier gibt es gerade nichts zu üben"),
    ),
    el(
      "p",
      { class: "muted" },
      unchecked
        ? t`Stockfish prüft gerade ${unchecked} Stellungen darauf, ob es einen klar besten Zug gibt. Das dauert ein paar Minuten.`
        : done < total
          ? t("Stockfish analysiert noch deine Partien. Findet es solche Fehler, kannst du sie hier üben.")
          : solved
            ? t(
                "Aus deinen letzten Partien ist hier nichts mehr offen. Neue Stellungen kommen mit neuen Partien, und Gelöstes kommt nach einer Woche noch einmal dran.",
              )
            : t(
                "In deinen letzten Partien gibt es dazu keine passende Stellung. Neue Stellungen kommen mit neuen Partien.",
              ),
    ),
    el("a", { class: "btn", href: "#/fehler" }, t("Zur Übersicht")),
  );
}

/** Diagramm und Unterpunkte. */
function renderOverview(page) {
  const { games, hasTrend, list } = mistakeAreas();
  const { done, total } = progress();

  page.append(
    el(
      "div",
      { class: "head" },
      el("h1", null, t("Eigene Fehler")),
      games
        ? el(
            "div",
            { class: "levels" },
            Object.entries(LEVEL_LABELS).map(([level, label]) => levelLabel(level, label)),
          )
        : null,
    ),
  );

  if (!games) {
    const isRunning = store.games.length && done < total;

    page.append(
      el(
        "div",
        { class: "card center" },
        el("h2", null, isRunning ? t("Die Analyse läuft noch") : t("Noch keine Partien")),
        el(
          "p",
          { class: "muted" },
          t(
            "Sobald Stockfish die ersten Partien geprüft hat, siehst du hier, welche Fehler du machst. Den Fortschritt siehst du im Menü.",
          ),
        ),
      ),
    );
    return;
  }

  page.append(
    mirrorChart(games, hasTrend, list),
    el(
      "div",
      { class: "areas" },
      list.map((area, index) =>
        el(
          "a",
          { class: `card area lv-${area.level}`, href: areaUrl(area.id) },
          el(
            "span",
            { class: "practice-sq " + (index % 2 ? "light" : "dark") },
            el("i", { class: "pc " + (index % 2 ? "b" : "w") + area.piece }),
          ),
          el("b", null, area.name),
          levelLabel(area.level, LEVEL_LABELS[area.level]),
        ),
      ),
    ),
    el("a", { class: "link", href: "#/fehler/alle" }, t("Alle Fehler ansehen")),
  );
}

const levelLabel = (level, label) => el("span", { class: `level lv-${level}` }, el("i"), label);

/** Gespiegeltes Diagramm: Name in der Mitte, links wie oft, rechts wie teuer. Ganz links der Trend. */
function mirrorChart(games, hasTrend, list) {
  const highestCount = Math.max(1, ...list.flatMap((area) => [area.count, area.before ?? 0]));
  const highestAverage = Math.max(1, ...list.map((area) => area.average));
  const share = (value) => ({ "--share": value / highestCount });

  /** Der leere Kreis für früher: gestrichelt hinter der Linie oder auf ihr, wenn der Wert gestiegen ist. */
  const earlier = ({ count, before, trend }) =>
    !trend
      ? null
      : trend < 0
        ? el("s", { style: share(before - count) })
        : el("s", { class: "on-line", style: share(before) });

  return el(
    "div",
    { class: "card mirror" + (hasTrend ? " has-trend" : "") },
    el("h3", null, t("Welche Fehler du machst")),
    el(
      "p",
      { class: "muted" },
      t`Aus ${games === 1 ? t("deiner letzten Partie") : t`deinen letzten ${games} Partien`}${hasTrend ? t`, verglichen mit den ${games} davor` : ""}. Was dich insgesamt am meisten kostet, steht oben.`,
    ),
    el(
      "div",
      { class: "mirror-row mirror-head muted small" },
      hasTrend ? el("span", { class: "mirror-trend" }, t("Trend")) : null,
      el("span", { class: "mirror-count" }, t("Wie oft")),
      el("span", { class: "mirror-name" }),
      el("span", { class: "mirror-cost" }, t("Gewinnchance, die jedes Mal weg ist")),
    ),
    list.map((area) =>
      el(
        "a",
        {
          class: `mirror-row lv-${area.level}`,
          href: areaUrl(area.id),
          title:
            t`${area.name}: zusammen ${fmtNumber(area.perGame, 1)} % Gewinnchance pro Partie` +
            (hasTrend ? t`. In den ${games} Partien davor ${area.before}-mal` : ""),
        },
        hasTrend ? trendLabel(area.trend) : null,
        el(
          "span",
          { class: "mirror-count" },
          el("i", { style: share(area.count) }),
          earlier(area),
          el("b", null, t`${area.count}-mal`),
        ),
        el("span", { class: "mirror-name" }, area.name),
        el(
          "span",
          { class: "mirror-cost" },
          el("i", { style: { "--share": area.average / highestAverage } }),
          el("b", null, area.count ? t`−${Math.round(area.average)} %` : "–"),
        ),
      ),
    ),
    hasTrend
      ? el(
          "p",
          { class: "muted small" },
          t("Der leere Kreis zeigt, wo du vorher warst. Kleine Unterschiede zählen als „gleich“."),
        )
      : null,
  );
}

const trendLabel = (trend) =>
  el(
    "span",
    { class: "mirror-trend " + (trend < 0 ? "up" : trend > 0 ? "down" : "muted") },
    trend < 0 ? t`▼ ${-trend} weniger` : trend > 0 ? t`▲ ${trend} mehr` : t("= gleich"),
  );
