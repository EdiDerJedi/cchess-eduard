// compare.js
//
// Seite „Vergleich“: du gegen ähnlich starke Spieler.

import { el, svg } from "../core/dom.js";
import { t } from "../core/i18n.js";
import { SITES } from "../core/sites.js";
import { clamp, fmtDate, fmtNumber, fmtPercent, TIME_CLASSES } from "../core/util.js";
import { progress } from "../store/analysis-queue.js";
import { compareJob, computeComparisons } from "../store/background-jobs.js";
import { lineChart } from "../components/charts.js";
import { siteChip } from "../components/game-table.js";
import { comparableGames, compare, mainTimeClass } from "../stats/peer-comparison.js";

const MY_COLOR = "var(--me)";
const PEER_COLOR = "var(--peer)";

const view = { site: null, tc: null, days: 0, table: {}, all: false };

const roundTo10 = (value) => Math.round(value / 10) * 10;
const ratingDiffText = (area, rating) => signed(roundTo10(roundTo10(area.eq) - rating));
const ratingText = (area) => (area.edge ? `${area.edge} ${roundTo10(area.eq)}` : String(roundTo10(area.eq)));
const signed = (value, format = (number) => String(number)) =>
  (value > 0 ? "+" : value < 0 ? "−" : "±") + format(Math.abs(value));

