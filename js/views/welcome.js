// welcome.js
//
// Willkommen beim ersten Besuch: chess.com-Name eingeben, umsehen oder eine Sicherung einlesen.

import { el } from "../core/dom.js";
import { loadMonths } from "../chesscom/api.js";
import { store } from "../store/state.js";
import { addSample, saveSettings } from "../store/games.js";
import { backupButton } from "../store/backup.js";
import { restoreOffer } from "../components/restore-offer.js";
import { say } from "../components/mascot.js";
import { lookPicker } from "../components/look-picker.js";

/** Zeigen, solange es weder einen Namen noch Partien gibt und niemand „umsehen“ gewählt hat. */
export const needsWelcome = () => !store.settings.username && !store.settings.visited && !store.games.length;

/** Zeichnet die Seite. */
export function render(page, rerender) {
  let isBusy = false;

  const nameField = el("input", {
    type: "text",
    id: "welcome-name",
    placeholder: "Dein chess.com-Name",
    autocomplete: "off",
    autocapitalize: "off",
    spellcheck: false,
  });

  const goButton = el("button", { class: "btn", type: "submit" }, "Los geht’s");
  const message = el("p", { class: "msg bad", role: "alert", hidden: true });

  const showError = (text) => {
    message.textContent = text;
    message.hidden = !text;
  };

  /** Prüft den Namen bei chess.com, damit ein Tippfehler gleich auffällt. */
  async function submit(event) {
    event.preventDefault();
    const username = nameField.value.trim();

    if (isBusy) {
      return;
    }
    if (!username) {
      showError("Tipp zuerst deinen Namen ein. Oder sieh dich unten ohne Namen um.");
      return nameField.focus();
    }

    isBusy = goButton.disabled = true;
    goButton.textContent = "Suche dich …";
    showError("");

    try {
      await loadMonths(username);
      await saveSettings({ username, visited: true });
      open("#/uebersicht");
    } catch (error) {
      showError(
        error.notFound
          ? `„${username}“ gibt es auf chess.com nicht. Stimmt die Schreibweise?`
          : `${error.message} Versuch es gleich noch einmal.`,
      );
      isBusy = goButton.disabled = false;
      goButton.textContent = "Los geht’s";
      nameField.focus();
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

  page.append(
    el(
      "div",
      { class: "welcome" },
      restoreOffer(() => open("#/uebersicht")),
      say(
        "froh",
        el("h1", null, "Hallo! Zeig mir deine Partien."),
        el("p", null, "Ich suche deine Fehler heraus und mache daraus Übungen, jeden Tag ein paar Minuten."),
        el(
          "form",
          { class: "row welcome-form", onsubmit: submit },
          el("label", { class: "sr-only", for: "welcome-name" }, "Dein chess.com-Name"),
          nameField,
          goButton,
        ),
        message,
        el(
          "p",
          { class: "muted small" },
          "Kein Passwort nötig, die Partien sind öffentlich. Alles bleibt auf diesem Gerät.",
        ),
      ),
      el(
        "div",
        { class: "welcome-alt" },
        el(
          "button",
          {
            class: "btn ghost",
            onclick: async () => {
              await saveSettings({ visited: true });
              open("#/partie/" + encodeURIComponent((await addSample()).id));
            },
          },
          "Erst eine Beispielpartie ansehen",
        ),
        backupButton("Sicherung einlesen", (error) => (error ? showError(error) : open("#/uebersicht"))),
      ),
      el("h2", { class: "welcome-looks" }, "Wie soll es aussehen?"),
      lookPicker(),
    ),
  );

  nameField.focus({ preventScroll: true });
}
