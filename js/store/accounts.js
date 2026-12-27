// accounts.js
//
// Prüft vor dem Speichern, ob es die Namen auf chess.com und Lichess gibt. So fällt ein Tippfehler gleich auf
// und löscht keine Partien.

import { t } from "../core/i18n.js";
import { SITES } from "../core/sites.js";
import { loadMonths } from "../chesscom/api.js";
import { loadPlayerName } from "../lichess/api.js";
import { store } from "./state.js";

/**
 * Nimmt { username, lichess } und gibt beide zurück, Lichess in der richtigen Schreibweise. Unveränderte Namen
 * werden nicht noch einmal geprüft. Wirft einen Fehler mit lesbarem Text, field nennt das Feld.
 */
export async function checkAccounts({ username, lichess }) {
  const isNew = (key, name) => name && name.toLowerCase() !== store.settings[key].toLowerCase();

  const check = async (field, name, load) => {
    try {
      return await load(name);
    } catch (error) {
      const site = field === "lichess" ? SITES.lichess : SITES.chesscom;
      throw Object.assign(
        new Error(
          error.notFound
            ? t`„${name}“ gibt es auf ${site} nicht. Stimmt die Schreibweise?`
            : t`${error.message} Versuch es gleich noch einmal.`,
        ),
        { field },
      );
    }
  };

  if (isNew("username", username)) {
    await check("username", username, loadMonths);
  }
  return {
    username,
    lichess: isNew("lichess", lichess) ? await check("lichess", lichess, loadPlayerName) : lichess,
  };
}
