// util.js
//
// Allgemeine Helfer: Zeit, Zahlen und Formatierung für die Anzeige.
// Zeitpunkte sind in der App meistens Sekunden seit 1970 (wie bei chess.com), nicht Millisekunden.

/** Wartet die angegebene Zeit in Millisekunden. */
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Hält einen Wert zwischen min und max. */
export const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

/** Ein Tag in Sekunden. */
export const DAY = 86400;

const dateFormat = new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });

const dateTimeFormat = new Intl.DateTimeFormat("de-DE", {
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

/** Datum, z. B. 27.12.2026. */
export const fmtDate = (seconds) => dateFormat.format(new Date(seconds * 1000));

/** Datum mit Uhrzeit, z. B. 27.12., 18:30. */
export const fmtDateTime = (seconds) => dateTimeFormat.format(new Date(seconds * 1000));

/** Uhrzeit, an anderen Tagen mit Datum. Erwartet Millisekunden. */
export const fmtClock = (ms) =>
  (new Date(ms).toDateString() === new Date().toDateString()
    ? new Date(ms).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })
    : fmtDateTime(ms / 1000)) + " Uhr";

/** Prozentwert mit Komma, z. B. 51,3 %. */
export const fmtPercent = (value, digits = 0) =>
  isFinite(value) ? value.toFixed(digits).replace(".", ",") + " %" : "–";

/** Zahl mit Komma statt Punkt. */
export const fmtNumber = (value, digits = 1) =>
  isFinite(value) ? value.toFixed(digits).replace(".", ",") : "–";

/** Anzeigenamen der Zeitklassen von chess.com. */
export const TIME_CLASSES = { rapid: "Rapid", blitz: "Blitz", bullet: "Bullet", daily: "Daily" };

/** Führt fn erst aus, wenn eine Weile kein neuer Aufruf kam. */
export function debounce(fn, delay) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), delay);
  };
}

/** Jetzt, in Sekunden seit 1970. */
export const nowSeconds = () => Date.now() / 1000;

/** Erster Buchstabe groß. */
export const capitalize = (text) => text && text[0].toUpperCase() + text.slice(1);
