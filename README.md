# Schach-Trainer

Holt deine Partien von chess.com und Lichess, prüft sie mit Stockfish direkt im Browser und baut daraus ein Training aus deinen eigenen Fehlern.

## Starten

1. [Node.js](https://nodejs.org) ab Version 18 muss installiert sein.
2. Doppelklick auf `start.cmd` (Windows) oder `start.command` (Mac). Der Browser öffnet sich mit `http://localhost:8123/`.
3. Das Fenster, das dabei aufgeht, offen lassen, solange du trainierst.

Ohne Startdatei geht es im Terminal mit `node server.mjs`, auch wenn der Mac `start.command` nach einem ZIP-Download blockiert.

**`index.html` per Doppelklick zu öffnen funktioniert nicht.** Browser blockieren Module, `fetch()` und Worker bei Dateien, die direkt von der Festplatte kommen. Deshalb gibt es den kleinen Server. Er ist nur auf deinem eigenen Rechner erreichbar.

### Fortschritt aus der alten Einzeldatei übernehmen

Der Browser speichert Partien und Lernstand getrennt für jede Adresse. Beim ersten Start ist hier also alles leer. So ziehst du um:

1. Alte HTML-Datei öffnen, **Einstellungen → Sicherung speichern**.
2. Neue Version öffnen, im Menü bei den drei Strichen **Einstellungen → Sicherung einlesen**.

### Automatische Sicherung

Einmal am Tag, wenn du die App benutzt, legt der Server deinen Stand als Datei in den Ordner `Schach-Sicherung` in deinem Benutzerordner (Mac: `/Users/<name>`, Windows: `C:\Users\<name>`). Es bleiben höchstens 7 Sicherungen. Die mit den meisten Partien und die mit dem größten Lernstand sind immer dabei, damit ein geleerter Browser sie nicht verdrängt.

- **Zurückholen:** Ist der Browser leer, bietet das Willkommen die Sicherung an. Ältere Dateien liest du mit **Einstellungen → Sicherung einlesen** ein.
- **Anderer Ordner:** Umgebungsvariable `SICHERUNG_ORDNER` setzen. Im Projektordner nimmt der Server keine Sicherung an, denn das Repo ist öffentlich.
- **Auf GitHub Pages** gibt es keinen Server, der sichern könnte. Dort hilft nur **Einstellungen → Sicherung speichern**.

### Port

Der Browser speichert für jede Adresse getrennt, deshalb sollte der Port 8123 in `server.mjs` so bleiben.

## Ordner

```text
cchess/
├─ index.html          Grundgerüst der Seite, bindet CSS und js/main.js ein
├─ start.cmd           Startet Server und Browser (Windows)
├─ start.command       Dasselbe für den Mac
├─ server.mjs          Kleiner Webserver, braucht keine weiteren Pakete
├─ backup-files.mjs    Teil des Servers: schreibt und liest die automatischen Sicherungen
│
├─ css/                Aufbau und Bausteine, für alle Looks gleich. dock.css ist die schwebende Menüleiste, layout-stage.css macht das Brett so hoch wie das Fenster
│  └─ looks/           Farben, Schrift, Brett und Figuren je Look. dunkel.css teilen sich mehrere dunkle Looks
├─ assets/pieces/      Je Look ein Ordner mit 12 Figuren als SVG
├─ assets/fonts/       Schriften der Looks mit ihren Lizenzen
├─ data/puzzles.txt    Taktik-Puzzles von Lichess, eines pro Zeile
│
├─ engine/             Stockfish
│  ├─ stockfish-voll.wasm / .js    95 MB, spielt stärker. Die .wasm liegt nicht mit im Repo, sie kommt aus dem Netz
│  ├─ stockfish-lite.wasm / .js    2 MB, startet sofort
│  └─ engine-worker.js             Startet Stockfish im Hintergrund
│
└─ js/
   ├─ main.js          Einstieg: Menü, Seitenwechsel, Start
   ├─ core/            Allgemeine Helfer: HTML erzeugen, Datenbank, Symbole, Töne, Sprache
   ├─ i18n/            Englische Übersetzungen aller Texte
   ├─ chesscom/        Partien von chess.com laden
   ├─ lichess/         Partien von Lichess laden
   ├─ engine/          Stockfish laden und befragen
   ├─ store/           Zustand der App: Partien, Lernstand, Abgleich, Analyse-Warteschlange
   ├─ analysis/        Partien auswerten: Fehler, Zugbewertung, Endspielarten
   ├─ stats/           Statistiken und Vergleich mit anderen Spielern
   ├─ explain/         Erklärungen in ganzen Sätzen
   ├─ training/        Regeln der Übungen: eigene Fehler, Puzzles, Endspiele, Eröffnungen
   ├─ data/            Feste Inhalte: Lektionen, Eröffnungskurse, Tipps, Vergleichswerte
   ├─ components/      Bausteine der Oberfläche: Brett, Diagramme, Tabellen
   ├─ views/           Eine Datei pro Seite
   └─ vendor/          Fremder Code: chess.js (Schachregeln)
```

Am Anfang jeder Datei steht, wofür sie da ist.

## So hängt alles zusammen

```text
chess.com ──► store/sync.js ──────────┐
Lichess ────► store/lichess-sync.js ──┴► store/games.js ──► Datenbank im Browser (IndexedDB)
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
- Partien von Lichess tragen `site: "lichess"`, bei chess.com fehlt das Feld (`js/core/sites.js`). Alles läuft über beide zusammen, nur Wertungen dürfen nie gemischt werden.
- Ändert sich etwas, ruft der Code `emit("games")` oder ein ähnliches Ereignis auf. Seiten, die es betrifft, zeichnen sich dann neu.
- Die Adresse bestimmt die Seite: `#/fehler` zeigt `js/views/mistakes.js`. Die Liste steht in `js/main.js` unter `ROUTES`, das Menü mit seinen Reitern darüber unter `AREAS`. Welche Seite beim Öffnen kommt, steht dort unter `START_PAGE`.
- Beim ersten Besuch zeigt `js/main.js` statt der Seite das Willkommen aus `js/views/welcome.js`, nach der Eingabe des Namens geht es mit `#/willkommen` weiter.
- Jede Seite hat eine Funktion `render()`. Gibt sie eine Funktion zurück, räumt diese beim Verlassen der Seite auf.

## Wo ändere ich was?

| Ich möchte … | Datei |
| --- | --- |
| Farben oder Schrift eines Looks ändern | passende Datei in `css/looks/`, oben bei den Variablen |
| andere Figuren | SVG-Dateien in `assets/pieces/<look>/` austauschen |
| einen neuen Look | siehe [Looks](#looks) |
| das Willkommen | `js/views/welcome.js`, die Seite danach `js/views/first-look.js`, beide mit `css/welcome.css`. Die Beispielpartie steht in `js/data/sample-game.js` |
| eine Seite umbauen | passende Datei in `js/views/` |
| eine neue Seite | Datei in `js/views/` anlegen und in `js/main.js` bei `ROUTES` eintragen, für einen Reiter auch bei `AREAS` |
| Eröffnungen ergänzen | `js/data/opening-courses.js` |
| Endspiel-Lektionen ergänzen | `js/data/endgame-lessons.js` |
| Spielstärken unter „Spielen“ | `js/training/play-levels.js` |
| Texte oder die englische Übersetzung ändern | siehe [Sprachen](#sprachen) |
| Merksätze zu Fehlern ändern | `js/data/mistake-tips.js` |
| Grenzen für Fehler und Patzer | `js/analysis/mistakes.js` |
| Grenzen für brillante und großartige Züge | `js/analysis/grades.js` |
| Rechentiefe von Stockfish | in der App unter Einstellungen, Startwert in `js/store/state.js` |
| Unterpunkte, Farben und Stapelgröße bei „Eigene Fehler“ | `js/training/mistake-areas.js` |
| Wann gelöste eigene Fehler noch einmal kommen | `js/training/repeat.js` |
| Ordner oder Anzahl der automatischen Sicherungen | `backup-files.mjs`, wann gesichert wird steht in `js/store/auto-backup.js` |
| Stockfish-Version tauschen | siehe [Die große Stockfish-Datei](#die-große-stockfish-datei) |

Nach einer Änderung die Seite im Browser neu laden. Einen Build-Schritt gibt es nicht.

Fehler und Patzer werden bei der Analyse gespeichert. Neue Grenzen dafür gelten also erst einmal nur für neue Partien. Erhöhst du `ANALYSIS_VERSION` in `js/analysis/game-analysis.js`, analysiert die App alle Partien noch einmal.

Die neuesten 100 Partien kommen zuerst dran (`FIRST_BATCH` in `js/store/analysis-queue.js`), die älteren danach. Kommt in den ersten zwölf Zügen genau dieselbe Stellung noch einmal vor, übernimmt `js/store/position-cache.js` das Ergebnis, statt neu zu rechnen.

Die Züge einer Partie liest `js/analysis/quick-moves.js`, denn chess.js bräuchte bei über tausend Partien mehrere Sekunden. Beide liefern dasselbe. Ist eine Partie ungewöhnlich aufgeschrieben, übernimmt chess.js.

## Looks

Der Look steht im Attribut `data-look` von `<html>` und wird im Browser gemerkt. Auswählen kann man ihn im Willkommen und in den Einstellungen.

So kommt ein neuer dazu:

1. `css/looks/spielzeug.css` kopieren, umbenennen und überall `data-look="…"` anpassen. Was jede Variable bedeutet, steht oben in `css/base.css`.
2. 12 Figuren in `assets/pieces/<id>/` ablegen (`wK.svg` bis `bP.svg`).
3. Eine eigene Schrift als `.woff2` in `assets/fonts/` legen und oben in der CSS-Datei bei `@font-face` eintragen. Ohne eigene Schrift den Block löschen.
4. Die CSS-Datei in `index.html` eintragen.
5. Den Look in `js/core/look.js` bei `LOOKS` ergänzen.

Für einen dunklen Look die Kennung oben in `css/looks/dunkel.css` bei `:is(…)` eintragen. Für die schwebende Menüleiste unten kommt die Kennung in `css/dock.css`, der Look gibt ihr nur Farben (`--dock…`). Für ein Brett über die ganze Höhe kommt die Kennung in `css/layout-stage.css`, dazu bei `LOOKS` der Eintrag `stage: true`. Dann klappen auf den Übersichten die Karten erst auf Klick neben der Spalte auf (`js/components/stage.js`). So bleibt jede Seite nur einmal gebaut. Der Look für den ersten Besuch steht in `index.html` im Attribut `data-look`. Wer schon einen gewählt hat, behält ihn.

## Sprachen

Die App gibt es auf Deutsch und Englisch, umschalten kann man unter **Einstellungen → Sprache**. Deutsch ist voreingestellt. Die Wahl merkt sich der Browser, beim Wechsel lädt die Seite neu.

Der deutsche Text steht direkt im Code und ist zugleich der Schlüssel für die Übersetzung:

```js
t("Nächstes Puzzle ▸")   // Eintrag: "Nächstes Puzzle ▸": "Next puzzle ▸"
t`Alle ${anzahl} zeigen`  // Eintrag: "Alle {0} zeigen": "Show all {0}"
t("Fehler##Einzahl")     // gleiches Wort, andere Bedeutung. Was nach ## steht, sieht niemand
```

- **Neuer Text:** in `t(…)` setzen und die Übersetzung in `js/i18n/` eintragen: Oberfläche in `en-interface.js`, Erklärungen in `en-explain.js`, Endspiele in `en-endgames.js`, Eröffnungskurse in `en-courses.js`.
- **Deutschen Text ändern:** den Schlüssel in `js/i18n/` genauso ändern. Fehlt eine Übersetzung, erscheint dort der deutsche Text.
- **Datenbank:** Dort stehen nur deutsche Texte. Übersetzt wird erst beim Anzeigen, sonst bliebe nach dem Umschalten die alte Sprache stehen.
- Wie `t` genau arbeitet, steht in `js/core/i18n.js`.

## Die große Stockfish-Datei

`stockfish-voll.wasm` hat 95 MB und liegt nicht mit im Repo. Beim Öffnen startet die App sofort mit der Lite-Version und lädt die große Datei nebenher. Danach bleibt sie im Browser gespeichert und wird nicht noch einmal geladen. Klappt das Laden nicht, geht es mit Lite weiter.

- **Woher sie kommt:** aus dem npm-Paket [`stockfish`](https://www.npmjs.com/package/stockfish) von [Stockfish.js](https://github.com/nmrugg/stockfish.js), ausgeliefert von [unpkg.com](https://unpkg.com). Die Adresse steht in `js/engine/stockfish-loader.js` bei `FULL_ENGINE_URL`.
- **Auf deinem Rechner:** Liegt die Datei in `engine/`, nimmt die App diese Kopie. Sie steht in `.gitignore` und landet deshalb nicht im Repo.
- **Falls unpkg einmal ausfällt:** Die Datei lässt sich auch selbst anbieten, zum Beispiel in einem eigenen Repo mit GitHub Pages. Dann dessen Adresse eintragen. Ein Link auf ein GitHub-Release oder auf Git LFS funktioniert nicht, weil Browser diese Dateien von einer anderen Seite aus nicht laden dürfen.

**Neue Stockfish-Version einbauen:**

1. Aus dem [Release](https://github.com/nmrugg/stockfish.js/releases) die vier Dateien mit `single` im Namen laden und in `engine/` umbenennen: `…-single` wird `stockfish-voll`, `…-lite-single` wird `stockfish-lite`, jeweils `.js` und `.wasm`.
2. In `js/engine/stockfish-loader.js` die Adresse, `ENGINE_VERSION` und `FULL_ENGINE_BYTES` anpassen. Adresse und `stockfish-voll.js` müssen zur selben Version gehören.

## Lizenzen

Siehe [LIZENZEN.md](LIZENZEN.md).
