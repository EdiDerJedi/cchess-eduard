// repeat.js
//
// Wiederholung gelöster eigener Fehler: Nach einer Woche kommt jeder noch einmal dran. Klappt es wieder, ist er
// endgültig weg. Gilt für Puzzles, Verpasste Siege und Eröffnungsfehler.
//
// Der Lernstand bekommt dafür das Feld repeatAt (Sekunden seit 1970):
//   fehlt oder null  keine Wiederholung geplant. So bleibt auch weg, was vor dieser Regel gelöst wurde
//   0                Wiederholung nicht geschafft, liegt wieder im Stapel wie ungelöst
//   sonst            ab dann ist die Wiederholung fällig

import { t } from "../core/i18n.js";
import { DAY, fmtDate, nowSeconds } from "../core/util.js";

const REPEAT_AFTER = 7 * DAY;

/** solved = schon selbst gelöst. */
export const isRepeat = (progress, solved) =>
  solved && progress.repeatAt > 0 && progress.repeatAt <= nowSeconds();

/** Gehört die Stellung in den Stapel? */
export const isOpen = (progress, solved) => !solved || progress.repeatAt === 0 || isRepeat(progress, solved);

/** Neuer Wert für repeatAt nach einem Versuch. solved = Stand davor, success = diesmal selbst gelöst. */
export function nextRepeat(progress, solved, success) {
  // Was gerade nicht im Stapel liegt, lässt sich üben, ohne dass sich der Termin ändert
  if (!isOpen(progress, solved)) {
    return progress.repeatAt ?? null;
  }
  if (isRepeat(progress, solved)) {
    return success ? null : 0;
  }
  return success ? nowSeconds() + REPEAT_AFTER : (progress.repeatAt ?? null);
}

/** Satz nach dem Lösen: wann die Stellung noch einmal kommt. */
export const solvedText = ({ repeatAt }) =>
  repeatAt > 0
    ? t`Gelöst und aus deinem Stapel. Am ${fmtDate(repeatAt)} kommt die Stellung noch einmal dran.`
    : t("Sitzt! Die Stellung ist jetzt ganz aus deinem Stapel.");

export const REPEAT_LABEL = t("Wiederholung: Das hast du vor einer Weile schon gelöst. Sitzt es noch?");
