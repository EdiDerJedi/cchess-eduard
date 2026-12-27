// stockfish-loader.js
//
// Lädt Stockfish. Es gibt zwei Versionen:
//
//   lite  stockfish-lite.wasm, etwa 2 MB, liegt im Projekt und startet sofort
//   voll  stockfish-voll.wasm, etwa 95 MB, spielt stärker und kommt aus dem Netz
//
// Ablauf: Lite hilft vom ersten Moment an. Die volle Version lädt nebenher und übernimmt, sobald sie da ist.
// Der Browser behält sie danach, sie wird also nur einmal heruntergeladen.
// Klappt sie nicht (kein Netz, zu wenig Arbeitsspeicher), bleibt es einfach bei Lite.

import { t } from "../core/i18n.js";

/**
 * Adresse der großen Datei. unpkg.com liefert die Dateien des npm-Pakets "stockfish" aus, das ist
 * Stockfish.js von https://github.com/nmrugg/stockfish.js.
 *
 * Ein Link auf das GitHub-Release geht nicht: Browser dürfen es von einer anderen Seite aus nicht laden.
 * Leer ("") heißt: Im Netz läuft nur Lite, auf deinem Rechner weiter die Datei aus dem Ordner engine/.
 */
const FULL_ENGINE_URL = "https://unpkg.com/stockfish@19.0.2/bin/stockfish-19-single.wasm";

/** Bei einer neuen Stockfish-Version erhöhen, dann lädt jeder Browser die große Datei einmal neu. */
const ENGINE_VERSION = "19";

/** Größe der großen Datei in Bytes, nur für die Prozentanzeige. */
const FULL_ENGINE_BYTES = 99169054;

const ENGINE_FOLDER = new URL("../../engine/", import.meta.url);
const STORAGE_KEY = "schachtrainer-engine";
const CACHE_PREFIX = "schachtrainer-stockfish-";
const CACHE_NAME = CACHE_PREFIX + ENGINE_VERSION;

const isLocal = ["localhost", "127.0.0.1"].includes(location.hostname);
const localFile = new URL("stockfish-voll.wasm", ENGINE_FOLDER).href;

/** Woher die volle Version kommen kann, der Reihe nach. */
const FULL_SOURCES = [
  isLocal ? localFile : "",
  FULL_ENGINE_URL ? new URL(FULL_ENGINE_URL, document.baseURI).href : "",
].filter(Boolean);

/** false, wenn es hier nur Lite gibt. Dann verschwindet auch die Auswahl in den Einstellungen. */
export const fullEngineAvailable = FULL_SOURCES.length > 0;

export const ENGINE_LABELS = { voll: t("volle Version"), lite: t("Lite-Version") };

/** Zuletzt gewählte Version aus localStorage. */
const savedChoice = () => {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null; // Speicher ist im Browser gesperrt
  }
};

/** Auf Handys und bei eingeschaltetem Datensparen lädt die große Datei nur auf Wunsch. */
const prefersLite = () =>
  !!navigator.connection?.saveData || matchMedia("(pointer: coarse) and (max-width: 900px)").matches;

const wantedKind = savedChoice() ?? (prefersLite() ? "lite" : "voll");

/**
 * Zustand für die Anzeige.
 * kind = gewählte Version ("voll" oder "lite"), load = Ladefortschritt der vollen Version von 0 bis 1
 * (null: fertig), error = Meldung für die Statusanzeige, changed = wird bei jeder Änderung aufgerufen
 * (gesetzt in main.js).
 */
export const engineInfo = {
  kind: fullEngineAvailable && wantedKind !== "lite" ? "voll" : "lite",
  load: null,
  error: "",
  changed: null,
};

/** Ist die volle Version gewählt und schon einsatzbereit? */
export const isFullReady = () => engineInfo.kind === "voll" && engineInfo.load == null;

/** Merkt sich die Auswahl aus den Einstellungen und startet die App neu. */
export async function chooseEngine(kind) {
  try {
    localStorage.setItem(STORAGE_KEY, kind);
  } catch {}

  // Wer Lite wählt, bekommt den Speicherplatz zurück
  if (kind === "lite") {
    downloadAbort.abort();
    await globalThis.caches?.delete(CACHE_NAME).catch(() => {});
  }
  location.reload();
}

/** Schaltet bis zum nächsten Laden der Seite auf die Lite-Version um. */
export function fallBackToLite(message) {
  if (engineInfo.kind !== "voll") {
    return;
  }
  engineInfo.kind = "lite";
  engineInfo.load = null;
  engineInfo.error = message;
  downloadAbort.abort();
  engineInfo.changed?.();
}

const downloadAbort = new AbortController();

/** Holt eine Datei und meldet einen Fehler, wenn sie fehlt. */
async function fetchFile(url, options) {
  const response = await fetch(url, options);
  if (!response.ok) {
    throw new Error(`${url}: Status ${response.status}`);
  }
  return response;
}

/**
 * Übersetzt eine Antwort zu einem WASM-Modul. Neu verpackt, damit es auch mit Servern klappt, die den
 * Dateityp von .wasm nicht kennen.
 */