/** Zeichnet die Seite „Vergleich“. */
export function render(page, rerender) {
  computeComparisons();

  // Wertungen von chess.com und Lichess nie mischen. Ohne Auswahl zählt die Seite mit mehr Partien
  const countsOf = (site) => ({
    rapid: comparableGames(site, "rapid").length,
    blitz: comparableGames(site, "blitz").length,
  });
  const totalOf = (site) => Object.values(countsOf(site)).reduce((sum, count) => sum + count);
  const sites = Object.keys(SITES)
    .filter(totalOf)
    .sort((a, b) => totalOf(b) - totalOf(a));
  const site = sites.includes(view.site) ? view.site : sites[0] || "chesscom";
  const counts = countsOf(site);
  const available = ["rapid", "blitz"].filter((item) => counts[item]);
  const timeClass = view.tc && counts[view.tc] ? view.tc : mainTimeClass(site);

  /** Knopf eines Umschalters. */
  const chip = (isActive, label, onSelect) =>
    el(
      "button",
      {
        class: "chip" + (isActive ? " on" : ""),
        onclick: () => {
          onSelect();
          rerender();
        },
      },
      label,
    );

  const comparison = compare(comparableGames(site, timeClass, view.days), timeClass);

  page.append(
    el(
      "div",
      { class: "head" },
      el(
        "div",
        null,
        el("h1", null, t("Vergleich")),
        el("div", { class: "muted" }, t("Du gegen ähnlich starke Spieler")),
      ),
      el(
        "div",
        { class: "row" },
        sites.length > 1
          ? el(
              "div",
              { class: "chips" },
              Object.keys(SITES).map((item) =>
                siteChip(item, site === item, () => {
                  view.site = item;
                  rerender();
                }),
              ),
            )
          : null,
        el(
          "div",
          { class: "chips" },
          [
            [0, t("Gesamt")],
            [30, t("30 Tage")],
            [7, t("7 Tage")],
          ].map(([days, label]) =>
            chip(view.days === days, label, () => {
              view.days = days;
            }),
          ),
        ),
        available.length > 1
          ? el(
              "div",
              { class: "chips" },
              available.map((item) =>
                chip(timeClass === item, TIME_CLASSES[item], () => {
                  view.tc = item;
                }),
              ),
            )
          : null,
      ),
    ),
  );

  if (compareJob.left > 0) {
    page.append(
      el(
        "div",
        { class: "msg info cmp-wait" },
        t`Die Züge deiner Gegner werden einmalig ausgewertet: ${compareJob.total - compareJob.left} von ${compareJob.total} Partien sind fertig. Die Werte werden dabei genauer.`,
      ),
    );
  }

  // Unter 10 Partien wäre das Ergebnis Zufall
  if (comparison.n < 10) {
    const analysisProgress = progress();

    page.append(
      el(
        "div",
        { class: "card center" },
        el(
          "h2",
          null,
          comparison.n || analysisProgress.done ? t("Noch zu wenige Partien") : t("Die Analyse läuft noch"),
        ),
        el(
          "p",
          { class: "muted" },
          t`Für einen fairen Vergleich braucht die App mindestens 10 analysierte Partien in diesem Zeitraum. Bisher sind es ${comparison.n}.`,
        ),
      ),
    );

    return;
  }

  const areas = comparison.areas.filter((area) => area.ok);
  const strongest = [...areas].sort((a, b) => b.diff - a.diff)[0];
  const weakest = [...areas].sort((a, b) => a.diff - b.diff)[0];

  /** Nur nennen, was größer ist als die Ungenauigkeit. */
  const isClear = (area) => area && Math.abs(area.diff) >= Math.max(30, area.err);

  page.append(
    el(
      "div",
      { class: "tiles four cmp-tiles" },
      tile(
        t("Deine Wertung"),
        Math.round(comparison.rating),
        t`im Schnitt in ${comparison.n} ${TIME_CLASSES[timeClass]}-Partien`,
      ),
      tile(t("Ähnlich starke Spieler"), Math.round(comparison.opp), t("deine Gegner in denselben Partien")),
      tile(
        t("Dein stärkster Bereich"),
        isClear(strongest) && strongest.diff > 0 ? strongest.name : "–",
        isClear(strongest) && strongest.diff > 0
          ? t`wie ein Spieler mit ${ratingText(strongest)}`
          : t("kein Bereich ragt klar heraus"),
        true,
      ),
      tile(
        t("Deine größte Lücke"),
        isClear(weakest) && weakest.diff < 0 ? weakest.name : "–",
        isClear(weakest) && weakest.diff < 0
          ? t`wie ein Spieler mit ${ratingText(weakest)}`
          : t("kein Bereich fällt klar ab"),
        true,
      ),
    ),
  );

  page.append(
    chartCard(
      "staerke",
      t("Deine Stärke je Bereich"),
      [
        t`Je weiter eine Spitze nach außen reicht, desto stärker spielst du den Bereich. Die gestrichelte Linie sind deine Gegner mit im Schnitt ${Math.round(comparison.opp)} Punkten. Die Zahl sagt, welcher Wertung deine Leistung entspricht. Klick auf einen Bereich, um ihn zu üben.`,
        t`Deine Gegner haben im Schnitt ${Math.round(comparison.opp)} Punkte. Die letzte Spalte sagt, welcher Wertung dein Wert entspricht.`,
      ],
      () => strengthChart(comparison),
      () =>
        dataTable(
          [t("Bereich"), t("Kennzahl"), t("Du"), t("Deine Gegner"), t("Entspricht")],
          comparison.areas.map((area) => [
            area.name,
            area.what,
            formatMetric(area, area.mine),
            formatMetric(area, area.theirs),
            area.ok
              ? t`${ratingText(area)} (${ratingDiffText(area, comparison.opp)}, ungenau um ±${Math.max(10, roundTo10(area.err))})`
              : t("noch zu wenige Daten"),
          ]),
          2,
        ),
      rerender,
    ),
  );

  const mistakes = view.all ? comparison.mistakes : comparison.mistakes.slice(0, 7);

  page.append(
    el(
      "div",
      { class: "cols" },
      el(
        "div",
        { class: "grow1" },
        chartCard(
          "werte",
          t("Einzelwerte"),
          [t("Weiter rechts ist besser."), t("Höhere Werte sind besser.")],
          () => el("div", null, legend(true), dotChart(comparison.stats)),
          () =>
            dataTable(
              [t("Kennzahl"), t("Du"), t("Deine Gegner"), t("200 Punkte mehr")],
              comparison.stats.map((stat) => [
                stat.name,
                percent(stat.mine),
                percent(stat.theirs),
                stat.up == null ? "–" : percent(stat.up),
              ]),
            ),
          rerender,
        ),
      ),
      el(
        "div",
        { class: "grow1" },
        chartCard(
          "fehler",
          t("Fehler in 10 Partien"),
          [
            t(
              "Kürzere Balken sind besser. Ganz oben steht der Fehler, bei dem du am weitesten über deinen Gegnern liegst.",
            ),
            t(
              "Kleinere Zahlen sind besser. Ganz oben steht der Fehler, bei dem du am weitesten über deinen Gegnern liegst.",
            ),
          ],
          () =>
            el(
              "div",
              null,
              legend(false),
              pairChart(mistakes),
              comparison.mistakes.length > 7
                ? el(
                    "button",
                    {
                      class: "link",
                      onclick: () => {
                        view.all = !view.all;
                        rerender();
                      },
                    },
                    view.all ? t("Weniger zeigen") : t("Alle Fehlerarten zeigen"),
                  )
                : null,
            ),
          () =>
            dataTable(
              [t("Fehlerart"), t("Du"), t("Deine Gegner"), t("200 Punkte mehr")],
              comparison.mistakes.map((mistake) => [
                mistake.name,
                fmtNumber(mistake.mine, 1),
                fmtNumber(mistake.theirs, 1),
                mistake.up == null ? "–" : fmtNumber(mistake.up, 1),
              ]),
            ),
          rerender,
        ),
      ),
    ),
  );

  if (comparison.weeks.length > 1) {
    page.append(
      chartCard(
        "verlauf",
        t("Verlauf der Genauigkeit"),
        t("Durchschnitt je Woche, du und deine Gegner in denselben Partien."),
        () =>
          lineChart(
            [
              {
                name: t("Du"),
                color: MY_COLOR,
                points: comparison.weeks.map((week) => ({ t: week.t, y: week.mine, n: week.n })),
              },
              {
                name: t("Deine Gegner"),
                color: PEER_COLOR,
                points: comparison.weeks.map((week) => ({ t: week.t, y: week.theirs, n: week.n })),
              },
            ],
            {
              height: 220,
              yLabel: (value) => fmtPercent(value),
              tip: (point) => t`${percent(point.y)} (${point.n} Partien)`,
            },
          ),
        () =>
          dataTable(
            [t("Woche ab"), t("Partien"), t("Du"), t("Deine Gegner")],
            comparison.weeks
              .map((week) => [fmtDate(week.t), week.n, percent(week.mine), percent(week.theirs)])
              .reverse(),
          ),
        rerender,
      ),
    );
  }

  page.append(
    el(
      "div",
      { class: "card" },
      el("h3", null, t("So wird verglichen")),
      el(
        "p",
        { class: "muted small" },
        t(
          "Du bekommst Gegner mit fast gleicher Wertung zugelost. Darum sind deine eigenen Gegner die Vergleichsgruppe: gleiche Partien, gleiche Bedenkzeit, gleiche Prüfung durch Stockfish. ",
        ),
        t(
          "Bei der Genauigkeit zählen nur Züge aus offenen Stellungen mit einer Gewinnchance zwischen 10 und 90 %, denn in entschiedenen Stellungen macht jeder Spieler fast alles richtig. ",
        ),
        t(
          "Welcher Wertung ein Wert entspricht und was Spieler mit 200 Punkten mehr erreichen, ist aus 4.160 öffentlichen chess.com-Partien vom November 2026 geschätzt, ebenfalls mit Stockfish geprüft. chess.com rechnet anders, darum weichen die Zahlen von dort ab.",
        ),
        site === "lichess"
          ? t(
              " Für Lichess sind diese Schätzungen gröber, denn dort liegen die Wertungen meistens höher als bei chess.com. Der Vergleich mit deinen Gegnern stimmt trotzdem.",
            )
          : null,
      ),
    ),
  );
}

