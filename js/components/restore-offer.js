// restore-offer.js
//
// Kasten im Willkommen: Ist der Browser leer, aber eine automatische Sicherung da, lässt sie sich hier zurückholen.

import { el } from "../core/dom.js";
import { LOCALE, t } from "../core/i18n.js";
import { fmtDate } from "../core/util.js";
import { findBackup, restoreBackup } from "../store/auto-backup.js";

/** „von heute“, „von gestern“ oder „vom 24.12.2026“. day sieht so aus: 2026-12-24. */
export function dayText(day, now = new Date()) {
  const [year, month, date] = day.split("-").map(Number);
  const daysAgo = Math.round(
    (Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - Date.UTC(year, month - 1, date)) / 86400000,
  );
  if (daysAgo === 0 || daysAgo === 1) {
    return daysAgo ? t("von gestern") : t("von heute");
  }
  return `vom ${day.split("-").reverse().join(".")}`;
}

/** Bleibt unsichtbar, bis eine Sicherung gefunden ist. onDone läuft nach dem Wiederherstellen. */
export function restoreOffer(onDone) {
  const box = el("div", { class: "card restore-offer", hidden: true });

  findBackup().then((backup) => {
    if (!backup) {
      return;
    }

    const message = el("p", { class: "msg bad", role: "alert", hidden: true });
    const details = [
      backup.username && t`Konto ${backup.username}`,
      backup.games &&
        `${backup.games.toLocaleString(LOCALE)} ${backup.games === 1 ? t("Partie") : t("Partien##Anzahl")}`,
      t("dein Lernstand"),
    ].filter(Boolean);

    const restoreButton = el(
      "button",
      {
        class: "btn",
        onclick: async () => {
          restoreButton.disabled = skipButton.disabled = true;
          restoreButton.textContent = t("Stelle wieder her …");
          message.hidden = true;
          try {
            await restoreBackup(backup.name);
            onDone();
          } catch (error) {
            message.textContent = error.message || String(error);
            message.hidden = false;
            restoreButton.disabled = skipButton.disabled = false;
            restoreButton.textContent = t("Wiederherstellen");
          }
        },
      },
      t("Wiederherstellen"),
    );
    const skipButton = el("button", { class: "btn ghost", onclick: () => box.remove() }, t("Neu anfangen"));

    box.append(
      el("h3", null, t`Sicherung ${dayText(backup.day)} gefunden, wiederherstellen?`),
      el("p", { class: "muted" }, details.join(", ")),
      el("div", { class: "row" }, restoreButton, skipButton),
      message,
    );
    box.hidden = false;
  });

  return box;
}
