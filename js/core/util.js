// util.js
//
// Allgemeine Helfer: Zeit, Zahlen und Formatierung für die Anzeige.
// Zeitpunkte sind in der App meistens Sekunden seit 1970 (wie bei chess.com), nicht Millisekunden.

import { isEnglish, LOCALE, t } from "./i18n.js";

/** Wartet die angegebene Zeit in Millisekunden. */
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Hält einen Wert zwischen min und max. */
export const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

/** Ein Tag in Sekunden. */
export const DAY = 86400;

// Englisch mit Monatsnamen, weil 03/04 je nach Land etwas anderes heißt
const month = isEnglish ? "short" : "2-digit";

const dateFormat = new Intl.DateTimeFormat(LOCALE, { day: "2-digit", month, year: "numeric" });

const TIME = { hour: "2-digit", minute: "2-digit", hourCycle: "h23" };

const dateTimeFormat = new Intl.DateTimeFormat(LOCALE, { day: "2-digit", month, ...TIME });

const decimals = (value, digits) =>
  isEnglish ? value.toFixed(digits) : value.toFixed(digits).replace(".", ",");

/** Datum, z. B. 27.12.2026 oder Dec 27, 2026. Die ersten sechs Zeichen sind in beiden Sprachen Tag und Monat. */
export const fmtDate = (seconds) => dateFormat.format(new Date(seconds * 1000));

/** Datum mit Uhrzeit, z. B. 27.12., 18:30. */
export const fmtDateTime = (seconds) => dateTimeFormat.format(new Date(seconds * 1000));

/** Uhrzeit, an anderen Tagen mit Datum. Erwartet Millisekunden. */
export const fmtClock = (ms) =>
  (new Date(ms).toDateString() === new Date().toDateString()
    ? new Date(ms).toLocaleTimeString(LOCALE, TIME)
    : fmtDateTime(ms / 1000)) + t(" Uhr");

/** Prozentwert mit Komma, z. B. 51,3 %. */
export const fmtPercent = (value, digits = 0) => (isFinite(value) ? decimals(value, digits) + t(" %") : "–");

/** Zahl mit Komma statt Punkt, auf Englisch mit Punkt. */
export const fmtNumber = (value, digits = 1) => (isFinite(value) ? decimals(value, digits) : "–");

/** Anzeigenamen der Zeitklassen von chess.com. */
export const TIME_CLASSES = { rapid: "Rapid", blitz: "Blitz", bullet: "Bullet", daily: "Daily" };

/** Name der Bedenkzeit. Klassisch und UltraBullet gibt es nur bei Lichess, siehe js/lichess/api.js. */
export const timeClassName = ({ tc, speed }) =>
  speed === "classical" ? t("Klassisch") : speed === "ultraBullet" ? "UltraBullet" : TIME_CLASSES[tc] || tc;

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