/** Kachel mit Überschrift, Wert und Hinweis. */
const tile = (label, value, note, isText) =>
  el(
    "div",
    { class: "tile static" },
    el("div", { class: "tile-label" }, label),
    el("div", { class: isText ? "big text" : "big" }, value),
    el("div", { class: "muted small" }, note),
  );

const percent = (value) => fmtNumber(value, 1) + t(" %");
const formatMetric = (metric, value) =>
  value == null ? "–" : metric.rate ? fmtNumber(value, 1) : percent(value);

/** Karte, die zwischen Grafik und Tabelle umschaltet. */
function chartCard(key, title, notes, chart, table, rerender) {
  const asTable = !!view.table[key];
  return el(
    "div",
    { class: "card cmp-card " + key },
    el(
      "div",
      { class: "cmp-top" },
      el("h3", null, title),
      el(
        "button",
        {
          class: "link inline small",
          onclick: () => {
            view.table[key] = !asTable;
            rerender();
          },
        },
        asTable ? t("Als Grafik") : t("Als Tabelle"),
      ),
    ),
    el("p", { class: "muted small" }, Array.isArray(notes) ? notes[+asTable] : notes),
    asTable ? table() : chart(),
  );
}

/** Dieselben Daten als Tabelle. textColumns = so viele Spalten links enthalten Text. */
const dataTable = (head, rows, textColumns = 1) =>
  el(
    "table",
    { class: "tbl cmp-tbl" },
    el(
      "thead",
      null,
      el(
        "tr",
        null,
        head.map((item, index) => el("th", { class: index < textColumns ? "" : "r" }, item)),
      ),
    ),
    el(
      "tbody",
      null,
      rows.map((row) =>
        el(
          "tr",
          null,
          row.map((item, index) => el("td", { class: index < textColumns ? "" : "r" }, item)),
        ),
      ),
    ),
  );

