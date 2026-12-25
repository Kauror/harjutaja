// Chooses which /_next/static files the service worker precaches. Pure
// functions over the build manifests, so the selection is unit-testable
// (src/lib/offline/precacheSelection.test.ts); build-sw.mjs does the file I/O.
//
// The precache is all-or-nothing (docs/rtm-offline-gate.md), so every file in
// it is a file every phone must download before it is offline-ready. It holds
// exactly what the App Router shell can load, as Turbopack builds it:
//   - the start-up chunks of every shell route and of Next's not-found page
//     (rootMainFiles in the route's own build-manifest.json);
//   - the chunks and CSS of the route, its layouts and error pages, listed in
//     its page_client-reference-manifest.js;
//   - the chunks those load later, through next/dynamic or a plain import().
//     Turbopack writes the plain ones into no manifest, only into the chunk
//     that loads them ("static/chunks/….js" as a string), so the references
//     are followed from chunk to chunk;
//   - the font files whose unicode-range covers the app's own text.
// polyfillFiles stay out: they are a <script noModule> that module-capable
// browsers (every supported iPhone) skip.

import vm from 'node:vm';

const CHUNK_REFERENCE = /static\/chunks\/[\w.~()[\]/-]+?\.(?:js|css)(?=["'`\\?])/g;
const NOT_FOUND_ENTRY = '/_not-found/page';

export function appPageKey(route) {
  return route === '/' ? '/page' : `${route}/page`;
}

/**
 * Files one page_client-reference-manifest.js names for its page. The file is
 * a script that assigns to globalThis.__RSC_MANIFEST, so it is run, not parsed.
 * @param {string} source
 * @returns {string[]} build-relative files ("static/chunks/…"), sorted.
 */
export function clientReferenceFiles(source) {
  const sandbox = {};
  vm.runInNewContext('globalThis.self = globalThis;' + source, sandbox);
  const files = new Set();
  const add = (file) => files.add(decodeURI(file).replace(/^\/_next\//, '').replace(/\?.*$/, ''));
  for (const manifest of Object.values(sandbox.__RSC_MANIFEST ?? {})) {
    for (const list of Object.values(manifest.entryJSFiles ?? {})) list.forEach(add);
    for (const list of Object.values(manifest.entryCSSFiles ?? {})) list.forEach((entry) => add(entry.path));
    for (const clientModule of Object.values(manifest.clientModules ?? {})) {
      for (const chunk of clientModule.chunks ?? []) if (/\.(?:js|css)$/.test(chunk)) add(chunk);
    }
  }
  return [...files].sort();
}

/** The chunks a chunk can load later: every chunk path it names. */
export function chunkReferences(source) {
  return [...new Set(source.match(CHUNK_REFERENCE) ?? [])];
}

/**
 * @param {{ routeFiles: Record<string, string[]>, referencesOf: (file: string) => string[], shellRoutes: string[] }} input
 *   routeFiles: page key ("/kaspar/page") -> the files the page starts with.
 *   referencesOf: the chunks one chunk can load later.
 * @returns {string[]} build-relative files ("static/chunks/…"), sorted.
 */
export function selectShellFiles({ routeFiles, referencesOf, shellRoutes }) {
  const keys = shellRoutes.map(appPageKey);
  const missing = keys.filter((key) => !routeFiles[key]?.length);
  if (missing.length) throw new Error(`the build lists no files for: ${missing.join(', ')}`);
  if (routeFiles[NOT_FOUND_ENTRY]) keys.push(NOT_FOUND_ENTRY);

  const files = new Set(keys.flatMap((key) => routeFiles[key]));
  // A Set also visits what is added while it is being walked.
  for (const file of files) {
    if (file.endsWith('.js')) for (const next of referencesOf(file)) files.add(next);
  }
  return [...files].sort();
}

function parseUnicodeRange(value) {
  return value.split(',').map((part) => {
    const token = part.trim().toLowerCase().replace(/^u\+/, '');
    if (token.includes('?')) return [parseInt(token.replace(/\?/g, '0'), 16), parseInt(token.replace(/\?/g, 'f'), 16)];
    const [lo, hi = lo] = token.split('-');
    return [parseInt(lo, 16), parseInt(hi, 16)];
  });
}

/** @returns {{ url: string, ranges: [number, number][] | null }[]} one per src url; null ranges = all code points. */
export function parseFontFaces(css) {
  const faces = [];
  for (const [, body] of css.matchAll(/@font-face\s*\{([^}]*)\}/g)) {
    const range = /unicode-range\s*:\s*([^;]+)/i.exec(body);
    const ranges = range ? parseUnicodeRange(range[1]) : null;
    for (const [, url] of body.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)) faces.push({ url, ranges });
  }
  return faces;
}

// The letters the app's text is written in: English and Estonian. Google's
// latin and latin-ext subsets cover these; cyrillic and vietnamese do not.
export const APP_TEXT_CODE_POINTS = [
  ...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789',
  ...'ÕÄÖÜõäöüŠšŽž'
].map((ch) => ch.codePointAt(0));

/**
 * Font files a page can actually request: a browser downloads a face only when
 * the text uses a code point in its unicode-range.
 * @param {string[]} cssTexts
 * @returns {string[]} URLs as written in the CSS, sorted, unique.
 */
export function selectFontFiles(cssTexts, codePoints = APP_TEXT_CODE_POINTS) {
  const urls = new Set();
  for (const css of cssTexts) {
    for (const face of parseFontFaces(css)) {
      if (!/\.(?:woff2?|ttf|otf)$/.test(face.url)) continue;
      if (!face.ranges || codePoints.some((cp) => face.ranges.some(([lo, hi]) => cp >= lo && cp <= hi))) urls.add(face.url);
    }
  }
  return [...urls].sort();
}
