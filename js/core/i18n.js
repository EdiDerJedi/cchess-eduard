// i18n.js
//
// Sprache der App: Deutsch oder Englisch. Die Texte stehen überall auf Deutsch im Code, und der deutsche Text ist
// zugleich der Schlüssel für die Übersetzung in js/i18n/.
//
//   t("Partie nicht gefunden")          fester Text
//   t`${done} von ${total} Partien`     Text mit Werten, Schlüssel: "{0} von {1} Partien"
//   t("Fehler##Einzahl")                gleiches deutsches Wort, andere Übersetzung. Angezeigt wird nur der Teil vor ##
//
// Fehlt eine Übersetzung, erscheint der deutsche Text. Gewechselt wird in den Einstellungen, danach lädt die App neu.
// In die Datenbank gehören keine übersetzten Texte, sonst bleiben sie nach dem Wechsel in der alten Sprache stehen.

const STORAGE_KEY = "schachtrainer-sprache";

export const LANGUAGES = [
  { id: "de", name: "Deutsch" },
  { id: "en", name: "English" },
];

function storedLanguage() {
  try {
    return localStorage.getItem(STORAGE_KEY) === "en" ? "en" : "de";
  } catch {
    return "de"; // Speicher gesperrt
  }
}

export const language = storedLanguage();
export const isEnglish = language === "en";

/** Für Datum und Zahlen. */
export const LOCALE = isEnglish ? "en-US" : "de-DE";

// Deutsch braucht kein Wörterbuch, deshalb wird es nur bei Bedarf geladen
const dictionary = isEnglish ? (await import("../i18n/en.js")).default : {};

const fill = (text, values) => text.replace(/\{(\d+)\}/g, (match, index) => values[index]);

/** Übersetzt einen Text, siehe oben. */
export function t(text, ...values) {
  const key = Array.isArray(text) ? text.reduce((all, part, index) => `${all}{${index - 1}}${part}`) : text;
  const translation = Object.hasOwn(dictionary, key) ? dictionary[key] : key.split("##")[0];

  return typeof translation === "function" ? translation(...values) : fill(translation, values);
}

// Kennungen, an denen der Lernstand hängt, und Schalter für den Code
const NOT_TEXT = new Set(["id", "group", "goal", "side", "families", "fen"]);

/** Übersetzt alle Texte in verschachtelten Daten, zum Beispiel in den Kursen. */
export function translated(data) {
  if (!isEnglish) {
    return data;
  }
  if (typeof data === "string") {
    return t(data);
  }
  if (Array.isArray(data)) {
    return data.map(translated);
  }
  return data && typeof data === "object"
    ? Object.fromEntries(
        Object.entries(data).map(([key, value]) => [key, NOT_TEXT.has(key) ? value : translated(value)]),
      )
    : data;
}

/** Übersetzt, was fest in index.html steht. Einmal beim Start aufrufen. */
export function translatePage() {
  document.documentElement.lang = language;
  if (!isEnglish) {
    return;
  }
  document.title = t(document.title);

  const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (texts.nextNode()) {
    const text = texts.currentNode.data.trim();
    if (text) {
      texts.currentNode.data = texts.currentNode.data.replace(text, () => t(text));
    }
  }

  for (const name of ["title", "aria-label"]) {
    for (const element of document.querySelectorAll(`body [${name}]`)) {
      element.setAttribute(name, t(element.getAttribute(name)));
    }
  }
}

/** Merkt sich die Sprache in diesem Browser und lädt die App neu. */
export function setLanguage(id) {
  if (id === language) {
    return;
  }
  try {
    localStorage.setItem(STORAGE_KEY, id);
  } catch {
    return; // Speicher gesperrt: Nach dem Neuladen wäre alles wie vorher
  }
  location.reload();
}
