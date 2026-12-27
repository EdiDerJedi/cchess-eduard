# Schach-Trainer: gemeinsame Regeln

Mehrere Leute arbeiten hier mit ihrem eigenen Claude, und keiner sieht die Chats der anderen. Diese Datei hält fest, was alle wissen sollten. Sie ist ein Vorschlag: Jeder darf sie per Pull Request ändern.

Lies zuerst die [README](README.md). Dort stehen Start, Ordner, Datenfluss und die Tabelle „Wo ändere ich was?“.

## Die App in Kürze

- Reines JavaScript als ES-Module, dazu HTML und CSS. Kein Framework, kein Build-Schritt, keine npm-Pakete.
- Start mit `node server.mjs` (ab Node.js 18), dann `http://localhost:8123/`. Per Doppelklick starten `start.cmd` (Windows) und `start.command` (Mac).
- Haupttabs: Ich, Partien, Eigene Fehler, Üben, Spielen. Sie stehen in `js/main.js` unter `AREAS`, die Adressen darunter unter `ROUTES`.
- Es gibt keinen eigenen Dienst im Hintergrund. Partien kommen von chess.com und Lichess, Stockfish rechnet im Browser, und alle Daten bleiben in der IndexedDB des Browsers. Läuft die App über `server.mjs`, legt er davon einmal am Tag eine Sicherung im Benutzerordner ab (`backup-files.mjs`).

## Vor jeder Änderung

1. Neuesten Stand holen: `git fetch origin`, dann einen eigenen Branch von `origin/main` anlegen.
2. Letzte Commits und offene Pull Requests ansehen. Arbeitet dort schon jemand an denselben Dateien, darauf aufbauen oder erst absprechen.

## Beim Ändern

- Ein Thema pro Pull Request, und nur Dateien anfassen, die dazu nötig sind. Nicht nebenbei umformatieren oder umbenennen.
- Änderungen anderer nicht überschreiben oder zurücknehmen. Bei einem Konflikt beide Seiten erhalten. Geht das nicht, vorher fragen.
- Nicht direkt auf `main` pushen und dort nie `--force` benutzen.
- Texte im Code, Kommentare und Commits sind auf Deutsch. Am Anfang jeder Datei steht, wofür sie da ist.
- Die App gibt es auch auf Englisch. Jeder sichtbare Text steht in `t(…)` und bekommt im selben Pull Request seine Übersetzung in `js/i18n/`, siehe [Sprachen](README.md#sprachen). In die Datenbank kommen keine übersetzten Texte.
- Farben und Schriften gehören als Variablen in `css/looks/`. Jede sichtbare Änderung muss in allen Looks lesbar sein.
- Ändert sich der Aufbau, README und diese Datei im selben Pull Request anpassen.
- Kommt fremder Code, eine Schrift oder ein Bild dazu, `LIZENZEN.md` ergänzen.

## Gespeicherte Daten müssen lesbar bleiben

Partien, Analysen und Lernstand gibt es nur im Browser der Nutzer. Was hier kaputtgeht, ist ohne Sicherung weg.

- Port 8123, `DB_NAME` und die Tabellen in `js/core/database.js` nicht umbenennen. Eine neue Tabelle braucht eine höhere Versionsnummer bei `indexedDB.open`.
- Neue Felder müssen fehlen dürfen, weil ältere Einträge sie nicht haben. Neue Einstellungen bekommen einen Startwert in `js/store/state.js`.
- Kennungen (`id`) von Kursen, Varianten und Lektionen nicht ändern. Daran hängt der Lernstand.
- Alte Sicherungsdateien müssen sich weiter einlesen lassen.
- `ANALYSIS_VERSION` nur erhöhen, wenn es nötig ist: Danach rechnet die App bei jedem Nutzer alle Partien neu.

## Testen

Automatische Tests gibt es im Repo nicht. Vor jedem Pull Request:

1. Syntax jeder geänderten Datei prüfen: `node --check js/…`
2. Mit leeren Daten starten, ohne die eigenen anzufassen: `PORT=8200 node server.mjs`. In der PowerShell: `$env:PORT=8200; node server.mjs`. Der Browser speichert für jeden Port getrennt, und die automatischen Sicherungen landen in einem eigenen Ordner, hier `Schach-Sicherung-8200`.
3. Im Willkommen „Erst eine Beispielpartie ansehen“ wählen. So geht es ohne chess.com-Namen.
4. Die geänderte Seite und die fünf Haupttabs öffnen und auf Fehler in der Browser-Konsole achten. Ein 404 für `stockfish-voll.wasm` ist normal, wenn die große Datei nicht in `engine/` liegt.
5. Bei sichtbaren Änderungen alle Looks und beide Sprachen ansehen (Einstellungen → Sprache), bei Änderungen am Speicher eine ältere Sicherung einlesen.

Im Pull Request kurz schreiben, was sich ändert und was getestet wurde.

## Das Repo ist öffentlich

Keine chess.com-Namen, E-Mail-Adressen, Sicherungsdateien, Zugangsdaten oder persönlichen Notizen einchecken, auch nicht in Tests und Screenshots. Persönliche Vorgaben für den eigenen Claude gehören in `CLAUDE.local.md`. Git lässt diese Datei aus.
