// charts.js
//
// Diagramme als SVG, ohne Bibliothek.

import { el, svg } from "../core/dom.js";
import { t } from "../core/i18n.js";
import { clamp, fmtDate } from "../core/util.js";

/** Liniendiagramm mit Hinweis beim Darüberfahren. Zeichnet sich neu, wenn sich die Breite ändert. */
export function lineChart(series, options = {}) {
  const chart = el("div", { class: "chart" });

  if (series.flatMap((line) => line.points).length < 2) {
    chart.append(el("div", { class: "empty" }, t("Noch zu wenig Daten für ein Diagramm.")));
    return chart;
  }

  const plot = el("div");
  let drawnWidth = 0;

  // In echter Breite gezeichnet, sonst würde die Schrift in die Breite gezogen
  new ResizeObserver(([entry]) => {
    const width = Math.round(entry.contentRect.width);
    if (width && width !== drawnWidth) {
      drawnWidth = width;
      plot.replaceChildren(...drawLines(series, width, options));
    }
  }).observe(chart);

  chart.append(plot);

  if (series.length > 1) {
    chart.append(
      el(
        "div",
        { class: "legend" },
        series.map((line) =>
          el("span", null, el("span", { class: "dotc", style: { background: line.color } }), line.name),
        ),
      ),
    );
  }

  return chart;
}

