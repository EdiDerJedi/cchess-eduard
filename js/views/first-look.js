// first-look.js
//
// Seite direkt nach der Eingabe des Namens (#/willkommen): Stockfish prüft die neuesten Partien, die drei größten
// Schwächen wachsen dabei mit, und das erste Puzzle aus einem eigenen Fehler wartet daneben.
// Die Seite zeichnet sich nicht neu, sondern ändert nur, was sich geändert hat. Sonst könnten die Linien nicht wachsen.

import { el } from "../core/dom.js";
import { LOCALE, t } from "../core/i18n.js";
import { engineInfo } from "../engine/stockfish-loader.js";
import { accountLabel, hasAccount, on, store } from "../store/state.js";
import { firstBatchProgress, progress, resumeAnalysis } from "../store/analysis-queue.js";
import { refreshNow } from "../store/sync.js";
import { Board } from "../components/board.js";
import { mistakeAreas, pile, RECENT_GAMES } from "../training/mistake-areas.js";

/** So viele Schwächen stehen auf der Seite. */
const SHOWN_AREAS = 3;

/** Höchstens so oft neu rechnen, denn bei schnellen Rechnern ist mehrmals pro Sekunde eine Partie fertig. */
const UPDATE_MS = 500;

/** Diese Unterpunkte haben eigene Übungen und keine Puzzles. */
const WITHOUT_PUZZLES = ["siege", "eroeffnung"];

const START_POSITION = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

const count = (number, one, many) => `${number.toLocaleString(LOCALE)} ${number === 1 ? one : many}`;

/** Wo stehen Laden und Analyse gerade? */
function currentState() {
  const { username, lichess } = store.settings;
  const failed = [username && store.sync, lichess && store.lichess].filter((item) => item?.state === "error");
  const all = progress();
  const batch = firstBatchProgress() || all;

  // stand gibt es erst, wenn alle Monate einmal geladen sind. Spätere Abgleiche zählen hier nicht als Laden
  const isLoading =
    (username && !store.feed.stand && store.sync.state !== "error") ||
    (lichess && !store.lichess.stand && store.lichess.state !== "error");

  // Solange noch Partien dazukommen, können es immer noch 100 werden
  const total = isLoading ? RECENT_GAMES : batch.total;

  return {
    isLoading: !!isLoading,
    error: failed.map((item) => item.msg).join(" "),
    total,
    done: batch.done,
    older: all.total - batch.total,
    isFinished: !isLoading && total > 0 && batch.done >= total,
  };
}

