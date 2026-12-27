// en.js
//
// Das englische Wörterbuch: deutscher Text → englischer Text. Wie es benutzt wird, steht in js/core/i18n.js.
// {0}, {1} … sind die eingesetzten Werte. Passt ein fester Satz nicht, darf auch eine Funktion dastehen.

import courses from "./en-courses.js";
import endgames from "./en-endgames.js";
import explain from "./en-explain.js";
import interfaceTexts from "./en-interface.js";

export default { ...interfaceTexts, ...explain, ...endgames, ...courses };
