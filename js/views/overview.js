// overview.js
//
// Seite „Übersicht“: Winrate, Wertungsverlauf, Eröffnungen, letzte Partien.

import { el } from "../core/dom.js";
import { LOCALE, t } from "../core/i18n.js";
import { siteOf, SITES } from "../core/sites.js";
import { fmtNumber, fmtPercent, timeClassName } from "../core/util.js";
import { accountLabel, hasAccount, store } from "../store/state.js";
import { isAnalyzed } from "../store/analysis-queue.js";
import {
  currentStreak,
  openingStats,
  ratingSeries,
  reasonStats,
  summary,
  summaryByPeriod,
} from "../stats/summary.js";
import { winrateSwitch } from "../components/winrate-switch.js";
import { ratingChart, TIME_CLASS_COLORS, wdlBar } from "../components/charts.js";
import { gameTable, RESULT_LABELS, siteChips, timeClassChips } from "../components/game-table.js";

const view = { site: "all", tc: "all", allOpenings: false, open: null, rtc: null, rdays: 0 };

/** Großes Brett bei Looks mit Bühne: der größte Fehler aus der neuesten Partie. Siehe js/components/stage.js. */
export function stage(page) {
  const puzzle = [...store.puzzles.values()].sort((a, b) => b.end - a.end || b.drop - a.drop)[0];

  return puzzle && page.querySelector(".rating-card")
    ? {
        puzzle,
        solution: true,
        text: t("Dein letzter großer Fehler. Rot ist dein Zug, grün der bessere."),
        href: `#/partie/${encodeURIComponent(puzzle.gameId)}?ply=${puzzle.ply}`,
        label: t("Partie ansehen"),
        cards: [...page.querySelectorAll(":scope > .card, .cols > .card")],
      }
    : null;
}