/** Zeichnet die Seite. */
export function render(page) {
  // Ohne Namen gibt es hier nichts zu zeigen, etwa über ein altes Lesezeichen
  if (!hasAccount()) {
    location.replace("#/uebersicht");
    return;
  }

  const title = el("h1");
  const subtitle = el("div", { class: "muted first-sub" });
  const progressLabel = el("span");
  const progressLine = line();
  const progressCount = el("b");
  const progressRow = el("div", { class: "first-progress lv-ok" }, progressLabel, progressLine, progressCount);

  const listTitle = el("h3");
  const list = el("div", { class: "first-list" });
  const listNote = el("p", { class: "muted small" });

  const board = el("div");
  const puzzleText = el("p");
  const puzzleTitle = el("h3");
  const puzzleLink = el("a", { class: "btn" });
  const puzzleCard = el("div", { class: "card first-puzzle" }, puzzleTitle, board, puzzleText, puzzleLink);

  const columns = el(
    "div",
    { class: "first-cols" },
    el("div", { class: "card mirror first-areas" }, listTitle, list, listNote),
    puzzleCard,
  );

  const allLink = el("a", { class: "link", href: "#/fehler" }, t("Alle Fehler ansehen"));
  const rows = new Map();
  let puzzle = null;
  let boardView = null;

  page.append(
    el("div", { class: "head" }, el("div", null, title, subtitle)),
    progressRow,
    columns,
    el(
      "div",
      { class: "first-links" },
      allLink,
      el("a", { class: "link", href: "#/uebersicht" }, t("Zum Überblick")),
    ),
  );

  /** Überschrift und Fortschritt. */
  function drawHead(state) {
    const { isLoading, error, total, done, older, isFinished } = state;
    const hasGames = store.games.length > 0;
    const loaded = t`${count(store.games.length, t("Partie"), t("Partien##Anzahl"))} geladen`;

    title.textContent = isFinished ? t("Deine größten Schwächen") : t`Hallo ${accountLabel()}`;
    subtitle.replaceChildren(
      ...(error && !hasGames
        ? [
            error + " ",
            el("button", { class: "link inline", onclick: refreshNow }, t("Noch einmal versuchen")),
          ]
        : [
            isLoading
              ? hasGames
                ? t`${loaded}, die restlichen kommen gerade.`
                : t("Deine Partien werden geladen …")
              : !hasGames
                ? t(
                    "Zu diesem Namen gibt es noch keine Partien. Sobald du gespielt hast, geht es hier los.",
                  )
                : !total
                  ? t`${loaded}. Zum Prüfen ist keine dabei, denn Stockfish prüft nur neuere Partien und kein Bullet.`
                  : isFinished
                    ? (done === 1
                        ? t("Aus deiner neuesten Partie.")
                        : t`Aus deinen neuesten ${done} Partien.`) +
                      (older ? t(" Die älteren prüft Stockfish nebenher weiter.") : "")
                    : t`${loaded}. Deine größten Schwächen siehst du hier nach und nach.`,
          ]),
    );

    // Die volle Version lädt nur beim allerersten Mal, das dauert je nach Leitung etwas
    const isEngineLoading = !done && engineInfo.load != null;
    const stopped = store.an.error || (store.an.paused ? t("Die Analyse ist angehalten.") : "");

    progressRow.hidden = isFinished || !total || (!hasGames && !isLoading);
    progressLabel.replaceChildren(
      ...(stopped
        ? [stopped + " ", el("button", { class: "link inline", onclick: resumeAnalysis }, t("Weiter"))]
        : [
            isEngineLoading
              ? t("Stockfish wird einmalig geladen")
              : hasGames
                ? t("Stockfish prüft deine neuesten Partien")
                : t("Gleich prüft Stockfish deine neuesten Partien"),
          ]),
    );
    setShare(progressLine, isEngineLoading ? engineInfo.load : total ? done / total : 0);
    progressCount.textContent = isEngineLoading
      ? t`${Math.round(engineInfo.load * 100)} %`
      : t`${done} von ${total}`;
  }

  /** Die größten Schwächen. Eine Linie ist erst voll, wenn alle Partien geprüft sind. */
  function drawAreas({ total, done, isFinished }) {
    const areas = mistakeAreas()
      .list.filter((area) => area.count)
      .slice(0, SHOWN_AREAS);
    const highest = areas[0]?.perGame || 1;
    const elements = areas.map((area) => {
      if (!rows.has(area.id)) {
        rows.set(area.id, areaRow(area));
      }
      const row = rows.get(area.id);
      row.update(area, (area.perGame / highest) * (isFinished ? 1 : Math.min(1, done / total)));
      return row.element;
    });

    listTitle.textContent = isFinished ? t("Damit anfangen") : t("Bisher gefunden");
    listNote.textContent = areas.length
      ? t("Je länger die Linie, desto mehr Gewinnchance hat dich dieser Fehler insgesamt gekostet.")
      : isFinished
        ? t("In diesen Partien hat Stockfish keine größeren Fehler gefunden.")
        : t("Noch nichts. Sobald Stockfish Fehler findet, stehen sie hier.");

    // Nur bei neuer Reihenfolge umhängen, sonst springen die Linien, statt zu wachsen
    if (elements.length !== list.children.length || elements.some((item, i) => item !== list.children[i])) {
      list.replaceChildren(...elements);
    }
    allLink.hidden = !areas.length;
  }

  /** Das erste Puzzle. Einmal gefunden, bleibt es stehen, damit es sich beim Ansehen nicht ändert. */
  function drawPuzzle({ isFinished }) {
    if (!puzzle) {
      puzzle = firstPuzzle(isFinished);
      boardView ??= new Board(board);

      if (puzzle) {
        boardView.setOrientation(puzzle.color);
        boardView.set(puzzle.fen, {
          lastMove: puzzle.prev,
          arrows: [{ uci: puzzle.played, color: "var(--bad)" }],
          quiet: true,
        });
        puzzleLink.href = `#/fehler/${puzzle.areaId}?p=${encodeURIComponent(puzzle.id)}`;
      } else {
        boardView.set(START_POSITION, { quiet: true });
      }
    }

    const isFirst = ![...store.puzzles.values()].some((item) => item.tries > 0);
    const isSearching = !puzzle && (!isFinished || [...store.puzzles.values()].some((item) => item.gap == null));

    board.classList.toggle("first-waiting", !puzzle);
    puzzleTitle.textContent = isFirst ? t("Dein erstes Puzzle") : t("Dein nächstes Puzzle");
    puzzleText.textContent = puzzle
      ? puzzle.cat === "forkMissed"
        ? t("Hier hast du eine Gabel übersehen. Findest du sie jetzt?")
        : t("Der rote Pfeil ist dein Zug. Es gab einen viel besseren. Findest du ihn?")
      : isSearching
        ? t("Es kommt aus deinen eigenen Partien. Stockfish sucht es gerade.")
        : t("Aus deinen eigenen Fehlern gibt es gerade keines. Üben kannst du trotzdem.");
    puzzleLink.hidden = isSearching;
    puzzleLink.textContent = puzzle ? t("Puzzle starten") : t("Andere Puzzles üben");
    if (!puzzle) {
      puzzleLink.href = "#/training/puzzles";
    }
  }

  function draw() {
    const state = currentState();
    drawHead(state);
    columns.hidden = !store.games.length && !state.isLoading;
    if (!columns.hidden) {
      drawAreas(state);
      drawPuzzle(state);
    }
  }

  let timer = null;
  const drawSoon = () => {
    timer ??= setTimeout(() => {
      timer = null;
      draw();
    }, UPDATE_MS);
  };

  draw();
  const stops = ["games", "analysis", "puzzles", "sync", "progress"].map((event) => on(event, drawSoon));

  return () => {
    clearTimeout(timer);
    for (const stop of stops) {
      stop();
    }
  };
}

