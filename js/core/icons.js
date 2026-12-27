// icons.js
//
// Selbst gezeichnete SVG-Symbole: Zugbewertungen (!!, !, ★ …) und Menüsymbole.

import { svg } from "./dom.js";

/** Farbe je Zugbewertung, definiert in css/base.css. */
export const GRADE_COLORS = {
  brilliant: "var(--g-brilliant)",
  great: "var(--g-great)",
  best: "var(--g-best)",
  excellent: "var(--g-excellent)",
  good: "var(--g-good)",
  book: "var(--g-book)",
  inaccuracy: "var(--g-inaccuracy)",
  mistake: "var(--g-mistake)",
  miss: "var(--g-miss)",
  blunder: "var(--g-blunder)",
};

const STROKE = { stroke: "#fff", fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" };

/** Ein Ausrufezeichen an der Stelle x. */
const exclamationMark = (x, width = 2.7) => [
  svg("line", { ...STROKE, x1: x, x2: x, y1: 6.4, y2: 13, "stroke-width": width }),
  svg("circle", { cx: x, cy: 17.4, r: width * 0.6, fill: "#fff" }),
];

/** Ein Fragezeichen an der Stelle x. */
const questionMark = (x, scale = 1, width = 2.5) => [
  svg("path", {
    ...STROKE,
    "stroke-width": width,
    d: `M${x - 2.9 * scale} 8.9C${x - 2.9 * scale} 5.3 ${x + 3 * scale} 5.3 ${x + 3 * scale} 8.8C${x + 3 * scale} 11.2 ${x} 10.9 ${x} 13.6`,
  }),
  svg("circle", { cx: x, cy: 17.5, r: width * 0.62, fill: "#fff" }),
];

/** Zeichnung im Kreis, je Zugbewertung. */
const GRADE_SHAPES = {
  brilliant: () => [...exclamationMark(9.3), ...exclamationMark(14.7)],
  great: () => exclamationMark(12, 3),
  best: () => [
    svg("path", {
      fill: "#fff",
      d: "M12 5.6l1.9 4.1 4.5.5-3.3 3.1.9 4.4-4-2.2-4 2.2.9-4.4-3.3-3.1 4.5-.5z",
      stroke: "#fff",
      "stroke-width": 0.9,
      "stroke-linejoin": "round",
    }),
  ],
  excellent: () => [
    svg("path", {
      fill: "#fff",
      d: "M6.4 11.2h2.3v6.6H6.4zM9.9 17.8v-6.5l2.9-4.6c1 0 1.7.8 1.5 1.8l-.4 2.4h3c.9 0 1.6.8 1.4 1.7l-.9 4.1c-.2.7-.8 1.1-1.5 1.1z",
    }),
  ],
  good: () => [svg("path", { ...STROKE, "stroke-width": 2.7, d: "M7.2 12.6l3.2 3.2 6.4-7.2" })],
  book: () => [
    svg("path", {
      fill: "#fff",
      d: "M11.3 8.3C9.9 7.4 8.1 7.1 6.2 7.3v8.6c1.9-.2 3.7.1 5.1 1zM12.7 8.3c1.4-.9 3.2-1.2 5.1-1v8.6c-1.9-.2-3.7.1-5.1 1z",
    }),
  ],
  inaccuracy: () => [...questionMark(9.2, 0.92, 2.3), ...exclamationMark(16.6, 2.4)],
  mistake: () => questionMark(12, 1.1, 2.9),
  miss: () => [svg("path", { ...STROKE, "stroke-width": 3, d: "M8.2 8.2l7.6 7.6M15.8 8.2l-7.6 7.6" })],
  blunder: () => [...questionMark(8.2, 0.82, 2.2), ...questionMark(15.8, 0.82, 2.2)],
};

/** Rundes Symbol einer Zugbewertung. */
export function gradeIcon(grade, size = 20, title) {
  const gradeColor = GRADE_COLORS[grade] || "var(--muted)";

  const gi = svg(
    "svg",
    { viewBox: "0 0 24 24", width: size, height: size, class: "gi" },
    svg("circle", { cx: 12, cy: 12, r: 11, fill: gradeColor }),
    svg("g", null, ...(GRADE_SHAPES[grade] ? GRADE_SHAPES[grade]() : [])),
  );

  if (title) {
    gi.append(svg("title", null, title));
  }
  return gi;
}

const NAV_PATHS = {
  today: [
    "M12 3v3",
    "M12 18v3",
    "M3 12h3",
    "M18 12h3",
    "M5.600 5.600l2.100 2.100",
    "M16.300 16.300l2.100 2.100",
    "M18.400 5.600l-2.100 2.100",
    "M7.700 16.300l-2.100 2.100",
    "M12 8.500a3.500 3.500 0 1 0 0 7a3.500 3.500 0 0 0 0-7z",
  ],
  me: [
    "M12 4a4 4 0 1 0 0 8a4 4 0 0 0 0-8z",
    "M4.500 20.500c.3-4 3.300-6.500 7.500-6.500s7.200 2.500 7.500 6.500",
  ],
  stats: ["M4 20V11", "M10 20V5", "M16 20v-6", "M22 20H2"],
  games: [
    "M12 3.2a2.8 2.8 0 0 1 1.7 5c1.5 1 2.1 2.4 2.1 3.8h-1.5c.2 2.5 1.2 4 2.5 5.2V20H7.2v-2.8c1.3-1.200 2.3-2.700 2.5-5.200H8.200c0-1.400.6-2.800 2.100-3.800a2.800 2.800 0 0 1 1.700-5z",
  ],
  target: [
    "M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18z",
    "M12 7.500a4.500 4.500 0 1 0 0 9a4.500 4.500 0 0 0 0-9z",
    "M12 11.200a.8.800 0 1 0 0 1.600a.8.800 0 0 0 0-1.600z",
  ],
  versus: [
    "M8 4.500a3 3 0 1 0 0 6a3 3 0 0 0 0-6z",
    "M2.500 19.500c0-3.300 2.300-5.500 5.500-5.500s5.500 2.200 5.500 5.500",
    "M16 5a2.700 2.700 0 1 1 0 5.400",
    "M16.800 14c2.700.3 4.700 2.400 4.700 5.500",
  ],
  puzzle: ["M4 8h4.200a2.300 2.300 0 1 1 4.600 0H17v4.200a2.300 2.300 0 1 1 0 4.600V21H4z"],
  repeat: [
    "M4 11a8 8 0 0 1 13.700-4.700L20 8.500",
    "M20 4v4.500h-4.500",
    "M20 13a8 8 0 0 1-13.700 4.700L4 15.500",
    "M4 20v-4.500h4.500",
  ],
  trophy: [
    "M7 4h10v5a5 5 0 0 1-10 0z",
    "M7 5.500H4c0 3 1.200 4.500 3.300 4.800",
    "M17 5.500h3c0 3-1.200 4.500-3.300 4.800",
    "M12 14v4",
    "M8 20.500h8",
    "M9.500 20.500c0-1.500 1-2.500 2.500-2.500s2.500 1 2.500 2.500",
  ],
  training: ["M4 4h16v16H4z", "M12 4v16", "M4 12h16"],
  book: [
    "M4 5.500A2.500 2.500 0 0 1 6.500 3H20v15H6.500A2.500 2.500 0 0 0 4 20.500z",
    "M4 20.500A2.500 2.500 0 0 0 6.500 23H20",
    "M9 8h7",
  ],
  gem: ["M6.500 4h11L22 9.500 12 21 2 9.500z", "M2 9.500h20", "M9.500 4L12 9.500 14.500 4"],
  settings: [
    "M4 7h9",
    "M19 7h1",
    "M4 17h3",
    "M13 17h7",
    "M16 4.500a2.500 2.500 0 1 0 0 5a2.500 2.500 0 0 0 0-5z",
    "M10 14.500a2.500 2.500 0 1 0 0 5a2.500 2.500 0 0 0 0-5z",
  ],
};

/** Symbol für einen Menüpunkt. */
export function navIcon(name) {
  const navico = svg(
    "svg",
    {
      viewBox: "0 0 24 24",
      width: 20,
      height: 20,
      class: "navico",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": 1.9,
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
    },
    ...(NAV_PATHS[name] || []).map((item) => svg("path", { d: item })),
  );

  if (name === "training") {
    navico.append(
      svg("rect", { x: 4, y: 4, width: 8, height: 8, fill: "currentColor", stroke: "none", opacity: 0.55 }),
      svg("rect", { x: 12, y: 12, width: 8, height: 8, fill: "currentColor", stroke: "none", opacity: 0.55 }),
    );
  }

  return navico;
}
