// games.js
//
// Seite „Partien“: Liste mit Filtern und Eingabefeld für einzelne Partien.

import { el } from "../core/dom.js";
import { fmtClock } from "../core/util.js";
import { store } from "../store/state.js";
import { addText } from "../store/games.js";
import { isWaitingForFeed } from "../store/sync.js";
import { gameTable, timeClassChips } from "../components/game-table.js";

const view = { tc: "all", res: "all", limit: 60, add: false, busy: false, err: "", focus: false };

let rerenderPage = () => {};
const isOpen = () => /^#\/?partien\b/.test(location.hash);

/** Passt die Höhe des Eingabefelds an den Text an. */
const fitInput = () => {
  input.style.height = "auto";
  input.style.height = Math.min(170, input.scrollHeight + 2) + "px";
};

const input = el("textarea", {
  class: "pgnbox line",
  rows: 1,
  spellcheck: false,
  placeholder: "Name des Gegners oder PGN",
  oninput: fitInput,
  onkeydown: (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      submit();
    }
  },
});

/** Lädt die eingegebene Partie und öffnet sie. */
async function submit() {
  if (!view.busy && input.value.trim()) {
    Object.assign(view, { busy: true, err: "" });
    rerenderPage();

    try {
      const game = await addText(input.value);
      input.value = "";
      view.add = false;
      if (isOpen()) {
        location.hash = "#/partie/" + encodeURIComponent(game.id);
      }
    } catch (error) {
      view.err = error.message || String(error);
    }

    view.busy = false;
    if (isOpen()) {
      rerenderPage();
    }
  }
}

/** Eingefügter Text (Strg+V irgendwo auf der Seite). */
export function addPastedText(text) {
  if (text.trim()) {
    input.value = text;
    view.add = true;
    if (!isOpen()) {
      location.hash = "#/partien";
    }
    submit();
  }
}

/** Öffnet das Eingabefeld, auch von anderen Seiten aus. */
export function openAddForm() {
  if (input.isConnected) {
    return input.focus();
  }
  view.add = view.focus = true;

  if (isOpen()) {
    rerenderPage();
  } else {
    location.hash = "#/partien";
  }
}

/** Karte mit dem Eingabefeld. */
function addForm() {
  const close = () => {
    input.value = "";
    Object.assign(view, { add: false, err: "" });
    rerenderPage();
  };

  return el(
    "div",
    { class: "card addgame" },
    el("h3", null, isWaitingForFeed() ? "Partie sofort laden" : "Partie einfügen"),
    el(
      "p",
      { class: "muted" },
      isWaitingForFeed()
        ? `Geladen sind alle Partien bis ${fmtClock(store.feed.stand + 10000)}. Neuere gibt chess.com erst ab ${fmtClock(store.feed.at)} heraus, dann lädt die App sie von selbst. Du willst nicht warten? Mit dem Namen deines Gegners holt die App eure Partie sofort.`
        : "Mit dem Namen deines Gegners holt die App eure neueste Partie sofort. Oder füge das PGN der Partie ein, das findest du bei chess.com unter „Teilen“. Stockfish analysiert sie gleich.",
    ),
    el(
      "div",
      { class: "row" },
      input,
      el("button", { class: "btn", disabled: view.busy, onclick: submit }, view.busy ? "Lädt …" : "Laden"),
      isWaitingForFeed() ? null : el("button", { class: "btn ghost", onclick: close }, "Abbrechen"),
    ),
    view.err ? el("div", { class: "msg bad" }, view.err) : null,
  );
}

/** Zeichnet die Partienliste. */
export function render(page, rerender) {
  rerenderPage = rerender;
  let games = store.games;

  if (view.tc !== "all") {
    games = games.filter((game) => game.tc === view.tc);
  }
  if (view.res !== "all") {
    games = games.filter((game) => game.result === view.res);
  }

  page.append(
    el(
      "div",
      { class: "head" },
      el(
        "div",
        null,
        el("h1", null, "Partien"),
        el("div", { class: "muted" }, `${games.length.toLocaleString("de-DE")} Partien`),
      ),
      el(
        "div",
        { class: "row" },
        el(
          "div",
          { class: "chips" },
          [
            ["all", "Alle"],
            ["win", "Siege"],
            ["draw", "Remis"],
            ["loss", "Niederlagen"],
          ].map(([res, label]) =>
            el(
              "button",
              {
                class: "chip" + (view.res === res ? " on" : ""),
                onclick: () => {
                  view.res = res;
                  view.limit = 60;
                  rerender();
                },
              },
              label,
            ),
          ),
        ),
        timeClassChips(view.tc, (timeClass) => {
          view.tc = timeClass;
          view.limit = 60;
          rerender();
        }),
        el("button", { class: "btn", onclick: openAddForm }, "＋ Partie einfügen"),
      ),
    ),
  );

  if (view.add || view.busy || isWaitingForFeed() || input.value.trim()) {
    page.append(addForm());
  }

  const tableOf = (from, to) => gameTable(games.slice(from, to), { withCourse: true });
  const table = tableOf(0, view.limit);

  /** Hängt die nächsten Partien unten an. Die ganze Seite neu zu zeichnen dauert bei langen Listen zu lange. */
  const showMore = () => {
    const shown = view.limit;
    view.limit += 100;
    table.tBodies[0].append(...tableOf(shown, view.limit).tBodies[0].rows);
    if (games.length <= view.limit) {
      moreButton.remove();
    }
  };
  const moreButton = el("button", { class: "link", onclick: showMore }, "Mehr laden");

  page.append(el("div", { class: "card" }, table, games.length > view.limit ? moreButton : null));

  if (view.focus) {
    view.focus = false;
    setTimeout(() => {
      fitInput();
      input.focus();
    }, 0);
  }
}