const compile = (response) =>
  WebAssembly.compileStreaming(
    new Response(response.body, { headers: { "Content-Type": "application/wasm" } }),
  );

/** Antwort des Servers, die beim Lesen den Fortschritt meldet. */
function withProgress(response) {
  let received = 0;
  let lastPercent = 0;

  const counter = new TransformStream({
    transform(chunk, controller) {
      received += chunk.byteLength;
      controller.enqueue(chunk);
      const percent = Math.min(100, Math.floor((100 * received) / FULL_ENGINE_BYTES));

      // Nur bei jedem vollen Prozent melden, sonst zeichnet sich die Anzeige ständig neu
      if (percent > lastPercent && engineInfo.load != null) {
        lastPercent = percent;
        engineInfo.load = percent / 100;
        engineInfo.changed?.();
      }
    },
  });

  return new Response(response.body.pipeThrough(counter), {
    headers: { "Content-Type": "application/wasm" },
  });
}

/** Speicher des Browsers für die große Datei. null, wenn es ihn nicht gibt oder der Platz nicht reicht. */
async function openStorage() {
  try {
    const { quota = 0, usage = 0 } = (await navigator.storage?.estimate?.()) ?? {};
    if (quota - usage < 1.5 * FULL_ENGINE_BYTES) {
      return null;
    }
    return await caches.open(CACHE_NAME);
  } catch {
    return null;
  }
}

/** Liest die gespeicherte Datei. undefined, wenn sie noch nicht da oder beschädigt ist. */
async function readStored() {
  try {
    // Ältere Stockfish-Versionen löschen
    for (const name of await caches.keys()) {
      if (name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME) {
        await caches.delete(name);
      }
    }

    const stored = await caches.match(localFile, { cacheName: CACHE_NAME });
    return stored && (await compile(stored));
  } catch {
    await globalThis.caches?.delete(CACHE_NAME).catch(() => {});
    return undefined;
  }
}

/** Lädt die volle Version von einer Adresse und legt sie im Browser ab. */
async function download(url) {
  const options = { signal: downloadAbort.signal };
  const response = await fetchFile(url, options);

  // Die Datei aus dem eigenen Ordner liegt schon auf der Festplatte
  const storage = url === localFile ? null : await openStorage();
  if (!storage) {
    return compile(withProgress(response));
  }

  try {
    await storage.put(localFile, withProgress(response));
  } catch (error) {
    if (downloadAbort.signal.aborted) {
      throw error;
    }
    // Speichern ging nicht, dann eben ohne
    return compile(withProgress(await fetchFile(url, options)));
  }

  return (await readStored()) ?? Promise.reject(new Error(t("Die geladene Datei ist beschädigt.")));
}

/** Holt die volle Version: erst aus dem Speicher des Browsers, dann aus dem Netz. */
async function loadFull() {
  const stored = await readStored();
  if (stored) {
    return stored;
  }

  let lastError;
  for (const url of FULL_SOURCES) {
    try {
      return await download(url);
    } catch (error) {
      if (downloadAbort.signal.aborted) {
        throw error;
      }
      lastError = error;
    }
  }
  throw lastError;
}

// Die volle Version lädt sofort beim Start der App im Hintergrund
let fullModule = null;

if (engineInfo.kind === "voll") {
  engineInfo.load = 0;
  fullModule = loadFull();

  fullModule.then(
    () => {
      engineInfo.load = null;
      engineInfo.changed?.();
    },
    (error) => {
      console.warn("Volle Version:", error);
      fallBackToLite(t("Die volle Version konnte nicht geladen werden."));
    },
  );
}

/** Wartet, bis feststeht, ob die volle Version läuft. Bricht nie mit einem Fehler ab. */
export const fullEngineSettled = async () => {
  await fullModule?.catch(() => {});
};

let liteModule = null;

/**
 * Liefert das übersetzte Modul, jede Version wird nur einmal geladen.
 * waitForFull = true wartet auf die volle Version (Analyse der Partien). Sonst springt Lite ein, solange
 * sie noch lädt (Training und eigene Varianten). onlyLite = true nimmt immer Lite.
 */
export async function getModule(waitForFull, onlyLite = false) {
  if (!onlyLite && engineInfo.kind === "voll" && (waitForFull || isFullReady())) {
    try {
      return { kind: "voll", module: await fullModule };
    } catch {
      // Weiter mit der Lite-Version, die Meldung steht schon in engineInfo.error
    }
  }

  liteModule ??= fetchFile(new URL("stockfish-lite.wasm", ENGINE_FOLDER)).then(compile);

  try {
    return { kind: "lite", module: await liteModule };
  } catch (error) {
    liteModule = null; // Beim nächsten Mal neu versuchen
    throw error;
  }
}

/** Adresse des Workers. Er bekommt den Namen der Stockfish-Datei mit, siehe engine/engine-worker.js. */
export const workerUrl = (kind) => new URL(`engine-worker.js?js=stockfish-${kind}.js`, ENGINE_FOLDER);
