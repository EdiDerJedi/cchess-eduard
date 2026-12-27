// feed-timing.js
//
// Rechnet aus, wann sich eine Abfrage bei chess.com lohnt.
// chess.com liefert Antworten aus einem Zwischenspeicher und erneuert sie nur etwa alle 30 Minuten.
// Deshalb merkt sich die App je Adresse, bis wann nur die alte Kopie käme.

const STORAGE_KEY = "schachtrainer-kopien";
let fallbackCopies = {};

/** Gemerkte Ablaufzeiten. Ohne localStorage gelten sie nur, solange die Seite offen ist. */
const readCopies = () => {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || fallbackCopies;
  } catch {
    return fallbackCopies;
  }
};

/** Bis wann (ms) chess.com unter dieser Adresse nur die alte Kopie liefert. */
export const cachedUntil = (url) => readCopies()[url]?.until || 0;

/** Merkt sich den Stand einer Antwort und gibt zurück, bis zu welchem Zeitpunkt sie vollständig ist. */
export function rememberCopy(url, now, made, lastModified) {
  const copies = readCopies();
  const previous = copies[url];

  // Zeitpunkt der Antwort unbekannt: vorsichtig schätzen
  if (!made) {
    made = Math.max(lastModified, now - 36 * 60000, previous?.lm === lastModified ? previous.made : 0);
  }
  if (made > now - 60000) {
    made = now;
  }

  for (const key in copies) {
    if (copies[key].until < now - 1440 * 60000) {
      delete copies[key];
    }
  }

  copies[url] = { made, lm: lastModified, until: Math.max(made + 1800000 + 3000, now + 2 * 60000) };
  fallbackCopies = copies;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(copies));
  } catch {}

  return made - 10000;
}

/** Wählt die nächste Abfrage: { src } = jetzt abfragen, { at } = erst später, null = nichts zu tun. */
export function nextSource(freeAt, { stand, need, last }, now, earliest = 0) {
  // Die Statistik hat schon eine Partie gemeldet, die noch nicht geladen ist
  const hasNewGame = last > stand;

  if (!hasNewGame && stand + 10000 + 60000 > need) {
    return null;
  }
  const askAt = Math.max(earliest, hasNewGame ? last + 10000 : need + 3000);

  if (now < askAt) {
    return { at: askAt };
  }

  // Zuerst die kleine Statistik fragen, ob es überhaupt etwas Neues gibt
  if (!hasNewGame && now >= freeAt.stats) {
    return { src: "stats" };
  }

  // Danach die Partien selbst, als Liste oder als PGN
  const src = ["list", "pgn"].find((item) => now >= freeAt[item]);

  return src ? { src } : { at: Math.min(freeAt.list, freeAt.pgn, hasNewGame ? 1 / 0 : freeAt.stats) };
}

const losAngelesFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Los_Angeles",
  year: "numeric",
  month: "2-digit",
});

/** Monat als „JJJJ/MM“. chess.com teilt Partien nach der Zeit in Los Angeles ein. */
export function monthOf(ms) {
  const fields = Object.fromEntries(
    losAngelesFormat.formatToParts(ms).map((item) => [item.type, item.value]),
  );
  return `${fields.year}/${fields.month}`;
}

/** Ende dieses Monats in Millisekunden. */
export function monthEnd(month) {
  const [year, monthNumber] = month.split("/").map(Number);
  const ms = Date.UTC(year, monthNumber, 1, 7);
  return monthOf(ms) === month ? ms + 60 * 60000 : ms;
}
