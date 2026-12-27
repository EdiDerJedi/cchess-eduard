// state.js
//
// Der gemeinsame Zustand der App und einfache Ereignisse.
// Ablauf: Daten in store ändern, dann emit("…") aufrufen. Ansichten hören mit on("…") zu und zeichnen sich neu.

/** Stand des Abgleichs mit Lichess, siehe js/store/lichess-sync.js. */
export const newLichessState = () => ({
  state: "idle",
  msg: "",
  found: 0,
  stand: 0, // bis hier (ms) ist alles geladen
  start: 0, // Beginn des ersten Ladens, solange es noch nicht fertig ist
  until: 0, // so weit zurück ist es schon gekommen
  at: 0, // nächster Versuch nach einem Fehler
  dailyAt: 0, // letzte Frage nach Fernpartien
});

/** Alle Daten der App. */
export const store = {
  settings: {
    username: "", // chess.com-Name, leer bis zur Eingabe im Willkommen
    lichess: "", // Lichess-Name. Einer von beiden genügt
    depth: 12,
    classes: ["rapid", "blitz", "daily"],
    months: 3,
    engines: 0,
    sound: true,
    recheck: false,
  },
  openings: {},
  opfix: {},
  trainerErr: {},
  endgames: {},
  tactics: {},
  play: null, // Partie gegen Stockfish, siehe js/views/play.js
  games: [],
  byId: new Map(),
  analysis: new Map(),
  puzzles: new Map(),
  sync: { state: "idle", msg: "", found: 0 },
  lichess: newLichessState(),
  feed: { stand: 0, need: 0, last: 0, at: 0, back: 0 },
  an: { running: false, paused: false, active: 0, doneSession: 0, error: "", msPerGame: 0 },
  rev: 0,
};

/** Ist ein Konto eingetragen, egal auf welcher Seite? */
export const hasAccount = () => !!(store.settings.username || store.settings.lichess);

/** Name für Überschriften. Sind es zwei verschiedene, stehen beide da. */
export const accountLabel = () => {
  const names = [store.settings.username, store.settings.lichess].filter(Boolean);
  return names.length === 2 && names[0].toLowerCase() === names[1].toLowerCase() ? names[0] : names.join(" · ");
};

const listeners = {};

/** Meldet sich für ein Ereignis an. Gibt eine Funktion zum Abmelden zurück. */
export const on = (event, listener) => {
  (listeners[event] ??= new Set()).add(listener);
  return () => listeners[event].delete(listener);
};

/** Löst ein Ereignis aus. */
export const emit = (event) =>
  listeners[event]?.forEach((listener) => {
    try {
      listener();
    } catch (error) {
      console.error(error);
    }
  });
