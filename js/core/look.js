// look.js
//
// Die auswählbaren Looks. Ein Look besteht aus css/looks/<id>.css und den Figuren in assets/pieces/<id>/.
// Aktiv ist der Look, dessen id im Attribut data-look von <html> steht.
// Der Look für den ersten Besuch steht in index.html, die Auswahl zeigt ihn als Erstes.
//
// Neuen Look hinzufügen: CSS-Datei und Figuren anlegen, die CSS-Datei in index.html eintragen, hier ergänzen.

import { t } from "./i18n.js";

const STORAGE_KEY = "schachtrainer-look";

/** colors = Farben für die kleine Vorschau in der Auswahl, stage = großes Brett auf Übersichten (components/stage.js). */
export const LOOKS = [
  {
    id: "glas",
    name: t("Glas und Licht"),
    text: t("Durchscheinende Karten vor einem Nachthimmel."),
    colors: { page: "#0f3a44", ink: "#86f2cf", light: "#a9c7cb", dark: "#32677a" },
  },
  {
    id: "edel",
    name: t("Ruhig und edel"),
    text: t("Fast schwarz, feine Linien und Eisblau."),
    colors: { page: "#070c13", ink: "#6fdcff", light: "#90adc3", dark: "#4b6b85" },
  },
  {
    id: "saal",
    name: t("Turniersaal"),
    text: t("Grüner Filz, Holzrahmen und Papier mit Handschrift."),
    colors: { page: "#17483a", ink: "#dcb76a", light: "#efe5c9", dark: "#2f6a51" },
  },
  {
    id: "brett",
    name: t("Brett im Mittelpunkt"),
    text: t("Riesiges Brett, daneben nur das Wichtigste."),
    colors: { page: "#1b151d", ink: "#ffb592", light: "#f2dccb", dark: "#8b5b79" },
    stage: true,
  },
  {
    id: "holz",
    name: t("Holz"),
    text: t("Dunkle Seite, Holzbrett und klassische Figuren."),
    colors: { page: "#191816", ink: "#81b64c", light: "#e9cfa6", dark: "#8f5f3f" },
  },
  {
    id: "spielzeug",
    name: t("Spielzeug"),
    text: t("Bunte Bauklötze und ein Springer, der mit dir redet."),
    colors: { page: "#ffd23f", ink: "#3d1a4f", light: "#fff3c4", dark: "#ff9f6b" },
  },
  {
    id: "heft",
    name: t("Übungsheft"),
    text: t("Kariertes Papier, blaue Tinte und Korrekturen in Rot."),
    colors: {
      page: "#ffffff",
      ink: "#1e3f9e",
      light: "#ffffff",
      dark: "repeating-linear-gradient(135deg, #fff 0 3px, #a9bee6 3px 4px)",
    },
  },
];

export const currentLook = () => document.documentElement.dataset.look;

/** Wechselt den Look sofort und merkt ihn sich in diesem Browser. */
export function setLook(id) {
  document.documentElement.dataset.look = id;
  try {
    localStorage.setItem(STORAGE_KEY, id);
  } catch {} // Speicher gesperrt: Der Look gilt dann nur bis zum Neuladen
}