/** Legende. round = runde statt eckige Farbfelder. */
const legend = (round) =>
  el(
    "div",
    { class: "legend cmp-legend" },
    el(
      "span",
      null,
      el("i", { class: round ? "key rund" : "key", style: { background: MY_COLOR } }),
      t("Du"),
    ),
    el(
      "span",
      null,
      el("i", { class: round ? "key rund" : "key", style: { background: PEER_COLOR } }),
      t("Ähnlich starke Spieler"),
    ),
    el("span", null, el("i", { class: "key tick" }), t("Spieler mit 200 Punkten mehr")),
  );

let tooltip = null;

/** Zeigt genaue Zahlen beim Darüberfahren und beim Ansteuern mit der Tabulatortaste. */
function withTooltip(element, rows) {
  /** Füllt den Hinweis und setzt ihn neben die Maus oder das ausgewählte Element. */
  const show = (event) => {
    if (!tooltip) {
      tooltip = document.body.appendChild(el("div", { class: "cmp-tip" }));
    }

    tooltip.replaceChildren(
      ...rows.map(([value, label, background]) =>
        el(
          "div",
          null,
          background ? el("i", { class: "key", style: { background } }) : null,
          el("b", null, value),
          el("span", { class: "muted" }, " " + label),
        ),
      ),
    );

    tooltip.style.display = "block";
    const offsetWidth = tooltip.offsetWidth;
    const rect = element.getBoundingClientRect();
    const clientX = event.clientX || rect.left + rect.width / 2;
    const clientY = event.clientY || rect.top;

    tooltip.style.left = clamp(clientX + 14, 8, innerWidth - offsetWidth - 8) + "px";
    tooltip.style.top = clamp(clientY - tooltip.offsetHeight - 12, 8, innerHeight - 40) + "px";
  };

  const hide = () => {
    if (tooltip) {
      tooltip.style.display = "none";
    }
  };

  element.addEventListener("mousemove", show);
  element.addEventListener("mouseleave", hide);
  element.addEventListener("focus", show);
  element.addEventListener("blur", hide);
  element.tabIndex = 0;

  return element;
}

/** Maße des Netzdiagramms in Einheiten der viewBox: breit für den Computer, schmal für das Handy. */
const WEB_WIDE = { name: "wide", width: 734, height: 500, y: 272, radius: 205, gap: 20, value: 29 };
const WEB_NARROW = { name: "narrow", width: 344, height: 254, y: 138, radius: 84, gap: 12, value: 21 };

/** Punkt im Netz. 0 Grad ist oben, es geht im Uhrzeigersinn. */
const webPoint = (degrees, radius) => {
  const angle = ((degrees - 90) * Math.PI) / 180;
  return [radius * Math.cos(angle), radius * Math.sin(angle)];
};

/** Name, Wertung und Abstand zu den Gegnern außen an der Achse. Schmal steht jedes Wort in einer Zeile. */
function webLabel(area, degrees, size, opponent) {
  const [x, pointY] = webPoint(degrees, size.radius + size.gap);
  const anchor = Math.abs(x) < 1 ? "middle" : x > 0 ? "start" : "end";
  const lines = size === WEB_NARROW ? area.name.split(" ") : [area.name];
  const lineHeight = 15;
  const height = (lines.length - 1) * lineHeight + size.value;

  // Oben endet der Text über der Achse, unten beginnt er darunter, an den Seiten steht er mittig
  const share = pointY < -size.radius ? 1 : pointY > 0 ? 0 : 0.5;
  const y = pointY - share * height + (1 - share) * 8;

  // Unsichtbare Fläche hinter dem Text, damit auch ein Klick zwischen die Buchstaben zählt
  const boxWidth = size === WEB_NARROW ? 74 : 130;
  const boxX = anchor === "middle" ? x - boxWidth / 2 : anchor === "end" ? x - boxWidth : x;

  return [
    svg("rect", { class: "web-hit", x: boxX, y: y - 16, width: boxWidth, height: height + 22 }),
    svg(
      "text",
      { "text-anchor": anchor },
      lines.map((line, index) => svg("tspan", { class: "web-name", x, y: y + index * lineHeight }, line)),
      svg("tspan", { class: "web-value", x, y: y + height }, area.ok ? ratingText(area) : "–"),
      area.ok ? svg("tspan", { class: "web-diff", dx: 6 }, ratingDiffText(area, opponent)) : null,
    ),
  ];
}

