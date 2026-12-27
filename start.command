#!/bin/bash
# Startet den Schach-Trainer auf dem Mac und öffnet ihn im Browser (Gegenstück zu start.cmd).
# Dieses Fenster offen lassen, solange du trainierst.
printf '\033]0;Schach-Trainer\007'
cd "$(dirname "$0")" || exit 1

# Übliche Installationsorte, falls Node.js nicht im Suchpfad steht
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js fehlt. Installiere es von https://nodejs.org und starte dann noch einmal."
  read -r -p "Zum Schließen die Eingabetaste drücken."
  exit 1
fi

if ! node server.mjs --open; then
  read -r -p "Zum Schließen die Eingabetaste drücken."
  exit 1
fi
