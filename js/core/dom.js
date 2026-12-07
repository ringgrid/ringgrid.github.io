// Tiny DOM helper. Only touches `document` when called, so it is safe to import in Node.
export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, v);
    }
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return el;
}
export const clear = (el) => { el.replaceChildren(); return el; };
export const $ = (sel, root = document) => root.querySelector(sel);

// Safety net: append/prepend/replaceChildren would print "null"/"undefined"/"false" as text. Skip those values everywhere.
if (typeof Element !== 'undefined' && !Element.prototype.__ringgridSafe) {
  for (const m of ['append', 'prepend', 'replaceChildren']) {
    const orig = Element.prototype[m];
    Element.prototype[m] = function safe(...kids) { return orig.apply(this, kids.flat().filter((k) => k != null && k !== false && k !== true)); };
  }
  Element.prototype.__ringgridSafe = true;
}