/**
 * Netzdiagramm: je Bereich eine Achse, die Wertung ist der Abstand zur Mitte (dort liegt 0).
 * Eine Linie verbindet die eigenen Werte, die gestrichelte ist der Durchschnitt der Gegner.
 */
function webChart({ areas, opp }, size) {
  const highest = Math.max(opp, ...areas.filter((area) => area.ok).map((area) => area.eq)) * 1.05;
  const step = 360 / areas.length;
  const at = (index, rating) => webPoint(index * step, (size.radius * Math.max(0, rating)) / highest);
  const pathOf = (points) => "M" + points.map((point) => point.join(" ")).join("L");
  const outline = (rating) => pathOf(areas.map((_, index) => at(index, rating))) + "Z";

  // Fehlt ein Wert, bleibt die Linie dort offen
  const complete = areas.every((area) => area.ok);
  const line = complete
    ? pathOf(areas.map((area, index) => at(index, area.eq))) + "Z"
    : areas
        .map((area, index) => [index, (index + 1) % areas.length])
        .filter(([from, to]) => areas[from].ok && areas[to].ok)
        .map(([from, to]) => pathOf([at(from, areas[from].eq), at(to, areas[to].eq)]))
        .join("");

  return svg(
    "svg",
    {
      class: "web " + size.name,
      viewBox: `${-size.width / 2} ${-size.y} ${size.width} ${size.height}`,
      role: "group",
      "aria-label": t`Netzdiagramm: deine Stärke je Bereich, deine Gegner bei ${Math.round(opp)}`,
    },
    areas.map((_, index) => svg("path", { class: "web-grid", d: pathOf([[0, 0], at(index, highest)]) })),
    svg("path", { class: "web-peer", d: outline(opp) }),
    // Drei Lagen übereinander ergeben die Neonröhre: Schein, Farbe, heller Kern
    ["web-glow", "web-line", "web-core"].map((name) => svg("path", { class: name, d: line })),
    areas.map((area, index) => {
      const [cx, cy] = area.ok ? at(index, area.eq) : [0, 0];

      const link = svg(
        "a",
        {
          class: "web-area",
          href: area.href,
          "aria-label": t`${area.name}: ${area.ok ? `${ratingText(area)} (${ratingDiffText(area, opp)})` : t("noch zu wenige Daten")}, üben`,
        },
        // Unsichtbar, macht den Punkt leichter zu treffen
        area.ok ? svg("circle", { class: "web-hit", cx, cy, r: 20 }) : null,
        area.ok ? svg("circle", { class: "web-point", cx, cy, r: size === WEB_NARROW ? 4 : 5 }) : null,
        webLabel(area, index * step, size, opp),
      );

      return withTooltip(
        link,
        area.ok
          ? [
              [
                ratingText(area),
                t`entspricht dieser Wertung, ungenau um ±${Math.max(10, roundTo10(area.err))}`,
                MY_COLOR,
              ],
              [formatMetric(area, area.mine), t`du (${area.what})`],
              [formatMetric(area, area.theirs), t("deine Gegner")],
              ...(area.up != null ? [[formatMetric(area, area.up), t("Spieler mit 200 Punkten mehr")]] : []),
            ]
          : [[t("Noch zu wenige Daten"), `(${area.what})`]],
      );
    }),
  );
}

/** Netzdiagramm mit Legende. Welche der beiden Größen zu sehen ist, entscheidet css/compare.css. */
const strengthChart = (comparison) =>
  el(
    "div",
    null,
    webChart(comparison, WEB_WIDE),
    webChart(comparison, WEB_NARROW),
    el(
      "div",
      { class: "legend web-legend" },
      el("span", null, el("i", { class: "key own" }), t("Du")),
      el("span", null, el("i", { class: "key dash" }), t`Deine Gegner: ${Math.round(comparison.opp)}`),
    ),
  );

