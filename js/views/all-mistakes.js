// all-mistakes.js
//
// Unterseite „Alle Fehler ansehen“ (#/fehler/alle): alle 14 Fehlerarten, Phasen, Tempo und Verlauf.

import { el } from "../core/dom.js";
import { t } from "../core/i18n.js";
import { capitalize, DAY, fmtDate, fmtNumber, fmtPercent, TIME_CLASSES } from "../core/util.js";
import { figurine, PIECE_NAME, winPercent } from "../analysis/notation.js";
import { MISTAKE_CATEGORIES, PHASE_LABELS, SEVERITY_LABELS } from "../analysis/mistakes.js";
import { store } from "../store/state.js";
import { progress } from "../store/analysis-queue.js";
import { lineChart } from "../components/charts.js";
import { RESULT_LABELS, timeClassChips } from "../components/game-table.js";

const view = { tc: "all", days: 0, cat: null };

/** Analysierte Partien, passend zum Filter. */
function collect(timeClass = "all", days = 0) {
  const oldest = days ? Date.now() / 1000 - days * DAY : 0;
  const entries = [];

  for (const game of store.games) {
    const analysis = store.analysis.get(game.id);
    if (
      analysis &&
      !analysis.skipped &&
      analysis.ev?.length &&
      !(timeClass !== "all" && game.tc !== timeClass) &&
      !(game.end < oldest)
    ) {
      entries.push({ g: game, a: analysis });
    }
  }

  return entries;
}

