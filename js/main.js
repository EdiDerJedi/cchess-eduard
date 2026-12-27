// main.js
//
// Einstieg der App: Menü, Seitenwechsel über die Adresse (#/uebersicht, #/partien …), Statusanzeige und Start.

import { el } from "./core/dom.js";
import { LOCALE, t, translatePage } from "./core/i18n.js";
import { debounce, fmtClock, fmtDateTime } from "./core/util.js";
import { persistent } from "./core/database.js";
import { navIcon } from "./core/icons.js";
import { startShortcuts } from "./core/shortcuts.js";
import { ENGINE_LABELS, engineInfo } from "./engine/stockfish-loader.js";
import { emit, hasAccount, on, store } from "./store/state.js";
import { loadAll } from "./store/games.js";
import { autoRefresh, isWaitingForFeed, pendingGameTime, refreshNow, wake } from "./store/sync.js";
import {
  firstBatchProgress,
  isRechecking,
  minutesLeft,
  openPuzzleCount,
  progress,
  recheckProgress,
  resumeAnalysis,
  setRechecking,
  startWorkers,
  stopAnalysis,
} from "./store/analysis-queue.js";
import { duePuzzles, loadPuzzles } from "./training/tactics.js";
import { startAutoBackup } from "./store/auto-backup.js";
import { computeBrilliants, computeComparisons } from "./store/background-jobs.js";
import { addPastedText, openAddForm } from "./views/games.js";
import { onStageChange, setUpStage } from "./components/stage.js";
import { fadeOutPage, slideIn, slidingMark } from "./components/transitions.js";
import { tabBar } from "./components/tabs.js";
import { hideTooltip } from "./views/compare.js";
import { needsWelcome } from "./views/welcome.js";
import * as welcomeView from "./views/welcome.js";
import * as firstLookView from "./views/first-look.js";
import * as practiceView from "./views/practice.js";
import * as overviewView from "./views/overview.js";
import * as gamesView from "./views/games.js";
import * as gameView from "./views/game.js";
import * as mistakesView from "./views/mistakes.js";
import * as compareView from "./views/compare.js";
import * as openingsView from "./views/openings.js";
import * as trainingView from "./views/training.js";
import * as playView from "./views/play.js";
import * as settingsView from "./views/settings.js";
import * as brilliantView from "./views/brilliant.js";

engineInfo.changed = () => emit("progress");

/** Das Menü, von links nach rechts. tabs = Unterseiten eines Bereichs, sie stehen als Leiste über der Seite. */
const AREAS = {
  ich: {
    label: t("Ich"),
    icon: "me",
    href: "#/uebersicht",
    tabs: [
      ["#/uebersicht", t("Überblick")],
      ["#/fehler", t("Fehler")],
      ["#/vergleich", t("Vergleich")],
    ],
  },
  partien: {
    label: t("Partien"),
    icon: "games",
    href: "#/partien",
    tabs: [
      ["#/partien", t("Alle Partien")],
      ["#/brillant", t("Brillante Züge")],
    ],
  },
  fehler: { label: t("Eigene Fehler"), icon: "target", href: "#/fehler" },
  ueben: {
    label: t("Üben"),
    icon: "training",
    href: "#/ueben",
    tabs: [
      ["#/training/puzzles", t("Puzzles")],
      ["#/eroeffnungen", t("Eröffnungen")],
      ["#/training/endspiele", t("Endspiele")],
    ],
  },
  spielen: { label: t("Spielen"), icon: "play", href: "#/spielen" },
};

