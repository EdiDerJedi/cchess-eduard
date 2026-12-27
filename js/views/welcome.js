// welcome.js
//
// Willkommen beim ersten Besuch: Name bei chess.com oder Lichess eingeben, umsehen oder eine Sicherung einlesen.
// Nach dem Namen geht es mit js/views/first-look.js weiter.

import { el } from "../core/dom.js";
import { t } from "../core/i18n.js";
import { checkAccounts } from "../store/accounts.js";
import { hasAccount, store } from "../store/state.js";
import { addSample, saveSettings } from "../store/games.js";
import { backupButton } from "../store/backup.js";
import { restoreOffer } from "../components/restore-offer.js";
import { Board } from "../components/board.js";
import { lookLine } from "../components/look-picker.js";

/** Stellung auf dem Brett unten: Der Springer gabelt König und Turm. */
const FORK = {
  fen: "r1b1kbnr/ppNp1ppp/2n1pq2/8/4P3/8/PPP2PPP/RNBQKB1R b KQkq - 0 6",
  lastMove: "b5c7",
  arrows: [{ uci: "c7e8" }, { uci: "c7a8" }],
};

/** Zeigen, solange es weder einen Namen noch Partien gibt und niemand „umsehen“ gewählt hat. */
export const needsWelcome = () => !hasAccount() && !store.settings.visited && !store.games.length;

/** Zeichnet die Seite. */
export function render(page, rerender) {
  let isBusy = false;

  const nameInput = (id, placeholder) =>
    el("input", { type: "text", id, placeholder, autocomplete: "off", autocapitalize: "off", spellcheck: false });

  const nameField = nameInput("welcome-name", t("Dein chess.com-Name"));
  const lichessField = nameInput("welcome-lichess", t("Dein Lichess-Name"));

  const goButton = el("button", { class: "btn", type: "submit" }, t("Los geht’s"));
  const message = el("p", { class: "msg bad", role: "alert", hidden: true });

  const showError = (text) => {
    message.textContent = text;
    message.hidden = !text;
  };

  /** Prüft die Namen, damit ein Tippfehler gleich auffällt. */
  async function submit(event) {
    event.preventDefault();
    const names = { username: nameField.value.trim(), lichess: lichessField.value.trim() };

    if (isBusy) {
      return;
    }
    if (!names.username && !names.lichess) {
      showError(t("Tipp zuerst deinen Namen ein. Oder sieh dich unten ohne Namen um."));
      return nameField.focus();
    }

    isBusy = goButton.disabled = true;
    goButton.textContent = t("Suche dich …");
    showError("");

    try {
      await saveSettings({ ...(await checkAccounts(names)), visited: true });
      open("#/willkommen");
    } catch (error) {
      showError(error.message);
      isBusy = goButton.disabled = false;
      goButton.textContent = t("Los geht’s");
      (error.field === "lichess" ? lichessField : nameField).focus();
    }
  }

  /** Verlässt das Willkommen. */
  function open(hash) {
    if (location.hash === hash) {
      rerender();
    } else {
      location.hash = hash;
    }
  }

  const boardBox = el("div");

  page.append(
    el(
      "div",
      { class: "welcome" },
      restoreOffer(() => open("#/uebersicht")),
      el("h1", null, t("Hallo! Wo spielst du Schach?")),
      el("p", { class: "welcome-lead" }, t("Ich suche deine Fehler heraus und mache Übungen daraus.")),
      el(
        "form",
        { class: "row welcome-form", onsubmit: submit },
        el("label", { class: "sr-only", for: "welcome-name" }, t("Dein chess.com-Name")),
        nameField,
        el("label", { class: "sr-only", for: "welcome-lichess" }, t("Dein Lichess-Name")),
        lichessField,
        goButton,
      ),
      message,
      el("p", { class: "muted small" }, t("Ein Name genügt, ohne Passwort. Deine Daten bleiben auf diesem Gerät.")),
      el(
        "div",
        { class: "welcome-alt" },
        el(
          "button",
          {
            class: "link",
            onclick: async () => {
              await saveSettings({ visited: true });
              open("#/partie/" + encodeURIComponent((await addSample()).id));
            },
          },
          t("Erst eine Beispielpartie ansehen"),
        ),
        backupButton(
          t("Sicherung einlesen"),
          (error) => (error ? showError(error) : open("#/uebersicht")),
          "link",
        ),
      ),
      lookLine(),
    ),
    el("div", { class: "welcome-stage", "aria-hidden": "true" }, boardBox),
  );

  new Board(boardBox).set(FORK.fen, { ...FORK, quiet: true });
  nameField.focus({ preventScroll: true });
}
