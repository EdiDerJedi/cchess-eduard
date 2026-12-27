# Schach-Trainer

Holt deine Partien von chess.com, prüft sie mit Stockfish direkt im Browser und baut daraus ein Training aus deinen eigenen Fehlern.

## Starten

1. [Node.js](https://nodejs.org) ab Version 18 muss installiert sein.
2. Doppelklick auf `start.cmd`. Der Browser öffnet sich mit `http://localhost:8123/`.
3. Das schwarze Fenster offen lassen, solange du trainierst.

Ohne `start.cmd` geht es im Terminal mit `node server.mjs`.

**`index.html` per Doppelklick zu öffnen funktioniert nicht.** Browser blockieren Module, `fetch()` und Worker bei Dateien, die direkt von der Festplatte kommen. Deshalb gibt es den kleinen Server. Er ist nur auf deinem eigenen Rechner erreichbar.

### Fortschritt aus der alten Einzeldatei übernehmen

Der Browser speichert Partien und Lernstand getrennt für jede Adresse. Beim ersten Start ist hier also alles leer. So ziehst du um:

1. Alte HTML-Datei öffnen, **Einstellungen → Sicherung speichern**.
2. Neue Version öffnen, **Einstellungen → Sicherung einlesen**.

Aus demselben Grund sollte der Port 8123 in `server.mjs` so bleiben.

## Ordner

```text
cchess/
├─ index.html          Grundgerüst der Seite, bindet CSS und js/main.js ein
├─ start.cmd           Startet Server und Browser
├─ server.mjs          Kleiner Webserver, braucht keine weiteren Pakete
│
├─ css/                Aufbau und Bausteine, für alle Looks gleich
│  └─ looks/           Farben, Schrift, Brett und Figuren je Look
├─ assets/pieces/      Je Look ein Ordner mit 12 Figuren als SVG
├─ assets/fonts/       Schriften der Looks mit ihren Lizenzen
├─ data/puzzles.txt    Taktik-Puzzles von Lichess, eines pro Zeile
│
├─ engine/             Stockfish
│  ├─ stockfish-voll.wasm / .js    95 MB, spielt stärker. Die .wasm liegt nicht mit im Repo
│  ├─ stockfish-lite.wasm / .js    2 MB, startet sofort
│  └─ engine-worker.js             Startet Stockfish im Hintergrund
│
└─ js/
   ├─ main.js          Einstieg: Menü, Seitenwechsel, Start
   ├─ core/            Allgemeine Helfer: HTML erzeugen, Datenbank, Symbole, Töne
   ├─ chesscom/        Partien von chess.com laden
   ├─ engine/          Stockfish laden und befragen
   ├─ store/           Zustand der App: Partien, Lernstand, Abgleich, Analyse-Warteschlange
   ├─ analysis/        Partien auswerten: Fehler, Zugbewertung, Endspielarten
   ├─ stats/           Statistiken und Vergleich mit anderen Spielern
   ├─ explain/         Erklärungen in deutschen Sätzen
   ├─ training/        Regeln der Übungen: Puzzles, Endspiele, Eröffnungen, Tagesplan
   ├─ data/            Feste Inhalte: Lektionen, Eröffnungskurse, Tipps, Vergleichswerte
   ├─ components/      Bausteine der Oberfläche: Brett, Diagramme, Tabellen
   ├─ views/           Eine Datei pro Seite
   └─ vendor/          Fremder Code: chess.js (Schachregeln)
```

Am Anfang jeder Datei steht, wofür sie da ist.

## So hängt alles zusammen

```text
chess.com ──► store/sync.js ──► store/games.js ──► Datenbank im Browser (IndexedDB)
                                      │
                                      ▼
              store/analysis-queue.js ──► engine/engine.js ──► Stockfish (Worker + WASM)
                                      │
                                      ▼
              analysis/ bewertet Züge und findet Fehler
                                      │
                                      ▼
              views/ zeigt die Ergebnisse, training/ macht Übungen daraus
```

- `store/state.js` enthält alle Daten der laufenden App (`store`).
- Ändert sich etwas, ruft der Code `emit("games")` oder ein ähnliches Ereignis auf. Seiten, die es betrifft, zeichnen sich dann neu.
- Die Adresse bestimmt die Seite: `#/heute` zeigt `js/views/plan.js`. Die Liste steht in `js/main.js` unter `ROUTES`, das Menü mit seinen Reitern darüber unter `AREAS`.
- Beim ersten Besuch zeigt `js/main.js` statt der Seite das Willkommen aus `js/views/welcome.js`.
- Jede Seite hat eine Funktion `render()`. Gibt sie eine Funktion zurück, räumt diese beim Verlassen der Seite auf.

## Wo ändere ich was?

| Ich möchte … | Datei |
| --- | --- |
| Farben oder Schrift eines Looks ändern | `css/looks/spielzeug.css` oder `css/looks/heft.css`, oben bei den Variablen |
| andere Figuren | SVG-Dateien in `assets/pieces/<look>/` austauschen |
| einen neuen Look | siehe [Looks](#looks) |
| das Willkommen | `js/views/welcome.js`, die Beispielpartie steht in `js/data/sample-game.js` |
| eine Seite umbauen | passende Datei in `js/views/` |
| eine neue Seite | Datei in `js/views/` anlegen und in `js/main.js` bei `ROUTES` eintragen, für einen Reiter auch bei `AREAS` |
| Eröffnungen ergänzen | `js/data/opening-courses.js` |
| Endspiel-Lektionen ergänzen | `js/data/endgame-lessons.js` |
| Merksätze zu Fehlern ändern | `js/data/mistake-tips.js` |
| Grenzen für Fehler und Patzer | `js/analysis/mistakes.js` |
| Grenzen für brillante und großartige Züge | `js/analysis/grades.js` |
| Rechentiefe von Stockfish | in der App unter Einstellungen, Startwert in `js/store/state.js` |
| Auswahl der Tagesaufgaben | `js/training/daily-plan.js` |
| Stockfish-Version tauschen | Dateien in `engine/`, die große `.wasm` auch im Engine-Repo, dazu `ENGINE_VERSION` in `js/engine/stockfish-loader.js` |

Nach einer Änderung die Seite im Browser neu laden. Einen Build-Schritt gibt es nicht.

Fehler und Patzer werden bei der Analyse gespeichert. Neue Grenzen dafür gelten also erst einmal nur für neue Partien. Erhöhst du `ANALYSIS_VERSION` in `js/analysis/game-analysis.js`, analysiert die App alle Partien noch einmal.

## Looks

Der Look steht im Attribut `data-look` von `<html>` und wird im Browser gemerkt. Auswählen kann man ihn im Willkommen und in den Einstellungen.

So kommt ein neuer dazu:

1. `css/looks/spielzeug.css` kopieren, umbenennen und überall `data-look="…"` anpassen. Was jede Variable bedeutet, steht oben in `css/base.css`.
2. 12 Figuren in `assets/pieces/<id>/` ablegen (`wK.svg` bis `bP.svg`).
3. Eine eigene Schrift als `.woff2` in `assets/fonts/` legen und oben in der CSS-Datei bei `@font-face` eintragen. Ohne eigene Schrift den Block löschen.
4. Die CSS-Datei in `index.html` eintragen.
5. Den Look in `js/core/look.js` bei `LOOKS` ergänzen.

## Die große Stockfish-Datei

`stockfish-voll.wasm` hat 95 MB und liegt in einem eigenen Repo. Beim Öffnen startet die App sofort mit der Lite-Version und lädt die große Datei nebenher. Danach bleibt sie im Browser gespeichert und wird nicht noch einmal geladen. Klappt das Laden nicht, geht es mit Lite weiter.

**Einrichten:**

1. Im Engine-Repo `stockfish-voll.wasm` ablegen, in den Hauptordner. Über die Webseite von GitHub gehen nur 25 MB, also mit GitHub Desktop hochladen. Die Warnung ab 50 MB ist in Ordnung, die Grenze liegt bei 100 MB.
2. Im Engine-Repo **Settings → Pages** öffnen, als Quelle den Branch `main` wählen und speichern. Im kostenlosen Tarif muss das Repo dafür öffentlich sein.
3. In `js/engine/stockfish-loader.js` die Adresse eintragen:

   ```js
   const FULL_ENGINE_URL = "https://NAME.github.io/REPO/stockfish-voll.wasm";
   ```

Bleibt die Zeile leer, benutzt die veröffentlichte Seite nur die Lite-Version.

- Ein Link auf ein GitHub-Release oder auf Git LFS funktioniert nicht. Browser dürfen diese Dateien von einer anderen Seite aus nicht laden.
- Auf deinem eigenen Rechner nimmt die App zuerst die Datei aus `engine/`. Sie steht in `.gitignore` und landet deshalb nicht in diesem Repo.
- `stockfish-voll.js` und `stockfish-voll.wasm` müssen aus derselben Version stammen. Beim Tauschen auch `ENGINE_VERSION` und `FULL_ENGINE_BYTES` anpassen, dann laden die Besucher die neue Datei.

## Lizenzen

Siehe [LIZENZEN.md](LIZENZEN.md).
