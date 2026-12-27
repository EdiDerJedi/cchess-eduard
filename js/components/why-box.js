// why-box.js
//
// Zeigt die Erklärung zu einem Fehler an: zuerst das Problem und der bessere Zug, der Rest auf Klick.

import { el, svg } from "../core/dom.js";
import { t } from "../core/i18n.js";
import { lessonById } from "../training/endgame-progress.js";
import { more } from "./more.js";

const SECTION_COLORS = {
  problem: "var(--g-mistake)",
  threat: "var(--bad)",
  chance: "var(--info)",
  better: "var(--good)",
  tip: "var(--g-inaccuracy)",
};

const SECTION_ICONS = {
  problem: ["M12 6.5v7", "M12 17.2v.1"],
  threat: ["M5 19L18 6", "M10 5.5h8.500V14"],
  chance: ["M5 19L18 6", "M10 5.5h8.500V14"],
  better: ["M6 12.600l4.200 4.200L18.500 7.600"],
  tip: [
    "M9 17.500h6",
    "M10 20.500h4",
    "M12 3.500a6 6 0 0 0-3.500 10.900c.5.4.8.9.8 1.500h5.400c0-.6.3-1.100.8-1.500A6 6 0 0 0 12 3.500z",
  ],
};

/** Rundes Symbol vor einem Abschnitt. */
const sectionIcon = (kind) =>
  el(
    "span",
    { class: "why-ico", style: { background: SECTION_COLORS[kind] } },
    svg(
      "svg",
      {
        viewBox: "0 0 24 24",
        width: 15,
        height: 15,
        fill: "none",
        stroke: "#fff",
        "stroke-width": kind === "tip" ? 2 : 3,
        "stroke-linecap": "round",
        "stroke-linejoin": "round",
      },
      SECTION_ICONS[kind].map((item) => svg("path", { d: item })),
    ),
  );

/** play spielt eine Zugfolge auf dem Brett ab. */
export function whyBox(
  explanation,
  { play = null, arrows: showArrows = true, betterLine: showBetterLine = true } = {},
) {
  const lesson = explanation.lessonId && lessonById(explanation.lessonId);
  const me = explanation.me;

  /** Ein Abschnitt mit Überschrift, Text und Zugfolge, oder null, wenn es nichts zu sagen gibt. */
  const section = (kind, title, texts, line, note) => {
    if (!texts.length && !line) {
      return null;
    }
    return el(
      "section",
      { class: "why-sec " + kind },
      sectionIcon(kind),
      el(
        "div",
        null,
        el("h4", null, title, note ? el("small", null, note) : null),
        texts.length ? el("p", null, texts.join(" ")) : null,
        line && line.ucis.length
          ? el(
              "div",
              { class: "why-line" },
              el("span", null, line.text),
              play
                ? el(
                    "button",
                    { class: "link inline", onclick: () => play(line, title, SECTION_COLORS[kind]) },
                    t("Zeigen ▸"),
                  )
                : null,
            )
          : null,
      ),
    );
  };

  const threatKind = me ? "threat" : "chance";
  const [before, after] = explanation.chance.map((item) => Math.round(item));

  const odds = el(
    "div",
    { class: "why-odds" },
    t("Deine Gewinnchance "),
    el("b", null, t`${before} %`),
    " → ",
    el("b", { class: after < before ? "down" : "up" }, t`${after} %`),
  );

  const details = [
    section(
      threatKind,
      explanation.titles.threat,
      explanation.threat,
      explanation.threatLine,
      showArrows && explanation.threatLine ? (me ? t("roter Pfeil") : t("blauer Pfeil")) : null,
    ),
    explanation.tip || lesson
      ? el(
          "section",
          { class: "why-sec tip" },
          sectionIcon("tip"),
          el(
            "div",
            null,
            el("h4", null, t("Merke")),
            explanation.tip ? el("p", null, explanation.tip) : null,
            lesson
              ? el(
                  "a",
                  { class: "link inline", href: "#/training/endspiele/" + lesson.id },
                  t`Passende Lektion: ${lesson.name} ▸`,
                )
              : null,
          ),
        )
      : null,
  ].filter(Boolean);

  return el(
    "div",
    { class: "why" },
    odds,
    section("problem", me ? t("Das Problem") : t("Der Fehler"), explanation.problem),
    section(
      "better",
      t("Besser war"),
      explanation.better,
      showBetterLine ? explanation.betterLine : null,
      showArrows && explanation.betterLine ? t("grüner Pfeil") : null,
    ),
    details.length ? more("warum", t("Genauer erklären"), details) : null,
  );
}
