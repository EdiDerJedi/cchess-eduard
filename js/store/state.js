// state.js
//
// Der gemeinsame Zustand der App und einfache Ereignisse.
// Ablauf: Daten in store ändern, dann emit("…") aufrufen. Ansichten hören mit on("…") zu und zeichnen sich neu.

/** Alle Daten der App. */
export const store = {
  settings: {
    username: "", // chess.com-Name, leer bis zur Eingabe im Willkommen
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
  feed: { stand: 0, need: 0, last: 0, at: 0, back: 0 },
  an: { running: false, paused: false, active: 0, doneSession: 0, error: "", msPerGame: 0 },
  rev: 0,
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
