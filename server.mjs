// server.mjs
//
// Kleiner Webserver für den Schach-Trainer. Braucht nur Node.js, keine weiteren Pakete.
//
//   node server.mjs          startet den Server
//   node server.mjs --open   öffnet zusätzlich den Browser (so machen es start.cmd und start.command)
//
// Warum ein Server? Browser erlauben Module, fetch() und Worker nicht, wenn man eine HTML-Datei
// direkt per Doppelklick öffnet.

import { createServer } from "node:http";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createBackupHandler, defaultFolder } from "./backup-files.mjs";

const ROOT = path.dirname(fileURLToPath(import.meta.url));

// Den Port nicht ohne Grund ändern: Der Browser speichert Partien und Lernstand getrennt für jede Adresse.
// Mit einem anderen Port wäre alles scheinbar leer.
const PORT = Number(process.env.PORT) || 8123;
const URL_IN_BROWSER = `http://localhost:${PORT}/`;

// Automatische Sicherung, siehe backup-files.mjs. Ein anderer Ordner geht mit SICHERUNG_ORDNER=/pfad/zum/ordner
const handleBackup = createBackupHandler({
  root: ROOT,
  port: PORT,
  folder: process.env.SICHERUNG_ORDNER ? path.resolve(process.env.SICHERUNG_ORDNER) : defaultFolder(PORT),
});

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".wasm": "application/wasm",
};

/** Macht aus der Adresse einen Dateipfad. Liefert null für alles, was nicht zum Projekt gehört. */
function resolveFile(url) {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(url, URL_IN_BROWSER).pathname);
  } catch {
    return null;
  }

  // Versteckte Dateien und Ordner (.git, .claude …) bleiben unsichtbar
  if (pathname.includes("\0") || pathname.split(/[\\/]/).some((part) => part.startsWith("."))) {
    return null;
  }

  const file = path.join(ROOT, pathname.endsWith("/") ? pathname + "index.html" : pathname);
  return file.startsWith(ROOT + path.sep) ? file : null;
}

const server = createServer(async (request, response) => {
  const fail = (status, text) => {
    response.writeHead(status, { "Content-Type": "text/plain; charset=utf-8" });
    response.end(text);
  };

  if (handleBackup(request, response)) {
    return;
  }

  if (request.method !== "GET" && request.method !== "HEAD") {
    return fail(405, "Nur Lesen erlaubt");
  }

  const file = resolveFile(request.url);
  const info = file && (await stat(file).catch(() => null));
  if (!info?.isFile()) {
    return fail(404, "Nicht gefunden");
  }

  // Der Browser fragt jedes Mal nach, lädt aber nur geänderte Dateien neu (wichtig bei 95 MB Stockfish)
  const etag = `"${info.size}-${Math.round(info.mtimeMs)}"`;
  const headers = {
    "Content-Type": MIME_TYPES[path.extname(file).toLowerCase()] || "application/octet-stream",
    "Cache-Control": "no-cache",
    ETag: etag,
  };

  if (request.headers["if-none-match"] === etag) {
    response.writeHead(304, headers);
    return response.end();
  }

  response.writeHead(200, { ...headers, "Content-Length": info.size });
  if (request.method === "HEAD") {
    return response.end();
  }

  createReadStream(file)
    .on("error", () => response.destroy())
    .pipe(response);
});

function openBrowser() {
  if (!process.argv.includes("--open")) {
    return;
  }
  const [command, ...args] =
    process.platform === "win32"
      ? ["cmd", "/c", "start", "", URL_IN_BROWSER]
      : [process.platform === "darwin" ? "open" : "xdg-open", URL_IN_BROWSER];
  spawn(command, args, { stdio: "ignore", detached: true })
    .on("error", () => {})
    .unref();
}

/** Antwortet auf dem Port schon der Schach-Trainer, zum Beispiel aus einem zweiten Fenster? */
const isAlreadyRunning = () =>
  fetch(URL_IN_BROWSER)
    .then((response) => response.text())
    .then((html) => html.includes("<title>Schach-Trainer"))
    .catch(() => false);

server.on("error", async (error) => {
  if (error.code !== "EADDRINUSE") {
    throw error;
  }

  if (await isAlreadyRunning()) {
    console.log("Der Schach-Trainer läuft schon: " + URL_IN_BROWSER);
    openBrowser();
    return;
  }

  console.error(`Port ${PORT} ist von einem anderen Programm belegt. Beende es und starte noch einmal.`);
  process.exitCode = 1;
});

// Nur auf diesem Rechner erreichbar, nicht im Netzwerk
server.listen(PORT, "127.0.0.1", () => {
  console.log("Schach-Trainer läuft: " + URL_IN_BROWSER);
  console.log("Zum Beenden dieses Fenster schließen oder Strg+C drücken.");
  openBrowser();
});