/** Zeichnet das Liniendiagramm in der angegebenen Breite. Liefert das SVG und den Hinweis dazu. */
function drawLines(
  series,
  width,
  { height: plotHeight = 220, yLabel = (value) => Math.round(value), tip: formatTip = null },
) {
  const margin = { l: 44, r: 14, t: 12, b: 26 };
  const allPoints = series.flatMap((line) => line.points);

  // Wertebereich, oben und unten mit etwas Luft
  const minTime = Math.min(...allPoints.map((point) => point.t));
  let maxTime = Math.max(...allPoints.map((point) => point.t));
  let minY = Math.min(...allPoints.map((point) => point.y));
  let maxY = Math.max(...allPoints.map((point) => point.y));

  if (maxTime === minTime) {
    maxTime = minTime + 1;
  }
  const padding = Math.max(0.5, maxY * 0.05, (maxY - minY) * 0.1);

  // Keiner der Werte kann unter null liegen
  minY = Math.max(0, minY - padding);
  maxY += padding;
  const scaleX = (time) => margin.l + ((time - minTime) / (maxTime - minTime)) * (width - margin.l - margin.r);
  const scaleY = (value) =>
    margin.t + (1 - (value - minY) / (maxY - minY)) * (plotHeight - margin.t - margin.b);
  const svgElement = svg("svg", { viewBox: `0 0 ${width} ${plotHeight}`, style: `height:${plotHeight}px` });

  // Waagerechte Linien mit Beschriftung
  const step = niceStep((maxY - minY) / 5);

  for (let i = Math.ceil(minY / step) * step; i <= maxY; i += step) {
    svgElement.append(
      svg("line", { x1: margin.l, x2: width - margin.r, y1: scaleY(i), y2: scaleY(i), class: "grid" }),
      svg("text", { x: margin.l - 8, y: scaleY(i) + 4, "text-anchor": "end", class: "tick" }, yLabel(i)),
    );
  }

  // Fünf Datumsangaben am unteren Rand
  for (let i = 0; i <= 4; i++) {
    const seconds = minTime + ((maxTime - minTime) * i) / 4;
    svgElement.append(
      svg(
        "text",
        {
          x: scaleX(seconds),
          y: plotHeight - 6,
          "text-anchor": i === 0 ? "start" : i === 4 ? "end" : "middle",
          class: "tick",
        },
        fmtDate(seconds).slice(0, 6),
      ),
    );
  }

  // Je Reihe eine Fläche und eine Linie, bei wenigen Werten auch Punkte
  for (const line of series) {
    if (!line.points.length) {
      continue;
    }

    const path = line.points
      .map(
        (point, index) => (index ? "L" : "M") + scaleX(point.t).toFixed(1) + " " + scaleY(point.y).toFixed(1),
      )
      .join(" ");

    svgElement.append(
      svg("path", {
        d:
          path +
          ` L${scaleX(line.points.at(-1).t)} ${plotHeight - margin.b} L${scaleX(line.points[0].t)} ${plotHeight - margin.b} Z`,
        class: "chart-fill",
        fill: line.color,
        opacity: series.length === 1 ? 0.16 : 0.07,
      }),
    );

    svgElement.append(
      svg("path", {
        class: "chart-line",
        d: path,
        fill: "none",
        stroke: line.color,
        "stroke-width": 2.2,
        "stroke-linejoin": "round",
      }),
    );

    if (line.points.length < 40) {
      for (const point of line.points) {
        svgElement.append(
          svg("circle", { cx: scaleX(point.t), cy: scaleY(point.y), r: 3, fill: line.color }),
        );
      }
    }
  }

  // Hinweis mit den Werten, die der Maus am nächsten liegen
  const cross = svg("line", {
    y1: margin.t,
    y2: plotHeight - margin.b,
    class: "cross",
    visibility: "hidden",
  });

  svgElement.append(cross);
  const tip = el("div", { class: "tip", style: { display: "none" } });

  svgElement.addEventListener("mousemove", (event) => {
    const rect = svgElement.getBoundingClientRect();

    const hoverTime =
      minTime +
      ((clamp(((event.clientX - rect.left) / rect.width) * width, margin.l, width - margin.r) - margin.l) /
        (width - margin.l - margin.r)) *
        (maxTime - minTime);

    const nearest = [];
    let seconds = null;

    for (const line of series) {
      let nearestPoint = null;

      for (const point of line.points) {
        if (!nearestPoint || Math.abs(point.t - hoverTime) < Math.abs(nearestPoint.t - hoverTime)) {
          nearestPoint = point;
        }
      }

      if (nearestPoint) {
        nearest.push({ sr: line, p: nearestPoint });
        if (seconds == null || Math.abs(nearestPoint.t - hoverTime) < Math.abs(seconds - hoverTime)) {
          seconds = nearestPoint.t;
        }
      }
    }

    if (seconds == null) {
      return;
    }
    cross.setAttribute("x1", scaleX(seconds));
    cross.setAttribute("x2", scaleX(seconds));
    cross.setAttribute("visibility", "visible");
    tip.style.display = "";

    tip.replaceChildren(
      el("div", { class: "muted" }, fmtDate(seconds)),
      ...nearest.map(({ sr, p: puzzle }) =>
        el(
          "div",
          null,
          el("span", { class: "dotc", style: { background: sr.color } }),
          `${sr.name}: `,
          el("b", null, formatTip ? formatTip(puzzle) : yLabel(puzzle.y)),
        ),
      ),
    );

    const tipX = (scaleX(seconds) / width) * rect.width;

    tip.style.left = clamp(tipX + 12, 0, rect.width - 150) + "px";
  });

  svgElement.addEventListener("mouseleave", () => {
    cross.setAttribute("visibility", "hidden");
    tip.style.display = "none";
  });

  return [svgElement, tip];
}

/** Runder Abstand für Achsenbeschriftungen. */
function niceStep(range) {
  const magnitude = Math.pow(10, Math.floor(Math.log10(range || 1)));
  const ratio = range / magnitude;
  return (ratio > 5 ? 10 : ratio > 2 ? 5 : ratio > 1 ? 2 : 1) * magnitude;
}

/** Balken aus Siegen, Remis und Niederlagen. */
export function wdlBar(stats) {
  if (stats.n) {
    return el(
      "div",
      { class: "wdl", title: t`${stats.win} Siege, ${stats.draw} Remis, ${stats.loss} Niederlagen` },
      el("i", { class: "w", style: { width: (100 * stats.win) / stats.n + "%" } }),
      el("i", { class: "d", style: { width: (100 * stats.draw) / stats.n + "%" } }),
      el("i", { class: "l", style: { width: (100 * stats.loss) / stats.n + "%" } }),
    );
  }
  return el("div", { class: "wdl empty-bar" });
}