/** view = Modul mit render(), live = Ereignisse, bei denen sich die Seite neu zeichnet. */
const ROUTES = {
  ueben: { view: practiceView, area: "ueben", live: ["games", "analysis"] },
  training: { view: trainingView, area: "ueben", live: [] },
  eroeffnungen: { view: openingsView, area: "ueben", live: [] },
  spielen: { view: playView, area: "spielen", live: [] },
  partien: { view: gamesView, area: "partien", live: ["games", "analysis", "feed"] },
  brillant: { view: brilliantView, area: "partien", live: ["brilliant"] },
  partie: { view: gameView, area: "partien", live: [] },
  uebersicht: { view: overviewView, area: "ich", live: ["games", "analysis", "sync"] },
  fehler: { view: mistakesView, area: "fehler", live: ["games", "analysis"] },
  vergleich: { view: compareView, area: "ich", live: ["peers"] },
  // Kommt einmal nach der Eingabe des Namens und hält sich selbst aktuell
  willkommen: { view: firstLookView, live: [] },
  // Gehört zu keinem Bereich, der Weg dorthin ist das Menü mit den drei Strichen
  einstellungen: { view: settingsView, live: [] },
};

translatePage();

/** Diese Seite kommt, wenn die Adresse keine andere nennt. */
const START_PAGE = "uebersicht";

const mainElement = document.getElementById("main");
const statusButton = document.getElementById("status-button");
const statusBox = document.getElementById("status");
const menu = document.getElementById("menu");
const menuButton = document.getElementById("menu-button");
const menuList = document.getElementById("menu-list");
let cleanup = null;
let currentRoute = null;

/** Frühere Adressen von „Heute“ und den eigenen Fehlern, damit alte Links weiter gehen. */
function redirectOldAddress() {
  const [path, queryText] = location.hash.split("?");
  const query = new URLSearchParams(queryText);
  const cat = query.get("cat");
  let target = null;

  if (path === "#/heute") {
    target = "#/ueben";
  } else if (/^#\/training(\/fehler)?$/.test(path) && query.has("p")) {
    target = "#/fehler/gemischt?p=" + encodeURIComponent(query.get("p"));
  } else if (path === "#/training/fehler" || (path === "#/training" && cat)) {
    target = "#/fehler" + (cat === "all" || cat === "tactics" ? "/gemischt" : cat ? "/" + cat : "");
  } else if (path === "#/training") {
    target = "#/ueben";
  } else if (path.startsWith("#/training/siege")) {
    target = path.replace("#/training/siege", "#/fehler/siege");
  } else if (path.startsWith("#/eroeffnungen/fehler")) {
    target = path.replace("#/eroeffnungen/fehler", "#/fehler/eroeffnung");
  }

  if (target) {
    history.replaceState(null, "", target);
  }
}