/** Eigener Wert und Wert der Gegner als Punkte auf einer Skala. */
function dotChart(stats) {
  const allValues = stats.flatMap((stat) => [stat.mine, stat.theirs, stat.up ?? stat.theirs]);
  const low = Math.floor((Math.min(...allValues) - 4) / 10) * 10;
  const high = Math.min(100, Math.ceil((Math.max(...allValues) + 3) / 10) * 10);
  const scale = (value) => (100 * (value - low)) / (high - low);
  const ticks = [];

  for (let i = low; i <= high; i += high - low > 50 ? 20 : 10) {
    ticks.push(i);
  }

  return el(
    "div",
    { class: "cmpdots" },
    stats.map((stat) =>
      withTooltip(
        el(
          "div",
          { class: "dot-row" },
          el(
            "div",
            { class: "dot-name" },
            el("span", null, stat.name),
            el(
              "span",
              { class: "r" },
              el("b", null, percent(stat.mine)),
              el("span", { class: "muted small" }, t` Gegner ${percent(stat.theirs)}`),
            ),
          ),
          el(
            "div",
            { class: "dot-plot" },
            ticks.map((tick) => el("i", { class: "cg", style: { left: scale(tick) + "%" } })),
            el("i", {
              class: "dline",
              style: {
                left: scale(Math.min(stat.mine, stat.theirs)) + "%",
                width: Math.abs(scale(stat.mine) - scale(stat.theirs)) + "%",
              },
            }),
            stat.up != null ? el("i", { class: "dtick", style: { left: scale(stat.up) + "%" } }) : null,
            el("i", { class: "dpt", style: { left: scale(stat.theirs) + "%", background: PEER_COLOR } }),
            el("i", { class: "dpt", style: { left: scale(stat.mine) + "%", background: MY_COLOR } }),
          ),
        ),
        [
          [percent(stat.mine), "du", MY_COLOR],
          [percent(stat.theirs), t("ähnlich starke Spieler"), PEER_COLOR],
          ...(stat.up != null ? [[percent(stat.up), t("Spieler mit 200 Punkten mehr")]] : []),
        ],
      ),
    ),
    el(
      "div",
      { class: "dot-axis" },
      ticks.map((tick) => el("span", { style: { left: scale(tick) + "%" } }, tick + t(" %"))),
    ),
  );
}

/** Zwei Balken je Fehlerart, eigene Fehler und die der Gegner. */
function pairChart(mistakes) {
  const maximum =
    Math.max(1, ...mistakes.flatMap((mistake) => [mistake.mine, mistake.theirs, mistake.up ?? 0])) * 1.02;
  const widthOf = (value) => (100 * value) / maximum + "%";

  return el(
    "div",
    { class: "pairs" },
    mistakes.map((mistake) =>
      withTooltip(
        el(
          "div",
          { class: "pair" },
          el(
            "div",
            { class: "dot-name" },
            el("a", { href: "#/fehler/" + mistake.cat }, mistake.name),
            el(
              "span",
              { class: "r" },
              el("b", null, fmtNumber(mistake.mine, 1)),
              el("span", { class: "muted small" }, t` Gegner ${fmtNumber(mistake.theirs, 1)}`),
            ),
          ),
          el(
            "div",
            { class: "pair-plot" },
            el("i", { style: { width: widthOf(mistake.mine), background: MY_COLOR } }),
            el("i", { style: { width: widthOf(mistake.theirs), background: PEER_COLOR } }),
            mistake.up != null ? el("i", { class: "dtick", style: { left: widthOf(mistake.up) } }) : null,
          ),
        ),
        [
          [fmtNumber(mistake.mine, 1), t("du in 10 Partien"), MY_COLOR],
          [fmtNumber(mistake.theirs, 1), t("ähnlich starke Spieler"), PEER_COLOR],
          ...(mistake.up != null ? [[fmtNumber(mistake.up, 1), t("Spieler mit 200 Punkten mehr")]] : []),
        ],
      ),
    ),
  );
}

/** Beim Seitenwechsel nötig, sonst bliebe der Hinweis stehen. */
export const hideTooltip = () => {
  if (tooltip) {
    tooltip.style.display = "none";
  }
};
