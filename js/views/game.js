// game.js
//
// Seite einer einzelnen Partie: Brett, Zugliste, Bewertungskurve, Auswertung und Erklärungen.

import { el, svg } from "../core/dom.js";
import { t } from "../core/i18n.js";
import { onKeys } from "../core/shortcuts.js";
import { siteOf } from "../core/sites.js";
import { fmtDateTime, fmtNumber, timeClassName } from "../core/util.js";
import { dbPut } from "../core/database.js";
import { GRADE_COLORS, gradeIcon } from "../core/icons.js";
import { figurine, formatEval, lineText, winPercent } from "../analysis/notation.js";
import { MISTAKE_CATEGORIES, mistakeText } from "../analysis/mistakes.js";
import { movesOf, pvList } from "../analysis/game-analysis.js";
import { gapBetweenTopTwo } from "../analysis/uci.js";
import {
  accuracyRange,
  countGrades,
  estimateRating,
  findSacrifice,
  gameAccuracy,
  GRADE_KEYS,
  gradeMoves,
  GRADES,
  MARKED_GRADES,
  phaseBounds,
} from "../analysis/grades.js";
import { ENGINE_LABELS, engineInfo, fullEngineSettled } from "../engine/stockfish-loader.js";
import { trainerEngine } from "../engine/engine.js";
import { on, store } from "../store/state.js";
import { myName, saveSettings } from "../store/games.js";
import {
  analyzeFirst,
  canAnalyze,
  isAnalyzed,
  isReanalysisQueued,
  requestReanalysis,
} from "../store/analysis-queue.js";
import { RESULT_LABELS } from "../components/game-table.js";
import { Board } from "../components/board.js";
import { createExplorer } from "../components/explorer.js";
import { createLinePlayer } from "../components/line-player.js";
import { explainPly } from "../explain/explain.js";
import { whyBox } from "../components/why-box.js";
import { courseHead, courseSplit } from "../components/course-notes.js";
import { compareWithCourse } from "../training/course-compare.js";
import { brilliantText, resolveSacrifice } from "../explain/brilliant-text.js";

const GRADE_TEXTS = {
  brilliant: t("brillant"),
  great: t("großartig"),
  best: t("der beste Zug"),
  excellent: t("ausgezeichnet"),
  good: t("gut"),
  book: t("Theorie##im Satz"),
  inaccuracy: t("eine Ungenauigkeit"),
  mistake: t("ein Fehler"),
  miss: t("eine verpasste Chance"),
  blunder: t("ein Patzer"),
};

const GRADE_COMMENTS = {
  great: t(
    "Der einzige Zug, der hier wirklich funktioniert. Jeder andere Zug wäre deutlich schlechter gewesen.",
  ),
  best: t("Genau diesen Zug hätte auch Stockfish gespielt."),
  excellent: t("Fast so gut wie der beste Zug."),
  good: t("Ein solider Zug. Es gab aber noch etwas Genaueres."),
  book: t("Ein bekannter Zug aus der Eröffnungstheorie."),
};

const BAD_GRADES = ["inaccuracy", "mistake", "miss", "blunder"];

/**
 * Zeichnet die Seite einer Partie. param = Kennung der Partie, query.ply = Fehler, bei dem sie aufgehen soll.
 * Ein Halbzug (ply) ist der Zug einer Seite. fens[ply] ist die Stellung nach ply Halbzügen.
 */