/** Zeichnet die Übersicht. */
export function render(page, rerender) {
  if (!store.games.length) {
    page.append(
      el(
        "div",
        { class: "card center" },
        el(
          "h2",
          null,
          [store.sync.state, store.lichess.state].includes("loading") ? t("Deine Partien werden geladen …") : t("Noch keine Partien"),
        ),
        el(
          "p",
          { class: "muted" },
          store.sync.state === "error"
            ? store.sync.msg
            : store.lichess.state === "error"
              ? store.lichess.msg
              : hasAccount()
              ? t("Das dauert beim ersten Mal einen Moment.")
              : t(
                  "Trag in den Einstellungen (drei Striche im Menü) deinen Namen bei chess.com oder Lichess ein, dann erscheinen hier deine Zahlen.",
                ),
        ),
      ),
    );
    return;
  }

  const games = store.games.filter(
    (game) =>
      (view.tc === "all" || game.tc === view.tc) && (view.site === "all" || siteOf(game) === view.site),
  );

  page.append(
    el(
      "div",
      { class: "head" },
      el(
        "div",
        null,
        el("h1", null, accountLabel() || t("Deine Zahlen")),
        el(
          "div",
          { class: "muted" },
          store.games.length === 1 ? t("1 Partie") : t`${store.games.length.toLocaleString(LOCALE)} Partien`,
        ),
      ),
      el(
        "div",
        { class: "row" },
        siteChips(view.site, (selected) => {
          view.site = selected;
          rerender();
        }),
        timeClassChips(view.tc, (selected) => {
          view.tc = selected;
          rerender();
        }),
      ),
    ),
  );

  // Wertung je Zeitklasse. Bei zwei Konten bekommt jede Schachseite einen eigenen Abschnitt
  const allSeries = ratingSeries(store.games);
  const series = allSeries.filter((item) => view.site === "all" || item.site === view.site);
  const isMixed = new Set(allSeries.map((item) => item.site)).size > 1;
  const monthAgo = Date.now() / 1000 - 30 * 86400;

  // Rapid und Klassisch teilen sich eine Zeitklasse, markiert ist nur die angeklickte Wertung
  const matching = allSeries.filter(
    (item) => item.tc === view.tc && (!isMixed || item.site === view.site),
  );
  const selected = matching.find((item) => item.key === view.rtc) || matching[0];

  const ratingTile = (item) => {
    const { tc: timeClass, points: ratings } = item;
    const isOn = item === selected;
    const latestRating = ratings.at(-1).y;
    const reference = [...ratings].reverse().find((rating) => rating.t < monthAgo) || ratings[0];
    const change = latestRating - reference.y;
    const best = Math.max(...ratings.map((rating) => rating.y));

    return el(
      "div",
      {
        class: "tile tc-" + timeClass + (isOn ? " on" : ""),
        onclick: () => {
          view.tc = isOn ? "all" : timeClass;
          view.rtc = item.key;
          if (isMixed) {
            view.site = isOn ? "all" : item.site;
          }
          rerender();
        },
      },
      el(
        "div",
        { class: "tile-label" },
        el("span", { class: "dotc", style: { background: TIME_CLASS_COLORS[timeClass] } }),
        timeClassName(item),
      ),
      el("div", { class: "big" }, latestRating),
      el(
        "div",
        { class: "muted small" },
        el("span", { class: change >= 0 ? "up" : "down" }, (change >= 0 ? "▲ " : "▼ ") + Math.abs(change)),
        t` in 30 Tagen · Bestwert ${best}`,
      ),
    );
  };

  // Beide Abschnitte bleiben auch bei gewähltem Filter stehen, sonst springt die Seite beim Klick auf eine Kachel
  for (const site of isMixed ? Object.keys(SITES) : [null]) {
    page.append(
      ...(site ? [el("h2", null, SITES[site])] : []),
      el(
        "div",
        { class: "tiles" },
        allSeries.filter((item) => !site || item.site === site).map(ratingTile),
      ),
    );
  }

  // Winrate je Zeitraum. Der Look entscheidet, ob als große Zahl mit Umschalter oder alle nebeneinander
  const winrates = summaryByPeriod(games);
  const bigWinrate = winrateSwitch(winrates, page.classList.contains("enter"));

  page.append(
    el("h2", null, t("Winrate")),
    bigWinrate.element,
    el(
      "div",
      { class: "wr-grid" },
      winrates.map((totals) =>
        el(
          "div",
          {
            class:
              "card wr " +
              (totals.n ? (totals.winrate >= 52 ? "hi" : totals.winrate >= 45 ? "mid" : "lo") : ""),
          },
          el("div", { class: "muted" }, totals.label),
          el("div", { class: "big" + (totals.n ? "" : " dim") }, totals.n ? fmtPercent(totals.winrate) : "–"),
          wdlBar(totals),
          el(
            "div",
            { class: "small muted" },
            totals.n ? t`${totals.win} S · ${totals.draw} R · ${totals.loss} N` : t("keine Partien"),
          ),
        ),
      ),
    ),
  );

  // Rating-Verlauf
  const charts = view.tc === "all" ? series : series.filter((item) => item.tc === view.tc);
  const choices = charts.length ? charts : series;
  const mainChart = [...choices].sort((a, b) => b.points.length - a.points.length)[0];
  const chart = choices.find((item) => item.key === view.rtc) || mainChart;
  const chartStart = view.rdays ? Date.now() / 1000 - view.rdays * 86400 : 0;
  const points = (chart?.points || []).filter((item) => item.t >= chartStart);

  const seriesChip = (item) =>
    el(
      "button",
      {
        class: "chip" + (chart === item ? " on" : ""),
        onclick: () => {
          view.rtc = item.key;
          rerender();
        },
      },
      timeClassName(item),
    );

  /** Bei zwei Konten eine Zeile je Schachseite, die Namen vorn stehen untereinander. */
  const siteRows = Object.keys(SITES)
    .map((site) => [site, choices.filter((item) => item.site === site)])
    .filter(([, items]) => isMixed && items.length)
    .flatMap(([site, items]) => [
      el("span", { class: "muted" }, SITES[site]),
      el("div", { class: "chips", role: "group", "aria-label": SITES[site] }, items.map(seriesChip)),
    ]);

  const ratingBox = el(
    "div",
    null,
    el(
      "div",
      { class: "rc-head" },
      el("h3", null, t("Rating-Verlauf")),
      el(
        "div",
        { class: "row" },
        choices.length > 1 && !isMixed ? el("div", { class: "chips" }, choices.map(seriesChip)) : null,
        el(
          "div",
          { class: "chips" },
          [
            [7, t("7 Tage")],
            [30, t("30 Tage")],
            [0, t("Alles")],
          ].map(([rdays, label]) =>
            el(
              "button",
              {
                class: "chip" + (view.rdays === rdays ? " on" : ""),
                onclick: () => {
                  view.rdays = rdays;
                  rerender();
                },
              },
              label,
            ),
          ),
        ),
      ),
    ),
    siteRows.length ? el("div", { class: "rc-sites" }, siteRows) : null,
    points.length
      ? el(
          "div",
          { class: "rc-now" },
          el("span", { class: "big" }, points.at(-1).y),
          (() => {
            const ratingChange = points.at(-1).y - points[0].y;
            return el(
              "span",
              { class: ratingChange >= 0 ? "up" : "down" },
              `${ratingChange >= 0 ? "▲" : "▼"} ${Math.abs(ratingChange)} ${view.rdays ? t("in ") + view.rdays + t(" Tagen") : t("seit Beginn")}`,
            );
          })(),
          el("span", { class: "muted" }, t`Bestwert ${Math.max(...points.map((point) => point.y))}`),
        )
      : null,
    ratingChart(points, TIME_CLASS_COLORS[chart?.tc] || "var(--good)"),
  );

  // Auf einen Blick: Serie, Farben, Gründe für Siege und Niederlagen
  const streak = currentStreak(games);
  const asWhite = summary(games.filter((game) => game.color === "w"));
  const asBlack = summary(games.filter((game) => game.color === "b"));
  const lossReasons = reasonStats(games, "loss");
  const winReasons = reasonStats(games, "win");

  page.append(
    el(
      "div",
      { class: "cols" },
      el("div", { class: "card grow2 rating-card" }, ratingBox),
      el(
        "div",
        { class: "card grow1" },
        el("h3", null, t("Auf einen Blick")),
        el(
          "div",
          { class: "kv" },
          el("span", null, t("Aktuelle Serie")),
          el(
            "b",
            { class: streak?.result === "win" ? "up" : streak?.result === "loss" ? "down" : "" },
            streak ? `${streak.n} × ${RESULT_LABELS[streak.result]}` : "–",
          ),
        ),
        el(
          "div",
          { class: "kv" },
          el("span", null, t("Mit Weiß")),
          el("b", null, fmtPercent(asWhite.winrate)),
          wdlBar(asWhite),
        ),
        el(
          "div",
          { class: "kv" },
          el("span", null, t("Mit Schwarz")),
          el("b", null, fmtPercent(asBlack.winrate)),
          wdlBar(asBlack),
        ),
        el("h4", null, t("So verlierst du")),
        lossReasons
          .slice(0, 4)
          .map((lossReason) =>
            el(
              "div",
              { class: "barrow" },
              el("span", null, lossReason.label),
              el("div", { class: "bar" }, el("i", { class: "l", style: { width: lossReason.share + "%" } })),
              el("b", null, fmtPercent(lossReason.share)),
            ),
          ),
        el("h4", null, t("So gewinnst du")),
        winReasons
          .slice(0, 4)
          .map((winReason) =>
            el(
              "div",
              { class: "barrow" },
              el("span", null, winReason.label),
              el("div", { class: "bar" }, el("i", { class: "w", style: { width: winReason.share + "%" } })),
              el("b", null, fmtPercent(winReason.share)),
            ),
          ),
      ),
    ),
  );

  // Eröffnungen, jede Zeile lässt sich aufklappen
  const openings = openingStats(games, (game) =>
    isAnalyzed(game) && !store.analysis.get(game.id).skipped
      ? store.analysis.get(game.id).mistakes.length
      : null,
  );

  const shownOpenings = view.allOpenings ? openings : openings.slice(0, 10);

  page.append(
    el(
      "div",
      { class: "card" },
      el("h3", null, t("Deine Eröffnungen")),
      el(
        "table",
        { class: "tbl" },
        el(
          "thead",
          null,
          el(
            "tr",
            null,
            el("th", null, t("Eröffnung")),
            el("th", null, t("Farbe")),
            el("th", { class: "r" }, t("Partien")),
            el("th", null, t("Winrate")),
            el("th", { class: "r" }, t("Fehler pro Partie")),
          ),
        ),
        el(
          "tbody",
          null,
          shownOpenings.flatMap((game) => {
            const rowKey = game.family + game.color;
            const isOpen = view.open === rowKey;

            const mainRow = el(
              "tr",
              {
                class: "click",
                onclick: () => {
                  view.open = isOpen ? null : rowKey;
                  rerender();
                },
              },
              el("td", null, el("span", { class: "caret" }, isOpen ? "▾" : "▸"), t(game.family)),
              el(
                "td",
                null,
                el("span", { class: "colorpip " + game.color }),
                game.color === "w" ? t("Weiß") : t("Schwarz"),
              ),
              el("td", { class: "r" }, game.n),
              el(
                "td",
                null,
                el(
                  "div",
                  { class: "wrcell" },
                  el("b", { class: game.winrate >= 50 ? "up" : "down" }, fmtPercent(game.winrate)),
                  wdlBar(game),
                ),
              ),
              el(
                "td",
                { class: "r" },
                game.an ? fmtNumber(game.mist / game.an) : el("span", { class: "muted" }, "–"),
              ),
            );

            if (isOpen) {
              return [
                mainRow,
                ...game.vars
                  .slice(0, 8)
                  .map((stats) =>
                    el(
                      "tr",
                      { class: "sub" },
                      el("td", { colspan: 2 }, stats.name),
                      el("td", { class: "r" }, stats.n),
                      el(
                        "td",
                        null,
                        el(
                          "div",
                          { class: "wrcell" },
                          el("b", null, fmtPercent((100 * stats.win) / stats.n)),
                          wdlBar(stats),
                        ),
                      ),
                      el("td"),
                    ),
                  ),
              ];
            }

            return [mainRow];
          }),
        ),
      ),
      openings.length > 10
        ? el(
            "button",
            {
              class: "link",
              onclick: () => {
                view.allOpenings = !view.allOpenings;
                rerender();
              },
            },
            view.allOpenings ? t("Weniger zeigen") : t`Alle ${openings.length} zeigen`,
          )
        : null,
    ),
  );

  // Letzte Partien
  page.append(
    el(
      "div",
      { class: "card" },
      el("h3", null, t("Letzte Partien")),
      gameTable(games.slice(0, 6)),
      el("a", { class: "link", href: "#/partien" }, t("Alle Partien ansehen")),
    ),
  );

  return bigWinrate.stop;
}
