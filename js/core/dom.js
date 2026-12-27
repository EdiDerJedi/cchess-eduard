// dom.js
//
// Kleine Helfer, um HTML- und SVG-Elemente zu bauen.
// Die ganze Oberfläche entsteht mit el(...), es gibt kein Framework.

/**
 * Erzeugt ein Element. props: "class", "style" (Objekt), "onclick" usw. (Funktion) oder normale Attribute.
 * children: Elemente, Texte oder Listen davon; null und false werden übersprungen.
 */
export function el(tag, props, ...children) {
  const parent =
    tag === "svg" || (props && props.__svg)
      ? document.createElementNS("http://www.w3.org/2000/svg", tag)
      : document.createElement(tag);

  if (props) {
    for (const [key, prop] of Object.entries(props)) {
      if (prop != null && prop !== false && key !== "__svg") {
        if (key.startsWith("on") && typeof prop == "function") {
          parent.addEventListener(key.slice(2), prop);
        } else if (key === "class") {
          parent.setAttribute("class", prop);
        } else if (key === "html") {
          parent.innerHTML = prop;
        } else if (key === "style" && typeof prop == "object") {
          for (const [styleName, styleValue] of Object.entries(prop)) {
            if (styleValue != null) {
              if (styleName.startsWith("--")) {
                parent.style.setProperty(styleName, styleValue);
              } else {
                parent.style[styleName] = styleValue;
              }
            }
          }
        } else {
          parent.setAttribute(key, prop === true ? "" : prop);
        }
      }
    }
  }

  appendChildren(parent, children);
  return parent;
}

/** Hängt Kinder an, auch verschachtelte Listen. */
function appendChildren(parent, children) {
  for (const child of children) {
    if (child != null && child !== false) {
      if (Array.isArray(child)) {
        appendChildren(parent, child);
      } else {
        parent.append(child.nodeType ? child : document.createTextNode(String(child)));
      }
    }
  }
}

/** Wie el(), aber für SVG-Elemente. */
export const svg = (tag, props, ...children) => el(tag, { ...props, __svg: true }, ...children);
