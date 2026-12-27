// mistake-tips.js
//
// Merksätze zu den Fehlerarten.

import { t, translated } from "../core/i18n.js";

export const CATEGORY_TIPS = translated({
  forkMissed:
    "Suche vor jedem Zug nach Schachgeboten und nach Feldern, von denen eine Figur zwei Ziele zugleich trifft.",
  captureMissed:
    "Geh vor jedem Zug alle Schlagzüge durch: Welche gegnerische Figur ist gar nicht oder zu wenig gedeckt?",
  tacticMissed:
    "Prüfe vor jedem Zug erst Schachs, dann Schlagzüge, dann Drohungen, auch wenn sie zuerst seltsam aussehen.",
  mateMissed: "Hat der gegnerische König wenige Felder, dann schau dir zuerst jedes Schachgebot an.",
  hungMoved: "Schau vor dem Ziehen auf das Zielfeld: Wer greift es an, und wer deckt es?",
  threatIgnored: "Frag dich nach jedem Zug des Gegners: Was greift er jetzt an?",
  hungOther: "Bevor du eine Figur bewegst: Was hat sie bisher gedeckt, und welche Linie macht sie auf?",
  forkAllowed:
    "Stehen zwei deiner Figuren ungedeckt oder auf einer Linie, dann prüfe, ob ein Zug des Gegners beide trifft.",
  tacticAllowed: "Spiel in Gedanken deinen Zug und sieh dir dann alle Schachs und Schlagzüge des Gegners an.",
  mateAllowed:
    "Prüfe vor jedem Zug, welche Schachs der Gegner danach hat und ob dein König ein Fluchtfeld behält.",
  stalemate:
    "Stehst du klar auf Gewinn, dann prüfe vor jedem Zug, ob der Gegner danach noch ziehen kann. Ein Schachgebot führt nie zu Patt.",
  opening: "Bring erst Springer und Läufer ins Spiel, rochiere, und greif danach an.",
  endgame: "Im Endspiel zählen vor allem ein aktiver König und Freibauern.",
  positional: "Gibt es keine Taktik, dann verbessere die Figur, die am schlechtesten steht.",
});

export const MOTIF_TIPS = translated({
  pin: "Eine gefesselte Figur deckt nichts mehr. Achte darauf, was hinter deinen Figuren steht.",
  skewer: "Stehen König oder Dame mit einer anderen Figur auf einer Linie, ist ein Spieß möglich.",
  discovered:
    "Achte auf Linien, die durch einen einzigen Zug aufgehen. Dahinter steht oft ein Läufer, ein Turm oder die Dame.",
  trapped: "Zieh eine Figur nur dorthin, wo sie auch wieder wegkommt.",
  undermine: "Frag dich, was die Figur deckt, die gleich geschlagen werden kann.",
  mateThreat: "Prüfe nach jedem Zug des Gegners, ob er mit dem nächsten Zug matt setzen könnte.",
});

export const KNIGHT_TIP = t(
  "Ein Springer trifft von einem Feld aus nur Figuren auf Feldern derselben Farbe. Achte darauf, wenn König, Dame und Türme so stehen.",
);