/**
 * Das lohnendste Puzzle: aus der größten Schwäche, zu der es schon ein geprüftes gibt. Während der Analyse nur aus
 * den Schwächen, die daneben stehen, sonst passt es am Ende nicht dazu.
 */
function firstPuzzle(isFinished) {
  const { list } = mistakeAreas();

  for (const { id } of isFinished ? list : list.slice(0, SHOWN_AREAS)) {
    const entry = WITHOUT_PUZZLES.includes(id) ? null : pile(id).list[0];
    if (entry) {
      return { ...entry, areaId: id };
    }
  }
  return null;
}

/** Dünne Linie mit Punkt am Ende, im Stil des Diagramms unter „Eigene Fehler“. */
const line = () => el("span", { class: "mirror-row first-line" }, el("i", { style: { "--share": 0 } }));

const setShare = (lineElement, share) => lineElement.firstChild.style.setProperty("--share", share);

/** Eine Schwäche: Figur, Name, Zahlen und Linie. Ein Klick startet die Übung dazu. */
function areaRow({ id, name, piece }) {
  const numbers = el("span", { class: "muted" });
  const areaLine = line();
  const element = el(
    "a",
    { href: "#/fehler/" + id },
    el("span", { class: "practice-sq dark" }, el("i", { class: "pc w" + piece })),
    el("div", null, el("div", { class: "first-row-head" }, el("b", null, name), numbers), areaLine),
  );

  return {
    element,
    update(area, share) {
      element.className = `first-row lv-${area.level}`;
      numbers.textContent = t`${area.count}-mal, jedes Mal ${Math.round(area.average)} % Gewinnchance weg`;
      setShare(areaLine, share);
    },
  };
}