/** Zerlegt die Adresse, z. B. #/partie/123?ply=10. */
function parseRoute() {
  redirectOldAddress();
  const [path, queryText] = (location.hash.replace(/^#\/?/, "") || START_PAGE).split("?");
  const [name, ...rest] = path.split("/");
  const param = rest.join("/");
  const query = Object.fromEntries(new URLSearchParams(queryText || ""));

  return { name: ROUTES[name] ? name : START_PAGE, param, query };
}

/** Wohin der Wechsel im Menü geht: 1 = nach rechts, -1 = nach links, 0 = gleicher oder kein Bereich. */
function slideDirection(from, to) {
  const order = Object.keys(AREAS);
  const [start, end] = [from, to].map((name) => order.indexOf(ROUTES[name]?.area));

  return start < 0 || end < 0 ? 0 : Math.sign(end - start);
}

/** Zeichnet die aktuelle Seite. */
function renderRoute(keepScroll) {
  const route = parseRoute();
  const scrollTop = keepScroll ? mainElement.scrollTop : 0;
  const activeElement = document.activeElement;
  const direction = keepScroll ? 0 : slideDirection(currentRoute, route.name);

  cleanup?.();
  cleanup = null;
  hideTooltip();
  currentRoute = route.name;
  if (keepScroll) {
    mainElement.replaceChildren();
  } else {
    fadeOutPage(mainElement, direction);
  }
  const page = el("div", { class: keepScroll ? "page" : "page enter" });

  // Beim ersten Besuch gibt es nur das Willkommen, ohne Menü
  const isWelcome = needsWelcome();
  document.body.classList.toggle("first-visit", isWelcome);
  const { view } = isWelcome ? { view: welcomeView } : ROUTES[route.name];

  mainElement.append(page);
  if (!isWelcome) {
    slideIn(page, direction);
  }

  try {
    cleanup = view.render(page, () => renderRoute(true), route.param, route.query) || null;
  } catch (error) {
    console.error(error);
    page.append(
      el(
        "div",
        { class: "card center" },
        el("h2", null, t("Da ist etwas schiefgegangen")),
        el("p", { class: "muted" }, String(error.message || error)),
      ),
    );
  }

  if (!isWelcome) {
    setUpStage(page, view, route.param, keepScroll);
    addTabs(page, route);
  }
  if (activeElement?.isConnected && activeElement !== document.activeElement) {
    activeElement.focus({ preventScroll: true });
  }
  mainElement.scrollTop = scrollTop;
  renderNav();
}

/** Leiste mit den Unterseiten des Bereichs. Mitten in einer Übung oder Partie stört sie nur. */
function addTabs(page, { name, param }) {
  const depth = (param || "").split("/").filter(Boolean).length;
  const tabs = AREAS[ROUTES[name].area]?.tabs;
  const isInside = name === "partie" || depth > (name === "training" ? 1 : 0);

  if (!tabs || isInside || name === "ueben") {
    return;
  }

  const current = `#/${name}${name === "training" ? "/" + (param || "puzzles") : ""}`;

  page.prepend(tabBar(tabs, current));
}

/** Die Menüpunkte bleiben stehen, nur so kann die Markierung von einem zum nächsten gleiten. */
const navLinks = Object.entries(AREAS).map(([key, { label, icon, href }]) => [
  key,
  el("a", { href }, el("span", { class: "ico" }, navIcon(icon)), el("span", { class: "nav-text" }, label)),
]);
const duePill = el("span", { class: "pill" });
const moveNavMark = slidingMark(
  document.querySelector("#top nav"),
  navLinks.map(([, link]) => link),
);

/** Hebt im Menü den aktuellen Bereich hervor. */
function renderNav() {
  // Zahl am Menüpunkt Üben: fällige Wiederholungen
  const dueCount = duePuzzles().length;

  for (const [key, link] of navLinks) {
    const isOn = ROUTES[currentRoute]?.area === key;
    link.classList.toggle("on", isOn);
    link.ariaCurrent = isOn ? "page" : null;
    if (key === "ueben") {
      duePill.textContent = dueCount;
      if (dueCount) {
        link.append(duePill);
      } else {
        duePill.remove();
      }
    }
  }
  moveNavMark();
}

/** Zeilen zum Abgleich mit den Schachseiten. Bei zwei Konten steht der Name der Seite darüber. */
function syncStatus() {
  const { username, lichess } = store.settings;
  if (!hasAccount()) {
    return [
      statusRow("wait", t("Noch kein Name eingetragen")),
      el("a", { class: "link inline small", href: "#/einstellungen" }, t("Namen eintragen")),
    ];
  }
  const title = (name) => (username && lichess ? el("b", { class: "small" }, name) : null);

  return [
    ...(username ? [title("chess.com"), ...chesscomStatus()] : []),
    ...(lichess ? [title("Lichess"), ...lichessStatus()] : []),
  ];
}

const statusRow = (state, label) =>
  el("div", { class: "st-row" }, el("span", { class: "st-dot " + state }), el("span", null, label));

const checkLink = () =>
  el(
    "button",
    { class: "link inline small", style: { textAlign: "left" }, onclick: refreshNow },
    t("Jetzt prüfen"),
  );

const foundText = (found) =>
  found
    ? t`${found.toLocaleString(LOCALE)} neue ${found === 1 ? t("Partie") : t("Partien##Anzahl")} geladen`
    : t("Alles aktuell");

/** Abgleich mit Lichess: Punkt, Text und passender Link. */
function lichessStatus() {
  const { state, msg, found, stand, at } = store.lichess;

  if (state === "loading") {
    return [statusRow("busy", msg)];
  }
  if (state === "error") {
    return [
      statusRow("err", msg),
      at ? el("div", { class: "muted small" }, t`Nächster Versuch um ${fmtClock(at)}`) : null,
      checkLink(),
    ];
  }
  return stand
    ? [
        statusRow("ok", foundText(found)),
        el("div", { class: "muted small" }, t`Stand: ${fmtClock(stand)}`),
        checkLink(),
      ]
    : [statusRow("ok", t("Bereit"))];
}

/** Abgleich mit chess.com: Punkt, Text und passender Link. */
function chesscomStatus() {
  const { state, msg, found } = store.sync;
  const feed = store.feed;
  const standText = feed.stand ? fmtClock(feed.stand + 10000) : null;
  const link = checkLink();

  if (state === "loading") {
    return [statusRow("busy", msg)];
  }

  if (state === "error") {
    return [
      statusRow("err", msg),
      feed.at ? el("div", { class: "muted small" }, t`Nächster Versuch um ${fmtClock(feed.at)}`) : null,
      link,
    ];
  }

  if (standText) {
    if (isWaitingForFeed()) {
      return [
        statusRow(
          "wait",
          pendingGameTime() ? t`Neue Partie von ${fmtClock(pendingGameTime())}` : t`Stand: ${standText}`,
        ),
        el(
          "div",
          { class: "stale small" },
          t`chess.com gibt ${pendingGameTime() ? t("sie") : t("neuere Partien")} erst ab ${fmtClock(feed.at)} heraus. Dann lädt die App von selbst.`,
        ),
        el(
          "button",
          { class: "link inline small", style: { textAlign: "left" }, onclick: openAddForm },
          t("Sofort laden"),
        ),
      ];
    }

    if (feed.stand + 10000 < feed.back) {
      return [statusRow("ok", t`Stand: ${standText}`), link];
    }

    return [
      statusRow(
        "ok",
        foundText(found),
      ),
      el("div", { class: "muted small" }, t`Stand: ${standText}`),
      link,
    ];
  }

  return [statusRow("ok", t("Bereit"))];
}

/** Kurzfassung auf dem Knopf im Menü: Farbe des Punkts und Text. */
function shortStatus(hasWork, percent) {
  if (store.an.error || [store.sync.state, store.lichess.state].includes("error")) {
    return ["err", t("Problem")];
  }
  if ([store.sync.state, store.lichess.state].includes("loading")) {
    return ["busy", t("Lädt …")];
  }
  if (store.an.running) {
    return ["busy", t`Prüft ${percent} %`];
  }
  if (engineInfo.load != null) {
    return ["busy", t`Lädt ${Math.round(engineInfo.load * 100)} %`];
  }
  return hasWork ? ["wait", t("Pause")] : ["ok", t("Bereit")];
}

/** Knopf im Menü und der Kasten dahinter: Stand der Partien und der Analyse. */
function renderStatus() {
  const analysisProgress = progress();
  const recheck = recheckProgress();
  const openRechecks = engineInfo.kind === "voll" ? recheck.total - recheck.done : 0;

  // Die Nachprüfung erst zeigen, wenn jede Partie einmal analysiert ist
  const showRecheck = isRechecking() && openRechecks > 0 && analysisProgress.done >= analysisProgress.total;
  const firstBatch = firstBatchProgress();
  const isFirstBatch = firstBatch && firstBatch.done < firstBatch.total;
  const shown = showRecheck ? recheck : isFirstBatch ? firstBatch : analysisProgress;
  const hasWork = analysisProgress.done < analysisProgress.total || openPuzzleCount() > 0 || showRecheck;
  const percent = shown.total ? Math.round((100 * shown.done) / shown.total) : 0;
  const minutes = showRecheck && store.an.running ? minutesLeft(openRechecks) : null;

  const [dotClass, shortText] = shortStatus(hasWork, percent);
  statusButton.replaceChildren(
    el("span", { class: "st-dot " + dotClass }),
    el("span", { class: "st-text" }, shortText),
  );

  statusBox.replaceChildren(
    ...[
      ...syncStatus(),
      store.games.length
        ? el(
            "div",
            { class: "muted small" },
            t`Neueste Partie: ${fmtDateTime(store.games[0].end)} gegen ${store.games[0].opp}`,
          )
        : null,
      analysisProgress.total
        ? el(
            "div",
            { class: "st-an" },
            el(
              "div",
              { class: "st-row" },
              el(
                "span",
                null,
                store.an.error ||
                  (store.an.running
                    ? t("Stockfish analysiert …")
                    : hasWork
                      ? store.an.paused
                        ? t("Analyse pausiert")
                        : t("Analyse wartet")
                      : t("Analyse fertig")),
              ),
              hasWork
                ? el(
                    "button",
                    {
                      class: "link",
                      onclick: () =>
                        store.an.paused || !store.an.running ? resumeAnalysis() : stopAnalysis(),
                    },
                    store.an.running ? t("Pause") : t("Weiter"),
                  )
                : null,
            ),
            el("div", { class: "progress" }, el("i", { style: { width: percent + "%" } })),
            el(
              "div",
              { class: "muted small" },
              showRecheck
                ? t`${recheck.done} von ${recheck.total} Partien mit der vollen Version neu geprüft${minutes ? t`, noch etwa ${minutes} Min.` : ""}`
                : isFirstBatch
                  ? t`${firstBatch.done} von deinen neuesten ${firstBatch.total} Partien`
                  : t`${analysisProgress.done} von ${analysisProgress.total} Partien`,
            ),
            firstBatch && hasWork && !showRecheck
              ? el(
                  "div",
                  { class: "muted small" },
                  isFirstBatch
                    ? t("Danach folgen die älteren im Hintergrund.")
                    : t`Deine neuesten ${firstBatch.total} sind fertig, du kannst loslegen.`,
                )
              : null,
            openRechecks && !isRechecking()
              ? el(
                  "div",
                  { class: "small" },
                  el("span", { class: "muted" }, t`${openRechecks} davon noch mit Lite geprüft. `),
                  el(
                    "button",
                    {
                      class: "link inline",
                      style: { textAlign: "left" },
                      onclick: () => setRechecking(true),
                    },
                    t("Mit der vollen Version neu prüfen"),
                  ),
                )
              : null,
            openPuzzleCount()
              ? el("div", { class: "muted small" }, t`${openPuzzleCount()} Puzzles werden noch geprüft`)
              : null,
          )
        : null,
      engineInfo.error
        ? el("div", { class: "down small" }, engineInfo.error + t(" Es rechnet jetzt die Lite-Version."))
        : null,
      el(
        "div",
        { class: "muted small" },
        engineInfo.load != null
          ? t`Stockfish Lite läuft. Die volle Version lädt nebenher: ${Math.round(engineInfo.load * 100)} %`
          : t`Stockfish 19, ${ENGINE_LABELS[engineInfo.kind]}`,
      ),
      persistent
        ? null
        : el("div", { class: "down small" }, t("Speichern ist in diesem Browser nicht möglich.")),
    ].filter(Boolean),
  );
}

/** Öffnet und schließt den Statuskasten. Ein Klick daneben oder Esc schließt ihn auch. */
function toggleStatus(isOpen = statusBox.hidden) {
  statusBox.hidden = !isOpen;
  statusButton.setAttribute("aria-expanded", String(isOpen));
}

statusButton.addEventListener("click", () => toggleStatus());

/** Öffnet und schließt das Menü mit den drei Strichen. */
function toggleMenu(isOpen = menuList.hidden) {
  menuList.hidden = !isOpen;
  menuButton.setAttribute("aria-expanded", String(isOpen));
  if (isOpen) {
    toggleStatus(false);
  }
}

// Mit der Maus reicht Drüberfahren, ein Klick lässt das Menü offen. Finger und Tastatur schalten um
let pointerType = "";
menu.addEventListener("pointerenter", (event) => event.pointerType === "mouse" && toggleMenu(true));
menu.addEventListener("pointerleave", (event) => event.pointerType === "mouse" && toggleMenu(false));
menuButton.addEventListener("pointerdown", (event) => (pointerType = event.pointerType));
menuButton.addEventListener("click", () => {
  toggleMenu(pointerType === "mouse" || undefined);
  pointerType = "";
});
menuList.addEventListener("click", (event) => event.target.closest("a") && toggleMenu(false));

document.addEventListener("pointerdown", (event) => {
  if (!event.target.closest("#status, #status-button")) {
    toggleStatus(false);
  }
  if (!event.target.closest("#menu")) {
    toggleMenu(false);
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !statusBox.hidden) {
    toggleStatus(false);
    statusButton.focus();
  }
  if (event.key === "Escape" && !menuList.hidden) {
    toggleMenu(false);
    menuButton.focus();
  }
});

/** Zeichnet sich die aktuelle Seite bei diesem Ereignis neu? Mitten in einer Übung (#/fehler/…) nie. */
const isLive = (event) =>
  !!ROUTES[currentRoute]?.live.includes(event) && !(currentRoute === "fehler" && parseRoute().param);

// Nur Übersichten haben eine Bühne. Mitten in einer Übung darf sich nichts neu zeichnen
onStageChange(() => {
  if (!needsWelcome() && ROUTES[currentRoute]?.view.stage && !parseRoute().param) {
    renderRoute(true);
  }
});

startShortcuts();

const renderSoon = debounce(() => isLive("analysis") && renderRoute(true), 1500);

for (const event of ["games", "analysis", "sync", "feed", "brilliant", "peers"]) {
  on(event, () => {
    if (isLive(event)) {
      (event === "analysis" ? renderSoon : renderRoute)(true);
    }
  });
}

for (const event of ["sync", "progress", "analysis", "games", "status"]) {
  on(event, renderStatus);
}

on("puzzles", renderNav);

on("openings", renderNav);

window.addEventListener("hashchange", () => {
  toggleStatus(false);
  renderRoute(false);
});

(async () => {
  await Promise.all([loadAll(), loadPuzzles()]);
  renderRoute();
  renderStatus();
  startWorkers();
  computeBrilliants().then(computeComparisons);
  startAutoBackup();
  let awaySince = 0;
  let isAway = true;

  /** Merkt sich, seit wann die App im Hintergrund ist. */
  const onLeave = () => {
    if (!isAway) {
      isAway = true;
      awaySince = Date.now();
    }
  };

  /** Zurück in der App: nachsehen, ob es neue Partien gibt. */
  const onReturn = () => {
    const now = Date.now();
    const awayMs = now - awaySince;
    if (isAway || awayMs > 10 * 60000) {
      wake(awayMs);
    }
    isAway = false;
    awaySince = now;
  };

  document.addEventListener("visibilitychange", () => (document.hidden ? onLeave() : onReturn()));
  window.addEventListener("blur", onLeave);
  for (const item of ["focus", "pointerdown", "keydown", "wheel"]) {
    window.addEventListener(item, onReturn, { capture: true, passive: true });
  }
  window.addEventListener("online", () => wake(0));

  // Strg+V fügt auf diesen Seiten direkt eine Partie ein (PGN oder Name des Gegners)
  document.addEventListener("paste", (event) => {
    if (
      !event.target.closest?.("input, textarea") &&
      ["uebersicht", "partien", "partie"].includes(currentRoute) &&
      !needsWelcome()
    ) {
      addPastedText(event.clipboardData.getData("text"));
    }
  });

  // Jede Minute prüfen, ob sich eine neue Abfrage lohnt
  setInterval(() => {
    if (!document.hidden) {
      autoRefresh();
    }
  }, 60000);

  if (!document.hidden) {
    onReturn();
  }
})();
