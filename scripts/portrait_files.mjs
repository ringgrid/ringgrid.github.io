// Finds every portrait file. Folders named portraits, portraits-2, portraits-3 ... sit at the site root (the older layout kept them inside img/, still found).
// Paths are relative to the site root with no "img/" prefix, e.g. "portraits-3/cody-rhodes.png" (spaces written as %20 in the map).
import fs from 'node:fs';
export const BASES = ['']; // photo folders sit at the site root (no img/ folder)
export const isPortraitFolder = (name) => /^portraits/i.test(name);
export const IMG = /\.(png|jpe?g|webp)$/i;
export const encodePath = (folder, file) => `${encodeURIComponent(folder)}/${file}`;
// -> { paths: Set of plain paths ("portraits 2/a.png"), counts: {folder: n}, bySlug: Map slug -> encoded path (root copy wins), folders: [{folder, base}] }
export function scanPortraits(root) {
  const paths = new Set(), counts = {}, bySlug = new Map(), folders = [];
  for (const base of BASES) {
    const dir = new URL(base, root); if (!fs.existsSync(dir)) continue;
    for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!d.isDirectory() || !isPortraitFolder(d.name)) continue;
      const files = fs.readdirSync(new URL(`${base}${d.name}/`, root)).filter((f) => IMG.test(f));
      counts[d.name] = (counts[d.name] || 0) + files.length; folders.push({ folder: d.name, base });
      for (const f of files) { paths.add(`${base}${d.name}/${f}`); const slug = f.replace(IMG, ''); if (!bySlug.has(slug) || (base === '' && bySlug.get(slug).startsWith('img/'))) bySlug.set(slug, base + encodePath(d.name, f)); }
    }
  }
  return { paths, counts, bySlug, folders };
}