export const TIME_CLASS_COLORS = {
  rapid: "var(--tc-rapid)",
  blitz: "var(--tc-blitz)",
  bullet: "var(--tc-bullet)",
  daily: "var(--tc-daily)",
};

/** Wertungsverlauf mit einem Punkt pro Tag. */
export function ratingChart(points, color) {
  const chart = el("div", { class: "rchart" });

  // Je Tag zählt nur die letzte Wertung
  const lastPerDay = new Map();

  for (const point of points) {
    const date = new Date(point.t * 1000);
    date.setHours(12, 0, 0, 0);
    lastPerDay.set(date.getTime() / 1000, point.y);
  }

  const daily = [...lastPerDay.entries()]
    .map(([key, value]) => ({ t: key, y: value }))
    .sort((a, b) => a.t - b.t);

  if (daily.length < 2) {
    chart.append(
      el("div", { class: "empty" }, t("In diesem Zeitraum gibt es zu wenig Partien für eine Kurve.")),
    );
    return chart;
  }

  const width = 900;
  const height = 320;
  const margin = { l: 46, r: 56, t: 22, b: 28 };
  const firstTime = daily[0].t;
  const lastTime = daily.at(-1).t;
  let minY = Math.min(...daily.map((item) => item.y));
  let maxY = Math.max(...daily.map((item) => item.y));
  const padding = Math.max(15, (maxY - minY) * 0.15);

  minY -= padding;
  maxY += padding;
  const scaleX = (time) =>
    margin.l + ((time - firstTime) / (lastTime - firstTime)) * (width - margin.l - margin.r);
  const scaleY = (rating) =>
    margin.t + (1 - (rating - minY) / (maxY - minY)) * (height - margin.t - margin.b);
  const coords = daily.map((item) => [scaleX(item.t), scaleY(item.y)]);
  const coordCount = coords.length;

  // Weiche Kurve, die nicht über die echten Werte hinausschwingt (monotone kubische Interpolation)
  const widths = [];
  const slopes = [];
  const tangents = new Array(coordCount);

  for (let i = 0; i < coordCount - 1; i++) {
    widths[i] = coords[i + 1][0] - coords[i][0];
    slopes[i] = (coords[i + 1][1] - coords[i][1]) / widths[i];
  }

  tangents[0] = slopes[0];
  tangents[coordCount - 1] = slopes[coordCount - 2];

  for (let i = 1; i < coordCount - 1; i++) {
    tangents[i] =
      slopes[i - 1] * slopes[i] <= 0
        ? 0
        : (3 * (widths[i - 1] + widths[i])) /
          ((2 * widths[i] + widths[i - 1]) / slopes[i - 1] + (widths[i] + 2 * widths[i - 1]) / slopes[i]);
  }

  let linePath = `M${coords[0][0].toFixed(1)} ${coords[0][1].toFixed(1)}`;

  for (let i = 0; i < coordCount - 1; i++) {
    linePath += ` C${(coords[i][0] + widths[i] / 3).toFixed(1)} ${(coords[i][1] + (tangents[i] * widths[i]) / 3).toFixed(1)} ${(coords[i + 1][0] - widths[i] / 3).toFixed(1)} ${(coords[i + 1][1] - (tangents[i + 1] * widths[i]) / 3).toFixed(1)} ${coords[i + 1][0].toFixed(1)} ${coords[i + 1][1].toFixed(1)}`;
  }
  const id = "rg" + Math.random().toString(36).slice(2, 7);

  const svgElement = svg(
    "svg",
    { viewBox: `0 0 ${width} ${height}` },
    svg(
      "defs",
      null,
      svg(
        "linearGradient",
        { id, x1: 0, y1: 0, x2: 0, y2: 1 },
        svg("stop", { offset: "0%", "stop-color": color, "stop-opacity": 0.38 }),
        svg("stop", { offset: "100%", "stop-color": color, "stop-opacity": 0 }),
      ),
    ),
  );

  // Waagerechte Linien mit Beschriftung
  const step = niceStep((maxY - minY) / 4);

  for (let i = Math.ceil(minY / step) * step; i <= maxY; i += step) {
    svgElement.append(
      svg("line", { x1: margin.l, x2: width - margin.r, y1: scaleY(i), y2: scaleY(i), class: "grid" }),
      svg("text", { x: margin.l - 10, y: scaleY(i) + 4, "text-anchor": "end", class: "tick" }, Math.round(i)),
    );
  }

  for (let i = 0; i <= 4; i++) {
    const seconds = firstTime + ((lastTime - firstTime) * i) / 4;
    svgElement.append(
      svg(
        "text",
        {
          x: scaleX(seconds),
          y: height - 6,
          "text-anchor": i === 0 ? "start" : i === 4 ? "end" : "middle",
          class: "tick",
        },
        fmtDate(seconds).slice(0, 6),
      ),
    );
  }

  svgElement.append(
    svg("path", {
      class: "chart-fill",
      d:
        linePath +
        ` L${coords[coordCount - 1][0]} ${height - margin.b} L${coords[0][0]} ${height - margin.b} Z`,
      fill: `url(#${id})`,
    }),
    svg("path", {
      class: "chart-line",
      d: linePath,
      fill: "none",
      stroke: color,
      "stroke-width": 3,
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
    }),
  );

  // Höchstwert und aktueller Wert als Punkte
  const highest = daily.reduce((sum, item) => (item.y > sum.y ? item : sum));
  const latest = daily.at(-1);

  if (highest !== latest) {
    svgElement.append(
      svg("circle", {
        cx: scaleX(highest.t),
        cy: scaleY(highest.y),
        r: 5,
        fill: "var(--accent)",
        stroke: "var(--ink)",
        "stroke-width": 2,
      }),
      svg(
        "text",
        {
          x: scaleX(highest.t),
          y: scaleY(highest.y) - 11,
          "text-anchor": "middle",
          class: "tick",
          style: "font-weight:700",
        },
        t("Hoch"),
      ),
    );
  }

  svgElement.append(
    svg("circle", {
      cx: scaleX(latest.t),
      cy: scaleY(latest.y),
      r: 6,
      fill: color,
      stroke: "var(--paper)",
      "stroke-width": 2,
    }),
    svg(
      "text",
      {
        x: scaleX(latest.t) + 11,
        y: scaleY(latest.y) + 5,
        class: "tick",
        style: "fill:var(--ink);font-weight:700;font-size:15px",
      },
      latest.y,
    ),
  );

  // Hinweis zum Tag, der der Maus am nächsten liegt
  const cursorLine = svg("line", {
    y1: margin.t,
    y2: height - margin.b,
    stroke: "var(--muted)",
    "stroke-width": 1,
    visibility: "hidden",
  });

  const circle = svg("circle", {
    r: 5,
    fill: "var(--paper)",
    stroke: color,
    "stroke-width": 2,
    visibility: "hidden",
  });

  svgElement.append(cursorLine, circle);
  const tip = el("div", { class: "tip", style: { display: "none" } });

  svgElement.addEventListener("mousemove", (event) => {
    const rect = svgElement.getBoundingClientRect();
    const hoverX = ((event.clientX - rect.left) / rect.width) * width;
    let nearest = daily[0];

    for (const item of daily) {
      if (Math.abs(scaleX(item.t) - hoverX) < Math.abs(scaleX(nearest.t) - hoverX)) {
        nearest = item;
      }
    }

    for (const item of [cursorLine, circle]) {
      item.setAttribute("visibility", "visible");
    }
    cursorLine.setAttribute("x1", scaleX(nearest.t));
    cursorLine.setAttribute("x2", scaleX(nearest.t));
    circle.setAttribute("cx", scaleX(nearest.t));
    circle.setAttribute("cy", scaleY(nearest.y));
    tip.style.display = "";
    tip.replaceChildren(el("span", { class: "muted" }, fmtDate(nearest.t) + ": "), el("b", null, nearest.y));
    tip.style.left = clamp((scaleX(nearest.t) / width) * rect.width + 12, 0, rect.width - 150) + "px";
  });

  svgElement.addEventListener("mouseleave", () => {
    for (const item of [cursorLine, circle]) {
      item.setAttribute("visibility", "hidden");
    }
    tip.style.display = "none";
  });

  chart.append(svgElement, tip);

  return chart;
}