/** Zeichnet das Fehlerprofil. */
export function render(page, rerender) {
  const entryCount = collect().length;
  const analysisProgress = progress();

  page.append(
    el(
      "div",
      { class: "head" },
      el(
        "div",
        null,
        el("h1", null, t("Alle Fehler")),
        el(
          "div",
          { class: "muted" },
          t`${analysisProgress.done} von ${analysisProgress.total} Partien analysiert`,
        ),
      ),
      el(
        "div",
        { class: "row" },
        el(
          "div",
          { class: "chips" },
          [
            [0, t("Gesamt")],
            [30, t("30 Tage")],
            [7, t("7 Tage")],
          ].map(([days, label]) =>
            el(
              "button",
              {
                class: "chip" + (view.days === days ? " on" : ""),
                onclick: () => {
                  view.days = days;
                  rerender();
                },
              },
              label,
            ),
          ),
        ),
        timeClassChips(
          view.tc,
          (timeClass) => {
            view.tc = timeClass;
            rerender();
          },
          store.games.filter((game) => store.analysis.has(game.id)),
        ),
      ),
    ),
  );

  if (!entryCount) {
    page.append(
      el(
        "div",
        { class: "card center" },
        el("h2", null, t("Die Analyse läuft noch")),
        el(
          "p",
          { class: "muted" },
          t(
            "Sobald Stockfish die ersten Partien geprüft hat, erscheint hier dein Fehlerprofil. Den Fortschritt siehst du im Menü.",
          ),
        ),
      ),
    );
    return;
  }

  const entries = collect(view.tc, view.days);
  const items = entries.flatMap(({ g: game, a: analysis }) =>
    analysis.mistakes.map((mistake) => ({ ...mistake, g: game })),
  );
  const gameCount = entries.length || 1;
  const blunderCount = items.filter((item) => item.sev === "blunder").length;
  const isOther = (category) => MISTAKE_CATEGORIES[category].group === t("Sonstiges");
  const counts = countBy(items, (mistake) => mistake.cat).sort(
    (a, b) => isOther(a.key) - isOther(b.key) || b.n - a.n,
  );
  const topCategory = counts[0];
  const weekAgo = Date.now() / 1000 - 7 * DAY;
  const recent = entries.filter((entry) => entry.g.end >= weekAgo);
  const older = entries.filter((entry) => entry.g.end < weekAgo);

  /** Fehler pro Partie, auf Wunsch nur eine Art. */
  const mistakesPerGame = (entries, category) =>
    entries.length
      ? entries.reduce(
          (sum, entry) =>
            sum + entry.a.mistakes.filter((mistake) => !category || mistake.cat === category).length,
          0,
        ) / entries.length
      : NaN;

  /** Vergleicht die letzten 7 Tage mit davor. Zeigt erst ab 15 % Unterschied einen Pfeil. */
  const trend = (category) => {
    const now = mistakesPerGame(recent, category);
    const before = mistakesPerGame(older, category);

    if (!isFinite(now) || !isFinite(before) || recent.length < 5 || older.length < 5 || before === 0) {
      return null;
    }
    const change = (now - before) / before;

    if (change <= -0.15) {
      return el(
        "span",
        { class: "up small", title: t("In den letzten 7 Tagen seltener als davor") },
        "▼ " + fmtPercent(-change * 100),
      );
    }

    if (change >= 0.15) {
      return el(
        "span",
        { class: "down small", title: t("In den letzten 7 Tagen häufiger als davor") },
        "▲ " + fmtPercent(change * 100),
      );
    }

    return el("span", { class: "muted small" }, "≈");
  };

  page.append(
    el(
      "div",
      { class: "tiles" },
      tile(t("Analysierte Partien"), entries.length),
      tile(t("Fehler pro Partie"), fmtNumber(items.length / gameCount), trend(null)),
      tile(t("Davon Patzer pro Partie"), fmtNumber(blunderCount / gameCount)),
      tile(
        t("Dein häufigster Fehler"),
        topCategory ? MISTAKE_CATEGORIES[topCategory.key].label : "–",
        topCategory
          ? el(
              "span",
              { class: "muted small" },
              `${topCategory.n} × · ${fmtPercent((100 * topCategory.n) / items.length)}`,
            )
          : null,
        true,
      ),
    ),
  );

  // Fehlerarten links, Beispiele zur gewählten Art rechts
  const category = view.cat && counts.some((count) => count.key === view.cat) ? view.cat : topCategory?.key;
  const highestCount = Math.max(1, ...counts.map((count) => count.n));
  const examples = items
    .filter((item) => item.cat === category)
    .sort((a, b) => b.g.end - a.g.end || a.ply - b.ply);

  page.append(
    el(
      "div",
      { class: "cols" },
      el(
        "div",
        { class: "card grow2" },
        el("h3", null, t("Deine häufigsten Fehler")),
        el("p", { class: "muted small" }, t("Klick auf eine Zeile zeigt Beispiele aus deinen Partien.")),
        counts.map((count, index) =>
          el(
            "div",
            {
              class:
                "catrow click" +
                (isOther(count.key) && (index === 0 || !isOther(counts[index - 1].key)) ? " sep" : "") +
                (count.key === category ? " on" : ""),
              onclick: () => {
                view.cat = count.key;
                rerender();
              },
            },
            el(
              "div",
              { class: "catname" },
              el("b", null, MISTAKE_CATEGORIES[count.key].label),
              el("span", { class: "muted small" }, MISTAKE_CATEGORIES[count.key].group),
            ),
            el(
              "div",
              { class: "bar big" },
              el("i", {
                class: isOther(count.key) ? "d" : count.key.endsWith("Missed") ? "m" : "l",
                style: { width: (100 * count.n) / highestCount + "%" },
              }),
            ),
            el(
              "div",
              { class: "catnum" },
              el("b", null, count.n),
              el("span", { class: "muted small" }, fmtNumber(count.n / gameCount, 2) + t(" / Partie")),
              trend(count.key),
            ),
          ),
        ),
      ),
      category
        ? el(
            "div",
            { class: "card grow1" },
            el("h3", null, MISTAKE_CATEGORIES[category].label),
            el("p", { class: "muted" }, MISTAKE_CATEGORIES[category].desc),
            el("a", { class: "btn", href: "#/fehler/" + category }, t("Diese Fehler trainieren")),
            el("h4", null, t("Zuletzt passiert")),
            examples
              .slice(0, 7)
              .map((mistake) =>
                el(
                  "a",
                  { class: "ex", href: `#/partie/${encodeURIComponent(mistake.g.id)}?ply=${mistake.ply}` },
                  el("span", { class: "bdg " + mistake.sev }, SEVERITY_LABELS[mistake.sev]),
                  el(
                    "span",
                    null,
                    `${Math.floor(mistake.ply / 2) + 1}. ${figurine(mistake.san)}`,
                    el("span", { class: "muted" }, t` statt ${figurine(mistake.sanBest)}`),
                  ),
                  el(
                    "span",
                    { class: "muted small" },
                    t`${fmtDate(mistake.g.end).slice(0, 6)} gegen ${mistake.g.opp}`,
                  ),
                ),
              ),
          )
        : null,
    ),
  );

  const phaseCounts = countBy(items, (mistake) => mistake.phase);
  const fastCount = items.filter((item) => item.tags.includes("fast")).length;
  const timeTroubleCount = items.filter((item) => item.tags.includes("timeTrouble")).length;

  const lostPieces = countBy(
    items.filter((item) => ["hungMoved", "threatIgnored", "hungOther"].includes(item.cat) && item.piece),
    (mistake) => mistake.piece,
  );

  page.append(
    el(
      "div",
      { class: "cols" },
      el(
        "div",
        { class: "card grow1" },
        el("h3", null, t("In welcher Phase")),
        ["opening", "middle", "end"].map((item) => {
          const phaseCount = phaseCounts.find((phaseCount) => phaseCount.key === item)?.n || 0;
          return barRow(PHASE_LABELS[item], phaseCount, items.length);
        }),
      ),
      el(
        "div",
        { class: "card grow1" },
        el("h3", null, t("Tempo")),
        barRow(t("Sehr schnell gezogen (≤ 3 s)"), fastCount, items.length),
        barRow(t("In Zeitnot (< 30 s)"), timeTroubleCount, items.length),
        el(
          "p",
          { class: "muted small" },
          fastCount / (items.length || 1) > 0.25
            ? t(
                "Viele Fehler passieren bei schnellen Zügen. Kurz prüfen, was der Gegner droht, hilft hier am meisten.",
              )
            : t("Der Anteil deiner Fehler, die bei sehr schnellen Zügen oder in Zeitnot passieren."),
        ),
      ),
      el(
        "div",
        { class: "card grow1" },
        el("h3", null, t("Diese Figuren stellst du ein")),
        lostPieces.length
          ? lostPieces.map((piece) =>
              barRow(capitalize(t(PIECE_NAME[piece.key])), piece.n, lostPieces[0].n, true),
            )
          : el("p", { class: "muted" }, t("Noch keine Daten.")),
      ),
    ),
  );

  // Verlauf je Tag, bei mehr als 120 Tagen je Woche
  const bucketSize =
    (entries.length ? entries[0].g.end - entries.at(-1).g.end : 0) > 120 * DAY ? 7 * DAY : DAY;
  const buckets = new Map();

  for (const entry of entries) {
    const date = new Date(entry.g.end * 1000);

    date.setHours(12, 0, 0, 0);
    const time =
      bucketSize === DAY ? date.getTime() / 1000 : Math.floor(entry.g.end / bucketSize) * bucketSize;
    const bucket = buckets.get(time) || { t: time, n: 0, all: 0, cat: 0 };

    bucket.n++;
    bucket.all += entry.a.mistakes.length;
    bucket.cat += entry.a.mistakes.filter((mistake) => mistake.cat === category).length;
    buckets.set(time, bucket);
  }

  const chartPoints = [...buckets.values()].filter((bucket) => bucket.n >= 3).sort((a, b) => a.t - b.t);

  page.append(
    el(
      "div",
      { class: "card" },
      el("h3", null, t`Verlauf: Fehler pro Partie (${bucketSize === DAY ? t("pro Tag") : t("pro Woche")})`),
      lineChart(
        [
          {
            name: t("Alle Fehler"),
            color: "var(--bad)",
            points: chartPoints.map((point) => ({ t: point.t, y: point.all / point.n, n: point.n })),
          },
          ...(category
            ? [
                {
                  name: MISTAKE_CATEGORIES[category].label,
                  color: "var(--info)",
                  points: chartPoints.map((point) => ({ t: point.t, y: point.cat / point.n, n: point.n })),
                },
              ]
            : []),
        ],
        {
          height: 220,
          yLabel: (value) => fmtNumber(value, 1),
          tip: (point) => t`${fmtNumber(point.y, 2)} (${point.n} Partien)`,
        },
      ),
    ),
  );

  // Nicht gewonnen, obwohl die Gewinnchance einmal 90 % erreicht hatte
  const thrownWins = entries
    .filter(
      ({ g: game, a: analysis }) =>
        game.result !== "win" && analysis.ev.some((evaluation) => winPercent(evaluation, game.color) >= 90),
    )
    .slice(0, 12);

  const missedMates = items.filter((item) => item.cat === "mateMissed").length;

  page.append(
    el(
      "div",
      { class: "card" },
      el("h3", null, t("Verschenkte Gewinne")),
      el(
        "p",
        { class: "muted" },
        t`In ${
          entries.filter(
            ({ g: game, a: analysis }) =>
              game.result !== "win" &&
              analysis.ev.some((evaluation) => winPercent(evaluation, game.color) >= 90),
          ).length
        } analysierten Partien standest du klar auf Gewinn und hast nicht gewonnen. ${missedMates} Mal hast du ein Matt übersehen.`,
      ),
      el(
        "table",
        { class: "tbl" },
        el(
          "tbody",
          null,
          thrownWins.map(({ g: game, a: analysis }) => {
            const mistake =
              analysis.mistakes.find((mistake) => mistake.tags.includes("winThrown")) ||
              analysis.mistakes.slice().sort((a, b) => b.drop - a.drop)[0];
            return el(
              "tr",
              {
                class: "click",
                onclick: () => {
                  location.hash = `#/partie/${encodeURIComponent(game.id)}${mistake ? "?ply=" + mistake.ply : ""}`;
                },
              },
              el("td", null, el("span", { class: "res " + game.result }, RESULT_LABELS[game.result][0])),
              el(
                "td",
                null,
                game.opp,
                game.oppRating ? el("span", { class: "muted" }, ` (${game.oppRating})`) : null,
              ),
              el("td", { class: "muted" }, TIME_CLASSES[game.tc]),
              el(
                "td",
                null,
                mistake
                  ? `${Math.floor(mistake.ply / 2) + 1}. ${figurine(mistake.san)}: ${MISTAKE_CATEGORIES[mistake.cat].label}`
                  : "",
              ),
              el("td", { class: "r muted" }, fmtDate(game.end)),
            );
          }),
        ),
      ),
    ),
  );
}

/** Zählt Einträge je Schlüssel, häufigste zuerst. */
function countBy(items, keyOf) {
  const counts = new Map();

  for (const item of items) {
    const key = keyOf(item);
    counts.set(key, (counts.get(key) || 0) + 1);
  }

  return [...counts.entries()].map(([key, value]) => ({ key, n: value })).sort((a, b) => b.n - a.n);
}

/** Kachel mit Überschrift, Wert und Hinweis. */
const tile = (label, value, note, isText) =>
  el(
    "div",
    { class: "tile static" },
    el("div", { class: "tile-label" }, label),
    el("div", { class: isText ? "big text" : "big" }, value),
    note || null,
  );

/** Zeile mit Balken. absolute = Zahl statt Prozent. */
const barRow = (label, value, total, absolute) =>
  el(
    "div",
    { class: "barrow" },
    el("span", null, label),
    el(
      "div",
      { class: "bar" },
      el("i", { class: "l", style: { width: (total ? (100 * value) / total : 0) + "%" } }),
    ),
    el("b", null, absolute ? value : fmtPercent(total ? (100 * value) / total : 0)),
  );
