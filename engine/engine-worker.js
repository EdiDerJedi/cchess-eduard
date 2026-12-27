// engine-worker.js
//
// Startet Stockfish in einem Web Worker, damit die Seite beim Rechnen nicht ruckelt.
//
// Ablauf:
//   1. js/engine/engine.js startet diesen Worker und schickt als erste Nachricht das fertige WASM-Modul.
//   2. Der Worker lädt stockfish-voll.js oder stockfish-lite.js (steht in der Adresse hinter ?js=).
//   3. Ab dann gehören alle Nachrichten Stockfish: UCI-Befehle hinein, Antworten heraus.
//
// Normalerweise lädt stockfish.js die .wasm-Datei selbst. Hier laufen aber mehrere Worker gleichzeitig,
// und jeder müsste 95 MB laden und übersetzen. Deshalb bekommt jeder das schon übersetzte Modul geschickt.

const scriptName = new URLSearchParams(location.search).get("js");

// Fehler gehen als Text mit "!fehler " am Anfang zurück, engine.js erkennt sie daran
const report = (error) => postMessage("!fehler " + ((error && error.message) || error));
addEventListener("unhandledrejection", (event) => report(event.reason));

onmessage = (event) => {
  const module = event.data;
  onmessage = null; // Stockfish setzt gleich sein eigenes onmessage

  // Stockfish will die .wasm-Datei laden und bekommt stattdessen eine leere Antwort …
  self.fetch = () =>
    Promise.resolve(new Response(new Uint8Array(1), { headers: { "Content-Type": "application/wasm" } }));

  // … und beim Starten das Modul, das schon da ist
  WebAssembly.instantiateStreaming = (response, imports) =>
    WebAssembly.instantiate(module, imports).then((instance) => ({ instance, module }));

  // Nur die beiden bekannten Dateien zulassen
  if (scriptName === "stockfish-voll.js" || scriptName === "stockfish-lite.js") {
    importScripts(scriptName);
  } else {
    report("Unbekannte Engine-Datei: " + scriptName);
  }
};
