// games.js
//
// Seite „Partien“: Liste mit Filtern und Eingabefeld für einzelne Partien.

import { el } from "../core/dom.js";
import { LOCALE, t } from "../core/i18n.js";
import { siteOf } from "../core/sites.js";
import { fmtClock } from "../core/util.js";
import { store } from "../store/state.js";
import { addText } from "../store/games.js";
import { isWaitingForFeed } from "../store/sync.js";
import { gameTable, siteChips, timeClassChips } from "../components/game-table.js";

const view = { site: "all", tc: "all", res: "all", limit: 60, add: false, busy: false, err: "", focus: false };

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
  placeholder: t("Name des Gegners oder PGN"),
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
    el("h3", null, isWaitingForFeed() ? t("Partie sofort laden") : t("Partie einfügen")),
    el(
      "p",
      { class: "muted" },
      isWaitingForFeed()
        ? t`Geladen sind alle Partien bis ${fmtClock(store.feed.stand + 10000)}. Neuere gibt chess.com erst ab ${fmtClock(store.feed.at)} heraus, dann lädt die App sie von selbst. Du willst nicht warten? Mit dem Namen deines Gegners holt die App eure Partie sofort.`
        : !store.settings.username
          ? t(
              "Neue Partien von Lichess lädt die App von selbst. Hier kannst du das PGN einer einzelnen Partie einfügen, Stockfish analysiert sie gleich.",
            )
          : t(
            "Mit dem Namen deines Gegners holt die App eure neueste Partie sofort. Oder füge das PGN der Partie ein, das findest du bei chess.com unter „Teilen“. Stockfish analysiert sie gleich.",
          ),
    ),
    el(
      "div",
      { class: "row" },
      input,
      el(
        "button",
        { class: "btn", disabled: view.busy, onclick: submit },
        view.busy ? t("Lädt …") : t("Laden"),
      ),
      isWaitingForFeed() ? null : el("button", { class: "btn ghost", onclick: close }, t("Abbrechen")),
    ),
    view.err ? el("div", { class: "msg bad" }, view.err) : null,
  );
}

/** Zeichnet die Partienliste. */
export function render(page, rerender) {
  rerenderPage = rerender;
  let games = store.games;

  if (view.site !== "all") {
    games = games.filter((game) => siteOf(game) === view.site);
  }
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
        el("h1", null, t("Partien")),
        el("div", { class: "muted" }, t`${games.length.toLocaleString(LOCALE)} Partien`),
      ),
      el(
        "div",
        { class: "row" },
        el(
          "div",
          { class: "chips" },
          [
            ["all", t("Alle")],
            ["win", t("Siege")],
            ["draw", t("Remis##Mehrzahl")],
            ["loss", t("Niederlagen")],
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
        siteChips(view.site, (site) => {
          view.site = site;
          view.limit = 60;
          rerender();
        }),
        timeClassChips(view.tc, (timeClass) => {
          view.tc = timeClass;
          view.limit = 60;
          rerender();
        }),
        el("button", { class: "btn", onclick: openAddForm }, t("＋ Partie einfügen")),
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
  const moreButton = el("button", { class: "link", onclick: showMore }, t("Mehr laden"));

  page.append(el("div", { class: "card" }, table, games.length > view.limit ? moreButton : null));

  if (view.focus) {
    view.focus = false;
    setTimeout(() => {
      fitInput();
      input.focus();
    }, 0);
  }
}