export function render(page, rerender, param, query) {
  const game = store.byId.get(decodeURIComponent(param || ""));

  if (!game) {
    page.append(
      el(
        "div",
        { class: "card center" },
        el("h2", null, t("Partie nicht gefunden")),
        el("a", { class: "link", href: "#/partien" }, t("Zur Partienliste")),
      ),
    );
    return;
  }

  let moves;

  try {
    moves = movesOf(game);
  } catch {
    moves = [];
  }

  const fens = moves.length
    ? [moves[0].before, ...moves.map((move) => move.after)]
    : ["rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"];
  let analysis = isAnalyzed(game) ? store.analysis.get(game.id) : null;

  if (analysis?.skipped) {
    analysis = null;
  }
  let mistakesByPly = new Map((analysis?.mistakes || []).map((mistake) => [mistake.ply, mistake]));
  let ply = query.ply != null ? Math.min(+query.ply + 1, moves.length) : 0;
  let showBest = false;
  let isClosed = false;
  let tab = query.ply != null ? "moves" : "sum";
  let grades = analysis ? gradeMoves(moves, analysis, analysis.gp || {}) : null;
  const summaryBox = el("div");
  const opponentColor = game.color === "w" ? "b" : "w";
  const bounds = phaseBounds(moves);
  let showAllGrades = false;
  const sacrificeCache = new Map();

  /** Ring mit der Genauigkeit in Prozent. */
  const accuracyRing = (value, isMine) => {
    const circumference = 2 * Math.PI * 40;
    const share = value == null ? 0 : value / 100;

    return el(
      "div",
      { class: "ring" + (isMine ? " mine" : "") },
      svg(
        "svg",
        { viewBox: "0 0 100 100" },
        svg("circle", {
          cx: 50,
          cy: 50,
          r: 40,
          fill: "none",
          stroke: "var(--track)",
          "stroke-width": 9,
        }),
        svg("circle", {
          cx: 50,
          cy: 50,
          r: 40,
          fill: "none",
          stroke: isMine ? "var(--me)" : "var(--peer)",
          "stroke-width": 9,
          "stroke-linecap": "round",
          "stroke-dasharray": `${circumference * share} ${circumference}`,
          transform: "rotate(-90 50 50)",
        }),
      ),
      el("b", null, value == null ? "–" : fmtNumber(value, 1)),
    );
  };

  /** Reiter „Auswertung“: Genauigkeit, Zugarten und Phasen für beide Spieler. */
  function drawSummary() {
    summaryBox.replaceChildren();
    if (!analysis || !grades) {
      return;
    }
    const accuracy = gameAccuracy(analysis, game.color);
    const opponentAccuracy = gameAccuracy(analysis, opponentColor);
    const myCounts = countGrades(grades, moves, game.color);
    const opponentCounts = countGrades(grades, moves, opponentColor);
    const shownGrades = showAllGrades
      ? GRADE_KEYS
      : ["brilliant", "great", "best", "mistake", "miss", "blunder"];
    const countCell = (count, grade) =>
      el("b", { class: count ? "" : "nil", style: count ? { color: GRADE_COLORS[grade] } : null }, count);

    /** Balken mit der Genauigkeit in einer Phase. */
    const phaseBar = (accuracy, isMine) =>
      el(
        "div",
        { class: "phbar" + (isMine ? " mine" : "") },
        el("i", { style: { width: (accuracy ?? 0) + "%" } }),
      );

    /** Zeile für eine Phase: Gegner links, man selbst rechts. */
    const phaseRow = (label, from, to) => {
      const theirs = accuracyRange(analysis, opponentColor, from, to);
      const mine = accuracyRange(analysis, game.color, from, to);
      if (theirs == null && mine == null) {
        return null;
      }

      return el(
        "div",
        { class: "ph2" },
        el("span", { class: "ph-num" }, theirs == null ? "–" : fmtNumber(theirs, 1)),
        phaseBar(theirs, false),
        el("span", { class: "ph-name" }, label),
        phaseBar(mine, true),
        el("span", { class: "ph-num me" }, mine == null ? "–" : fmtNumber(mine, 1)),
      );
    };

    /** Kasten mit Name, Ring und geschätzter Spielstärke. */
    const accuracyBox = (name, rating, color, accuracy, isMine) =>
      el(
        "div",
        { class: "accbox" + (isMine ? " mine" : "") },
        el(
          "div",
          { class: "acc-name" },
          el("span", { class: "colorpip " + color }),
          el("b", null, name),
          el("span", { class: "muted" }, rating || ""),
          isMine ? el("span", { class: "you" }, t("DU")) : null,
        ),
        el(
          "div",
          { class: "acc-row" },
          accuracyRing(accuracy, isMine),
          el(
            "div",
            { class: "acc-meta" },
            el("div", { class: "muted small" }, t("Genauigkeit")),
            el("div", { class: "acc-elo" }, el("b", null, estimateRating(accuracy, rating) ?? "–")),
            el("div", { class: "muted small" }, t("Elo, geschätzt")),
          ),
        ),
      );

    summaryBox.append(
      el(
        "div",
        { class: "card gsum" },
        el(
          "div",
          { class: "acc2" },
          accuracyBox(game.opp, game.oppRating, opponentColor, opponentAccuracy, false),
          accuracyBox(myName(game), game.myRating, game.color, accuracy, true),
        ),
        el(
          "div",
          { class: "gs-table" },
          shownGrades.map((grade) =>
            el(
              "div",
              { class: "gs-grade" },
              countCell(opponentCounts[grade], grade),
              el("span", { class: "gs-name" }, gradeIcon(grade, 26), GRADES[grade].label),
              countCell(myCounts[grade], grade),
            ),
          ),
          el(
            "button",
            {
              class: "gs-more",
              onclick: () => {
                showAllGrades = !showAllGrades;
                drawSummary();
              },
            },
            showAllGrades ? t("Weniger zeigen") : t("Alle Zugarten zeigen"),
          ),
        ),
        el("div", { class: "ph-title" }, t("Genauigkeit nach Phase")),
        phaseRow(t("Eröffnung"), 0, bounds.mid),
        phaseRow(t("Mittelspiel"), bounds.mid, bounds.end),
        phaseRow(t("Endspiel"), bounds.end, moves.length),
        el(
          "div",
          { class: "muted small", style: { marginTop: "16px" } },
          analysis.gp
            ? t(
                "Genauigkeit, Spielstärke und Einstufung der Züge sind eigene Schätzungen mit Stockfish. Sie weichen von chess.com ab.",
              )
            : t("Stockfish sucht noch nach großartigen Zügen …"),
        ),
        engineNote(accuracy),
      ),
    );
  }

  /** Womit wurde geprüft? Dazu der Knopf für die volle Version. */
  function engineNote(accuracy) {
    return el(
      "div",
      { class: "muted small enginenote" },
      t`Geprüft mit Stockfish 19, ${ENGINE_LABELS[analysis.sf || "lite"]}, Tiefe ${analysis.depth}. `,
      analysis.vor?.acc != null && accuracy != null
        ? t`Mit Lite waren es für dich ${fmtNumber(analysis.vor.acc)} % und ${analysis.vor.n} Fehler, jetzt ${fmtNumber(accuracy)} % und ${analysis.mistakes.length} Fehler.`
        : null,
      engineInfo.kind !== "voll" || analysis.sf === "voll"
        ? null
        : isReanalysisQueued(game.id)
          ? t("Die volle Version prüft gerade …")
          : el(
              "button",
              {
                class: "link inline",
                onclick: () => {
                  requestReanalysis(game.id);
                  drawSummary();
                },
              },
              t("Mit der vollen Version neu prüfen"),
            ),
    );
  }

  /** Sucht großartige Züge: Wie weit liegt der zweitbeste Zug hinter dem besten? */
  async function loadGaps() {
    const current = analysis;
    const currentGrades = grades;
    const isOutdated = () => isClosed || analysis !== current;

    if (!current || current.gp) {
      return;
    }
    const gaps = {};

    // Das Ergebnis wird gespeichert, deshalb nicht mit Lite vorgreifen
    await fullEngineSettled();

    try {
      for (let i = 0; i < moves.length; i++) {
        if (isOutdated()) {
          return;
        }
        if (currentGrades[i].grade === "best") {
          gaps[i] = gapBetweenTopTwo(await trainerEngine().top2(moves[i].before, 12));
        }
      }
    } catch {
      return;
    }

    if (!isOutdated()) {
      current.gp = gaps;
      await saveGaps(current);

      if (!isOutdated()) {
        grades = gradeMoves(moves, current, gaps);
        if (!explorer.active) {
          draw();
        }
      }
    }
  }

  const saveGaps = async (record) => {
    if (store.analysis.get(game.id) === record) {
      await dbPut("analysis", record);
    }
  };

  /** Erklärung zu einem brillanten Zug. Die genaue Zugfolge rechnet Stockfish bei Bedarf nach. */
  function brilliantNote(index) {
    const move = moves[index];

    if (!sacrificeCache.has(index)) {
      const found =
        (move.color === game.color && analysis.br?.find((known) => known.ply === index)) ||
        findSacrifice(move);
      sacrificeCache.set(index, found || null);

      if (found && found.line == null) {
        resolveSacrifice(found, move)
          .then((result) => {
            if (result && move.color === game.color && analysis.br?.includes(found)) {
              saveGaps(analysis);
            }
            if (!isClosed && ply === index + 1 && !explorer.active) {
              draw();
            }
          })
          .catch(() => {});
      }
    }

    const sacrifice = sacrificeCache.get(index);
    if (!sacrifice) {
      return t(
        "Ein Opfer, das der Gegner nicht ungestraft annehmen kann. Es war der beste Zug in der Stellung.",
      );
    }

    try {
      return brilliantText(sacrifice, move, {
        me: move.color === game.color,
        reply: analysis.ev[index + 1]?.b,
        evAfter: analysis.ev[index + 1],
      });
    } catch {
      return t("Ein Opfer, das der Gegner nicht ungestraft annehmen kann.");
    }
  }

  const explanations = new Map();

  /** Erklärung zu einem Halbzug, einmal berechnet und dann gemerkt. */
  const explanationFor = (index) => {
    if (!explanations.has(index)) {
      explanations.set(index, explainPly(game, index, { rec: analysis, moves }));
    }
    return explanations.get(index);
  };

  const boardBox = el("div", { class: "board-wrap" });
  const evalbar = el("div", { class: "evalbar" }, el("i"), el("span"));
  const board = new Board(boardBox, { orientation: game.color });
  const reviewInfo = el("div", { class: "review-info" });
  const moveList = el("div", { class: "moves" });
  const evalgraph = el("div", { class: "evalgraph" });
  const tabs = el("div", { class: "chips rtabs" });
  const courseBox = el("div");
  const movesCard = el("div", { class: "card pad0 movescard" }, courseBox, moveList);

  /** Leiste mit Name, Wertung und Genauigkeit über und unter dem Brett. */
  const playerStrip = (name, rating, color, isMine) => {
    const accpill = el("span", { class: "accpill" });

    const pstrip = el(
      "div",
      { class: "pstrip" },
      el("span", { class: "avatar " + color }, (name || "?")[0].toUpperCase()),
      el("b", null, name),
      el("span", { class: "muted" }, rating || ""),
      accpill,
    );

    pstrip.setAcc = () => {
      const accuracy = analysis ? gameAccuracy(analysis, color) : null;
      accpill.style.display = accuracy == null ? "none" : "";
      accpill.textContent = accuracy == null ? "" : fmtNumber(accuracy, 1) + t(" %");
      accpill.classList.toggle("mine", !!isMine);
    };

    return pstrip;
  };

  const myStrip = playerStrip(myName(game), game.myRating, game.color, true);
  const opponentStrip = playerStrip(game.opp, game.oppRating, opponentColor, false);

  /** Bewertungsbalken. chance = Gewinnchance von Weiß, null blendet ihn aus. */
  function setEvalBar(chance, label) {
    if (chance == null) {
      evalbar.style.visibility = "hidden";
      return;
    }

    evalbar.style.visibility = "";
    evalbar.firstChild.style.height = (game.color === "w" ? chance : 100 - chance) + "%";
    evalbar.firstChild.className = game.color === "w" ? "white" : "black";
    evalbar.className = "evalbar " + (game.color === "w" ? "bg-black" : "bg-white");
    evalbar.lastChild.textContent = (label || "").replace(/^[+−]/, "");
  }

  const explorer = createExplorer({
    board,
    onChange: (info, chance) =>
      setEvalBar(
        chance ?? (analysis ? winPercent(analysis.ev[ply], "w") : null),
        info.over ? "" : info.ev ? formatEval(info.ev) : "",
      ),
    onExit: () => draw(),
  });

  const linePlayer = createLinePlayer({ board, onExit: () => draw() });

  /** Spielt eine Zugfolge aus der Erklärung auf dem Brett ab. */
  const play = (line, title, color) => {
    const startPly = line.fen === fens[ply] ? ply : ply - 1;
    const move = moves[startPly - 1];
    explorer.exit(true);
    linePlayer.start(line, { title, color, last: move ? move.from + move.to : null });
    setEvalBar(null);
    updatePanels();
  };

  // Zug auf dem Brett: Variante fortsetzen, in der Partie weitergehen oder eine neue Variante beginnen
  board.onMove = (move) => {
    if (explorer.active) {
      return explorer.push(move);
    }

    if (linePlayer.active) {
      const position = linePlayer.current();
      linePlayer.exit(true);
      tab = "moves";
      explorer.start(position.fen, { last: position.last, move });

      return updatePanels();
    }

    if (move.alt) {
      tab = "moves";

      explorer.start(fens[ply - 1], {
        last: ply > 1 ? moves[ply - 2].from + moves[ply - 2].to : null,
        ev: analysis?.ev[ply - 1],
        move: { from: move.from, to: move.to, promotion: move.promotion },
      });

      return updatePanels();
    }

    const nextMove = moves[ply];

    if (
      nextMove &&
      nextMove.from === move.from &&
      nextMove.to === move.to &&
      (nextMove.promotion || "") === (move.promotion || "")
    ) {
      return goTo(ply + 1);
    }

    tab = "moves";

    explorer.start(fens[ply], {
      last: ply > 0 ? moves[ply - 1].from + moves[ply - 1].to : null,
      ev: analysis?.ev[ply],
      move,
    });

    updatePanels();
  };

  /** Springt zu einem Halbzug. */
  const goTo = (target) => {
    explorer.exit(true);
    linePlayer.exit(true);
    ply = Math.max(0, Math.min(moves.length, target));
    tab = "moves";
    draw();
  };

  // Knöpfe unter dem Brett
  const nav = el(
    "div",
    { class: "nav navbar" },
    el("button", { onclick: () => goTo(0), title: t("Anfang") }, "⏮"),
    el(
      "button",
      {
        onclick: () =>
          explorer.active ? explorer.back() : linePlayer.active ? linePlayer.step(-1) : goTo(ply - 1),
        title: t("Zurück (Pfeil links)"),
      },
      "◀",
    ),
    el(
      "button",
      {
        onclick: () => (linePlayer.active ? linePlayer.step(1) : goTo(ply + 1)),
        title: t("Vor (Pfeil rechts)"),
      },
      "▶",
    ),
    el("button", { onclick: () => goTo(moves.length), title: t("Ende") }, "⏭"),
    el(
      "button",
      {
        class: "ghost",
        onclick: () => {
          const nextMistake = [...mistakesByPly.keys()].sort((a, b) => a - b).find((item) => item + 1 > ply);
          if (nextMistake != null) {
            goTo(nextMistake + 1);
          }
        },
      },
      t("Nächster Fehler ▸"),
    ),
  );

  // Aufbau der Seite
  page.append(
    el(
      "div",
      { class: "head" },
      el(
        "div",
        null,
        el("h1", null, t`Partie gegen ${game.opp}`),
        el(
          "div",
          { class: "muted" },
          el("span", { class: "res " + game.result }, RESULT_LABELS[game.result][0]),
          ` ${RESULT_LABELS[game.result]} · ${game.me ? "Paris 1858" : `${timeClassName(game)} · ${fmtDateTime(game.end)}`} · ${t(game.opening)}`,
        ),
      ),
      el(
        "div",
        { class: "row" },
        game.url
          ? el(
              "a",
              { class: "btn ghost", href: game.url, target: "_blank", rel: "noopener" },
              siteOf(game) === "lichess" ? t("Auf Lichess öffnen") : t("Auf chess.com öffnen"),
            )
          : null,
        el("a", { class: "btn ghost", href: "#/partien" }, t("Zurück")),
      ),
    ),
    el(
      "div",
      { class: "review rv2" },
      el(
        "div",
        { class: "board-col" },
        opponentStrip,
        el("div", { class: "board-row" }, evalbar, boardBox),
        myStrip,
        nav,
        el(
          "label",
          { class: "switch" },
          el("input", {
            type: "checkbox",
            checked: !!store.settings.bestArrows,
            onchange: (event) => {
              saveSettings({ bestArrows: event.target.checked });
              draw();
            },
          }),
          el("i"),
          el(
            "span",
            null,
            el("b", null, t("Beste Züge zeigen")),
            el("span", { class: "muted small" }, t(" Grüner Pfeil bei jedem Zug, der nicht der beste war")),
          ),
        ),
        el(
          "div",
          { class: "muted small tryhint" },
          t(
            "Tipp: Du kannst jeden legalen Zug ausprobieren. Zieh für die Seite am Zug weiter, oder nimm eine Figur der Seite, die gerade gezogen hat, um statt des gespielten Zugs einen anderen zu spielen.",
          ),
        ),
      ),
      el(
        "div",
        { class: "side-col" },
        tabs,
        el("div", { class: "card pad0 graphcard" }, evalgraph),
        explorer.el,
        linePlayer.el,
        reviewInfo,
        movesCard,
        summaryBox,
      ),
    ),
  );

  /** Bewertungskurve mit Phasen und Punkten für besondere Züge. */
  function drawGraph() {
    evalgraph.replaceChildren();
    if (!analysis) {
      return;
    }
    const width = 600;
    const height = 120;
    const lastIndex = fens.length - 1 || 1;
    const scaleX = (index) => (index / lastIndex) * width;
    const scaleY = (index) => height - (winPercent(analysis.ev[index], "w") / 100) * height;
    const curve = fens.map((_, i) => `L${scaleX(i).toFixed(1)} ${scaleY(i).toFixed(1)}`).join(" ");

    const svgElement = svg(
      "svg",
      { viewBox: `0 0 ${width} ${height}`, preserveAspectRatio: "none" },
      svg("rect", { class: "eg-fill", x: 0, y: 0, width, height, fill: "var(--eval-black)" }),
      svg("path", {
        class: "eg-fill",
        d: `M0 ${height} ${curve} L${width} ${height} Z`,
        fill: "var(--eval-white)",
      }),
      svg("path", { class: "eg-line", d: "M" + curve.slice(1), "vector-effect": "non-scaling-stroke" }),
      svg("line", {
        x1: 0,
        x2: width,
        y1: height / 2,
        y2: height / 2,
        stroke: "var(--muted)",
        "stroke-width": 1,
        "stroke-dasharray": "3 4",
        "vector-effect": "non-scaling-stroke",
      }),
    );

    const overlays = [];

    for (const [label, start] of [
      [t("Mittelspiel"), bounds.mid],
      [t("Endspiel"), bounds.end],
    ]) {
      if (start > 0 && start < lastIndex) {
        svgElement.append(
          svg("line", {
            x1: scaleX(start),
            x2: scaleX(start),
            y1: 0,
            y2: height,
            stroke: "var(--muted)",
            "stroke-width": 1,
            "vector-effect": "non-scaling-stroke",
          }),
        );
        // Ganz rechts wäre die Beschriftung abgeschnitten
        if (start / lastIndex < 0.85) {
          overlays.push(
            el("span", { class: "phase-lbl", style: { left: (start / lastIndex) * 100 + "%" } }, label),
          );
        }
      }
    }

    (grades || []).forEach((grade, index) => {
      if (["brilliant", "great", "mistake", "miss", "blunder"].includes(grade.grade)) {
        overlays.push(
          el("i", {
            class: "gdot",
            title: GRADES[grade.grade].label,
            style: {
              left: ((index + 1) / lastIndex) * 100 + "%",
              top: (scaleY(index + 1) / height) * 100 + "%",
              background: GRADE_COLORS[grade.grade],
            },
          }),
        );
      }
    });

    svgElement.append(
      svg("line", {
        x1: scaleX(ply),
        x2: scaleX(ply),
        y1: 0,
        y2: height,
        stroke: "var(--accent-line)",
        "stroke-width": 2.5,
        "vector-effect": "non-scaling-stroke",
      }),
    );

    svgElement.addEventListener("click", (event) => {
      const rect = svgElement.getBoundingClientRect();
      goTo(Math.round(((event.clientX - rect.left) / rect.width) * lastIndex));
    });

    evalgraph.append(
      ...overlays.filter((overlay) => overlay.classList.contains("phase-lbl")),
      el(
        "div",
        { class: "eg-plot" },
        svgElement,
        ...overlays.filter((overlay) => overlay.classList.contains("gdot")),
      ),
    );
  }

  /** Zugliste mit den Symbolen der Zugbewertung und dem Vergleich mit dem Eröffnungskurs. */
  function drawMoves() {
    moveList.replaceChildren();
    const comparison = compareWithCourse(game);
    const split = courseSplit(comparison);
    courseBox.replaceChildren(courseHead(comparison));

    // Der Kasten steht vor einem abweichenden Zug von Weiß und unter einem von Schwarz.
    // Am Ende des Kurses steht er unter dem letzten Kurszug.
    const splitRow = Math.floor((comparison.kind === "end" ? comparison.ply - 1 : comparison.ply) / 2) * 2;
    const isSplitBefore = comparison.kind !== "end" && comparison.ply % 2 === 0;

    for (let i = 0; i < moves.length; i += 2) {
      const mrow = el("div", { class: "mrow" }, el("span", { class: "no" }, i / 2 + 1));

      for (const item of [i, i + 1]) {
        if (!moves[item]) {
          mrow.append(el("span"));
          continue;
        }

        const grade = grades?.[item]?.grade;

        mrow.append(
          el(
            "span",
            {
              class:
                "mv" + (ply === item + 1 ? " cur" : "") + (comparison.onCourse?.[item] ? " on-course" : ""),
              onclick: () => goTo(item + 1),
            },
            figurine(moves[item].san),
            grade && MARKED_GRADES.has(grade) ? gradeIcon(grade, 17, GRADES[grade].label) : null,
          ),
        );
      }

      if (split && i === splitRow) {
        moveList.append(...(isSplitBefore ? [split, mrow] : [mrow, split]));
      } else {
        moveList.append(mrow);
      }
    }
  }

  /** Blendet die Karten je nach Reiter ein und aus. */
  function updatePanels() {
    const hasAnalysis = !!analysis;

    if (!hasAnalysis) {
      tab = "moves";
    }

    tabs.replaceChildren(
      ...(hasAnalysis
        ? [
            ["sum", t("Auswertung")],
            ["moves", t("Züge")],
          ].map(([value, label]) =>
            el(
              "button",
              {
                class: "chip" + (tab === value ? " on" : ""),
                onclick: () => {
                  if (value === "sum") {
                    explorer.exit(true);
                    linePlayer.exit(true);
                  }

                  tab = value;
                  draw();
                },
              },
              label,
            ),
          )
        : []),
    );

    summaryBox.style.display = tab === "sum" ? "" : "none";
    reviewInfo.style.display = tab === "moves" && !explorer.active && !linePlayer.active ? "" : "none";
    movesCard.style.display = tab === "moves" ? "" : "none";
    const currentMove = moveList.querySelector(".cur");

    if (currentMove && tab === "moves") {
      const offset = currentMove.offsetTop - moveList.offsetTop;
      if (offset < moveList.scrollTop || offset > moveList.scrollTop + moveList.clientHeight - 34) {
        moveList.scrollTop = offset - moveList.clientHeight / 2;
      }
    }
  }

  /** Zeichnet alles für den aktuellen Halbzug neu. */
  function draw() {
    if (explorer.active || linePlayer.active) {
      return updatePanels();
    }
    const move = ply > 0 ? moves[ply - 1] : null;
    const mistake = move ? mistakesByPly.get(ply - 1) : null;
    const arrows = [];
    const grade = move && grades ? grades[ply - 1].grade : null;
    const badge = grade ? { sq: move.to, node: gradeIcon(grade) } : null;
    const playedUci = move ? move.from + move.to + (move.promotion || "") : null;

    // Pfeile: grün = wäre besser gewesen, blau = bester Zug jetzt, rot = was jetzt droht
    if (store.settings.bestArrows && move && analysis?.ev[ply - 1]?.b) {
      if (analysis.ev[ply - 1].b !== playedUci && grade !== "brilliant") {
        arrows.push({ uci: analysis.ev[ply - 1].b, color: "var(--good)" });
      }
    } else if (mistake) {
      arrows.push({ uci: mistake.best, color: "var(--good)" });
    } else if (grade && BAD_GRADES.includes(grade) && analysis.ev[ply - 1]?.b) {
      arrows.push({ uci: analysis.ev[ply - 1].b, color: "var(--good)" });
    } else if (showBest && analysis?.ev[ply]?.b) {
      arrows.push({ uci: analysis.ev[ply].b, color: "var(--info)" });
    }

    const isBadMove = !!grade && BAD_GRADES.includes(grade) && !!analysis.ev[ply - 1]?.b;
    const explanation = move && analysis && (mistake || isBadMove) ? explanationFor(ply - 1) : null;

    if (explanation?.threatLine) {
      arrows.push({
        uci: explanation.threatLine.ucis[0],
        color: explanation.me ? "var(--bad)" : "var(--info)",
      });
    }

    // alt: Statt des gespielten Zugs lässt sich auch ein anderer versuchen
    board.set(fens[ply], {
      lastMove: move ? move.from + move.to : null,
      arrows,
      badge,
      movable: true,
      alt: move ? { fen: fens[ply - 1], from: move.from, to: move.to } : null,
    });

    if (analysis) {
      setEvalBar(winPercent(analysis.ev[ply], "w"), formatEval(analysis.ev[ply]));
    } else {
      setEvalBar(null);
    }

    myStrip.setAcc();
    opponentStrip.setAcc();
    reviewInfo.replaceChildren();
    const evalChip = (text) => el("span", { class: "evchip" }, text);

    if (analysis) {
      if (mistake) {
        const category = MISTAKE_CATEGORIES[mistake.cat];

        const badGrade =
          grade && BAD_GRADES.includes(grade)
            ? grade
            : mistake.sev === "blunder"
              ? "blunder"
              : mistake.sev === "missed"
                ? "miss"
                : "mistake";

        reviewInfo.append(
          el(
            "div",
            { class: "card coach", style: { "--gc": GRADE_COLORS[badGrade] } },
            el(
              "div",
              { class: "coach-head" },
              gradeIcon(badGrade, 38),
              el(
                "div",
                null,
                el("b", null, t`${figurine(move.san)} ist ${GRADE_TEXTS[badGrade]}`),
                el("div", { class: "coach-tag" }, category.label),
              ),
              evalChip(`${formatEval(analysis.ev[ply - 1])} → ${formatEval(analysis.ev[ply])}`),
            ),
            explanation ? whyBox(explanation, { play }) : el("p", null, mistakeText(mistake)),
            el(
              "div",
              { class: "row" },
              el(
                "a",
                {
                  class: "btn",
                  href: "#/fehler/gemischt?p=" + encodeURIComponent(game.id + ":" + mistake.ply),
                },
                t("Als Puzzle üben"),
              ),
            ),
          ),
        );
      } else {
        const mistakeCount = analysis.mistakes.length;
        const blunders = analysis.mistakes.filter((mistake) => mistake.sev === "blunder").length;

        reviewInfo.append(
          el(
            "div",
            { class: "card coach", style: { "--gc": grade ? GRADE_COLORS[grade] : "var(--good)" } },
            el(
              "div",
              { class: "coach-head" },
              grade ? gradeIcon(grade, 38) : el("span", { class: "coach-ico" }, "♟"),
              el(
                "div",
                null,
                el(
                  "b",
                  null,
                  ply === 0
                    ? t("Analyse der Partie")
                    : t`${figurine(move.san)} ist ${grade ? GRADE_TEXTS[grade] : t("gespielt")}`,
                ),
                move
                  ? el(
                      "div",
                      { class: "coach-tag" },
                      (move.color === game.color ? t("Dein Zug") : t("Zug des Gegners")) +
                        (isBadMove && explanation?.mist && explanation.mist.sev !== "inaccuracy"
                          ? " · " + MISTAKE_CATEGORIES[explanation.mist.cat].label
                          : ""),
                    )
                  : null,
              ),
              evalChip(formatEval(analysis.ev[ply])),
            ),
            ply === 0
              ? el(
                  "p",
                  null,
                  mistakeCount
                    ? t`Stockfish hat ${blunders} Patzer und ${mistakeCount - blunders} weitere Fehler von dir gefunden. Mit „Nächster Fehler“ springst du direkt hin.`
                    : t("Stockfish hat keine klaren Fehler von dir gefunden. Stark gespielt!"),
                )
              : grade === "brilliant"
                ? el("p", null, brilliantNote(ply - 1))
                : isBadMove && explanation
                  ? whyBox(explanation, { play })
                  : isBadMove
                    ? el(
                        "div",
                        { class: "line" },
                        el("span", { class: "muted small" }, t("Besser war (grüner Pfeil) ")),
                        el("div", null, lineText(fens[ply - 1], pvList(analysis.ev[ply - 1]), 5)),
                      )
                    : GRADE_COMMENTS[grade]
                      ? el("p", null, GRADE_COMMENTS[grade])
                      : null,
            ply > 0 && !isBadMove && analysis.ev[ply]?.b
              ? el(
                  "div",
                  { class: "line" },
                  el("span", { class: "muted small" }, t("Bester Zug jetzt ")),
                  showBest
                    ? el("div", null, lineText(fens[ply], pvList(analysis.ev[ply]), 5))
                    : el(
                        "button",
                        {
                          class: "link inline",
                          onclick: () => {
                            showBest = true;
                            draw();
                          },
                        },
                        "anzeigen",
                      ),
                )
              : null,
            store.settings.bestArrows &&
              move &&
              !isBadMove &&
              grade !== "brilliant" &&
              analysis.ev[ply - 1]?.b &&
              analysis.ev[ply - 1].b !== playedUci
              ? el(
                  "div",
                  { class: "line" },
                  el("span", { class: "muted small" }, t("Am besten war (grüner Pfeil) ")),
                  el("div", null, lineText(fens[ply - 1], [analysis.ev[ply - 1].b], 1)),
                )
              : null,
          ),
        );
      }
    } else {
      const running = store.an.running;
      reviewInfo.append(
        el(
          "div",
          { class: "card coach" },
          el("h3", null, t("Noch nicht analysiert")),
          canAnalyze(game)
            ? el("p", { class: "muted" }, t("Stockfish hat diese Partie noch nicht geprüft."))
            : el("p", { class: "muted" }, t("Diese Partie kann nicht analysiert werden.")),
          canAnalyze(game)
            ? el(
                "button",
                {
                  class: "btn",
                  onclick: (event) => {
                    event.target.textContent = t("Analyse läuft …");
                    event.target.disabled = true;
                    analyzeFirst(game.id);
                  },
                },
                running ? t("Als Nächstes analysieren") : t("Jetzt analysieren"),
              )
            : null,
        ),
      );
    }

    drawMoves();
    drawGraph();
    drawSummary();
    updatePanels();
  }

  /** Pfeiltasten, Pos1, Ende und Esc. */
  const offKeys = onKeys((event) => {
    if (event.key === "ArrowLeft") {
      if (explorer.active) {
        explorer.back();
      } else if (linePlayer.active) {
        linePlayer.step(-1);
      } else {
        goTo(ply - 1);
      }
    } else if (event.key === "ArrowRight") {
      if (linePlayer.active) {
        linePlayer.step(1);
      } else if (!explorer.active) {
        goTo(ply + 1);
      }
    } else if (event.key === "Home") {
      goTo(0);
    } else if (event.key === "End") {
      goTo(moves.length);
    } else if (event.key === "Escape" && explorer.active) {
      explorer.exit();
    } else if (event.key === "Escape" && linePlayer.active) {
      linePlayer.exit();
    } else {
      return;
    }
    event.preventDefault();
  });

  // Für diese Partie gibt es eine neue Analyse
  const offAnalysis = on("analysis", () => {
    const updated = isAnalyzed(game) ? store.analysis.get(game.id) : null;
    if (updated && !updated.skipped && updated !== analysis) {
      analysis = updated;
      mistakesByPly = new Map(analysis.mistakes.map((mistake) => [mistake.ply, mistake]));
      grades = gradeMoves(moves, analysis, analysis.gp || {});
      sacrificeCache.clear();
      explanations.clear();
      linePlayer.exit(true);
      draw();
      loadGaps();
    }
  });

  // Die Partie wurde mit einer doppelten zusammengeführt: Adresse anpassen
  const offGames = on("games", () => {
    if (decodeURIComponent(param) !== game.id && store.byId.get(game.id) === game) {
      history.replaceState(null, "", "#/partie/" + encodeURIComponent((param = game.id)));
    }
  });

  draw();
  loadGaps();

  // Aufräumen beim Verlassen der Seite
  return () => {
    offGames();
    isClosed = true;
    explorer.exit(true);
    linePlayer.exit(true);
    offKeys();
    offAnalysis();
  };
}
