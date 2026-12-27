// backup-files.mjs
//
// Automatische Sicherung: nimmt einmal am Tag den Stand der App an und legt ihn als Datei ab.
// server.mjs reicht alle Anfragen unter /api/sicherung hierher weiter.
//
//   GET  /api/sicherung            Ordner und Zeitpunkt der letzten Sicherung
//   POST /api/sicherung            neue Sicherung, höchstens eine pro Tag
//   GET  /api/sicherung/angebot    die beste Sicherung zum Wiederherstellen, ohne Inhalt
//   GET  /api/sicherung/datei/…    Inhalt einer Sicherung
//
// Der Ordner liegt mit Absicht außerhalb des Projekts: Das Repo ist öffentlich, die Daten sind es nicht.

import { mkdir, open, readdir, readFile, realpath, rename, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const API_PATH = "/api/sicherung";

/** So viele Sicherungen bleiben liegen. */
const KEEP = 7;

/** Größer wird keine Sicherung angenommen. */
const MAX_BYTES = 256 * 1024 * 1024;

/** Nur Dateien mit genau diesem Namen fasst das Programm an, alles andere im Ordner bleibt unberührt. */
const FILE_NAME = /^schach-sicherung-(\d{4}-\d{2}-\d{2})\.json$/;

/** Diese Einträge aus der Tabelle meta sind kein Lernstand. */
const NOT_LEARNED = ["settings", "stand", "lichess", "plan", "play"];

/** Fehler mit HTTP-Status und einem Text, den die App anzeigen darf. */
class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** Heutiges Datum nach der Uhr dieses Rechners, z. B. 2026-12-27. */
function today() {
  const now = new Date();
  const pad = (number) => String(number).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Fasst eine Sicherung zusammen. Wirft einen Fehler, wenn es keine ist. */
function summarize(backup) {
  if (
    backup?.app !== "schachtrainer" ||
    !["games", "analysis", "puzzles", "meta"].every((store) => Array.isArray(backup[store]))
  ) {
    throw new RequestError(400, "Das ist keine Sicherung vom Schach-Trainer.");
  }

  const settings = backup.meta.find((record) => record?.id === "settings")?.value;
  // Mit zwei Konten steht hier der Name bei chess.com
  const username = [settings?.username, settings?.lichess].find((name) => name && typeof name === "string") || "";

  // Umfang des Lernstands: einfach die Länge aller Einträge, dann zählen auch künftige Übungen mit
  const learned = [
    ...backup.puzzles.filter((puzzle) => puzzle?.tries > 0),
    ...backup.meta
      .filter((record) => record && !NOT_LEARNED.includes(record.id))
      .map((record) => record.value)
      .filter((value) => value && Object.keys(value).length),
  ].reduce((sum, value) => sum + JSON.stringify(value).length, 0);

  // Ohne Namen gibt es höchstens die Beispielpartie
  return { username, games: username ? backup.games.length : 0, learned, exported: backup.exported };
}

const isEmpty = ({ games, learned }) => !games && !learned;

/** Der Eintrag mit dem größten Wert, bei Gleichstand der neueste. entries ist nach Datum sortiert, neueste zuerst. */
const largest = (entries, key) =>
  entries.reduce((best, entry) => (!best || entry[key] > best[key] ? entry : best), null);

/**
 * Welche Dateien dürfen weg? Es bleiben höchstens KEEP. Die mit den meisten Partien und die mit dem größten
 * Lernstand sind immer dabei: Sonst würde ein geleerter Browser nach einer Woche alle guten Sicherungen verdrängen.
 */
export function filesToDelete(entries) {
  const keep = new Set([entries[0], largest(entries, "games"), largest(entries, "learned")]);
  for (const entry of entries) {
    if (keep.size < KEEP) {
      keep.add(entry);
    }
  }
  return entries.filter((entry) => !keep.has(entry));
}

/** Die neueste Sicherung, die nicht viel kleiner ist als eine andere desselben Spielers. */
export function bestToRestore(entries) {
  const usable = entries.filter((entry) => !entry.broken && !isEmpty(entry));
  const nameOf = (entry) => entry.username.toLowerCase();
  const latestName = nameOf(usable.find((entry) => entry.username) ?? { username: "" });
  const own = usable.filter((entry) => nameOf(entry) === latestName);
  const isLarge = (entry, key) => entry[key] >= largest(own, key)[key] / 2;

  return own.find((entry) => isLarge(entry, "games") && isLarge(entry, "learned")) ?? largest(own, "learned");
}

/** Der Standardordner. Ein anderer Port hat im Browser eigene Daten und bekommt deshalb auch einen eigenen Ordner. */
export const defaultFolder = (port) =>
  path.join(os.homedir(), "Schach-Sicherung" + (port === 8123 ? "" : `-${port}`));

/** Baut den Teil des Servers, der sich um Sicherungen kümmert. root = Projektordner. */
export function createBackupHandler({ root, port, folder }) {
  const summaries = new Map();
  let queue = Promise.resolve();

  /** Verhindert, dass Daten im Projektordner und damit womöglich auf GitHub landen. */
  function checkOutside(projectFolder, backupFolder) {
    const relative = path.relative(projectFolder, backupFolder);
    const isOutside = relative === ".." || relative.startsWith(".." + path.sep) || path.isAbsolute(relative);
    if (!isOutside) {
      throw new RequestError(500, "Der Ordner für Sicherungen darf nicht im Projektordner liegen.");
    }
  }

  /** Legt den Ordner an, wenn er fehlt. */
  async function prepareFolder() {
    checkOutside(root, folder);
    await mkdir(folder, { mode: 0o700 }).catch((error) => {
      if (error.code !== "EEXIST") {
        throw error;
      }
    });
    // Noch einmal mit den echten Pfaden, falls eine Verknüpfung ins Projekt führt
    checkOutside(await realpath(root), await realpath(folder));
  }

  /** Alle Sicherungen, neueste zuerst. */
  async function listFiles() {
    const names = await readdir(folder).catch((error) => {
      if (error.code === "ENOENT") {
        return [];
      }
      throw error;
    });
    return names
      .filter((name) => FILE_NAME.test(name))
      .sort()
      .reverse();
  }

  /** Wie listFiles(), aber mit Zusammenfassung. Eine kaputte Datei zählt als leer. */
  async function readSummaries() {
    const entries = [];
    for (const name of await listFiles()) {
      const file = path.join(folder, name);
      const info = await stat(file);
      const version = `${info.size}-${info.mtimeMs}`;
      let known = summaries.get(name);

      if (known?.version !== version) {
        let summary;
        try {
          summary = summarize(JSON.parse(await readFile(file, "utf8")));
        } catch {
          summary = { username: "", games: 0, learned: 0, broken: true };
        }
        known = { ...summary, version, name, day: FILE_NAME.exec(name)[1] };
        summaries.set(name, known);
      }
      entries.push(known);
    }
    return entries;
  }

  /** Legt die Sicherung von heute an und räumt danach auf. */
  async function save(text) {
    let backup;
    try {
      backup = JSON.parse(text);
    } catch {
      throw new RequestError(400, "Die Sicherung ist unlesbar.");
    }
    if (isEmpty(summarize(backup))) {
      throw new RequestError(422, "Es gibt noch nichts zu sichern.");
    }

    await prepareFolder();

    const name = `schach-sicherung-${today()}.json`;
    if ((await listFiles()).includes(name)) {
      return;
    }

    // Erst vollständig schreiben, dann umbenennen. So bleibt nach einem Absturz keine halbe Sicherung liegen
    const partFile = path.join(folder, "schach-sicherung.teil");
    try {
      const handle = await open(partFile, "w", 0o600);
      try {
        await handle.writeFile(text);
        await handle.sync();
      } finally {
        await handle.close();
      }
      await rename(partFile, path.join(folder, name));
    } catch (error) {
      await rm(partFile, { force: true }).catch(() => {});
      throw error;
    }

    // Die Sicherung steht. Klappt das Aufräumen nicht, holt es die nächste nach
    try {
      for (const entry of filesToDelete(await readSummaries())) {
        await rm(path.join(folder, entry.name));
        summaries.delete(entry.name);
      }
    } catch (error) {
      console.error("Alte Sicherungen konnten nicht gelöscht werden: " + error.message);
    }
  }

  async function status() {
    const [name] = await listFiles();
    const info = name && (await stat(path.join(folder, name)));
    return {
      folder,
      savedAt: info ? info.mtimeMs : null,
      savedToday: name === `schach-sicherung-${today()}.json`,
    };
  }

  /**
   * Lässt nur die App selbst durch.
   * Host: Eine fremde Adresse, die auf diesen Rechner zeigt (DNS-Rebinding), fällt hier auf.
   * Origin und Sec-Fetch-Site: Der Browser nennt damit die Seite, von der die Anfrage kommt.
   * X-Schach-Trainer: Eigene Kopfzeilen darf eine fremde Seite nicht ohne Erlaubnis mitschicken.
   */
  function checkSender({ method, headers }) {
    const isOwnHost = [`localhost:${port}`, `127.0.0.1:${port}`].includes(headers.host);
    const isOwnOrigin =
      headers.origin === `http://${headers.host}` || (headers.origin === undefined && method === "GET");
    const site = headers["sec-fetch-site"];

    if (
      !isOwnHost ||
      !isOwnOrigin ||
      (site !== undefined && site !== "same-origin") ||
      headers["x-schach-trainer"] !== "1"
    ) {
      throw new RequestError(403, "Nur für den Schach-Trainer auf diesem Rechner.");
    }
  }

  async function readBody(request) {
    if (Number(request.headers["content-length"]) > MAX_BYTES) {
      throw new RequestError(413, "Die Sicherung ist zu groß.");
    }
    const chunks = [];
    let size = 0;
    for await (const chunk of request) {
      size += chunk.length;
      if (size > MAX_BYTES) {
        throw new RequestError(413, "Die Sicherung ist zu groß.");
      }
      chunks.push(chunk);
    }
    return Buffer.concat(chunks).toString("utf8");
  }

  async function answer(request, pathname) {
    checkSender(request);
    const route = pathname.slice(API_PATH.length);

    if (request.method === "POST" && !route) {
      const text = await readBody(request);
      // Nacheinander, falls die App in zwei Tabs offen ist
      const job = queue.then(() => save(text));
      queue = job.catch(() => {});
      await job;
      return status();
    }
    if (request.method !== "GET") {
      throw new RequestError(405, "Nicht erlaubt");
    }
    if (!route) {
      return status();
    }
    if (route === "/angebot") {
      const best = bestToRestore(await readSummaries());
      return best && { name: best.name, day: best.day, username: best.username, games: best.games };
    }

    const name = route.startsWith("/datei/") ? route.slice("/datei/".length) : "";
    if (!FILE_NAME.test(name) || !(await listFiles()).includes(name)) {
      throw new RequestError(404, "Diese Sicherung gibt es nicht.");
    }
    return readFile(path.join(folder, name));
  }

  /** Beantwortet die Anfrage. Liefert false, wenn sie nichts mit Sicherungen zu tun hat. */
  return function handleBackup(request, response) {
    const pathname = request.url.split("?")[0];
    if (pathname !== API_PATH && !pathname.startsWith(API_PATH + "/")) {
      return false;
    }

    const send = (status, content) => {
      response.writeHead(status, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        "Cross-Origin-Resource-Policy": "same-origin",
        "X-Content-Type-Options": "nosniff",
        // Der Rest einer abgelehnten Anfrage wird nicht mehr gelesen
        ...(status >= 400 && { Connection: "close" }),
      });
      response.end(Buffer.isBuffer(content) ? content : JSON.stringify(content));
    };

    answer(request, pathname).then(
      (content) => send(200, content),
      (error) => {
        if (!error.status) {
          console.error("Sicherung fehlgeschlagen: " + error.message);
        }
        const message =
          error.status
            ? error.message
            : error.code === "ENOSPC"
              ? "Auf dem Rechner ist kein Speicherplatz mehr frei."
              : `In den Ordner ${folder} kann nicht geschrieben werden (${error.code || error.message}).`;
        send(error.status || 500, { error: message });
      },
    );
    return true;
  };
}
