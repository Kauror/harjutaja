import { describe, expect, it } from 'vitest';
import { chunkReferences, clientReferenceFiles, parseFontFaces, selectFontFiles, selectShellFiles } from '../../../scripts/precache-selection.mjs';

// Shapes copied from a real Turbopack `next build`, trimmed.
const SHARED = ['static/chunks/turbopack-1.js', 'static/chunks/main~1.js', 'static/chunks/layout.css'];
const routeFiles: Record<string, string[]> = {
  '/_not-found/page': [...SHARED, 'static/chunks/not-found.js'],
  '/page': [...SHARED, 'static/chunks/home.js'],
  '/test/page': [...SHARED, 'static/chunks/test-runner.js'],
  '/vanem/page': [...SHARED, 'static/chunks/parent.js']
};
const chunks: Record<string, string> = {
  // A plain import() (the maths generators), which no manifest lists.
  'static/chunks/test-runner.js': '91,a=>{a.v(b=>Promise.all(["static/chunks/0maths~x.js","static/chunks/lazy.css"].map(b=>a.l(b))).then(()=>b(1)))}',
  // A lazy chunk that loads another one, and one back.
  'static/chunks/0maths~x.js': 'Promise.all(["static/chunks/0words.js","static/chunks/test-runner.js"].map(b=>a.l(b)))',
  'static/chunks/parent.js': 'Promise.all(["static/chunks/parent-panel.js"].map(b=>a.l(b)))'
};
const referencesOf = (file: string) => chunkReferences(chunks[file] ?? '');

describe('precache shell selection (WEB-01)', () => {
  const selected = selectShellFiles({ routeFiles, referencesOf, shellRoutes: ['/', '/test'] });

  it('takes every shell route, the not-found page and everything they load later', () => {
    expect(selected).toEqual([
      ...SHARED,
      'static/chunks/home.js',
      'static/chunks/test-runner.js',
      'static/chunks/not-found.js',
      'static/chunks/0maths~x.js',
      'static/chunks/lazy.css',
      'static/chunks/0words.js'
    ].sort());
  });

  it('leaves out non-shell routes and what only they load', () => {
    expect(selected).not.toContain('static/chunks/parent.js');
    expect(selected).not.toContain('static/chunks/parent-panel.js');
  });

  it('refuses a shell route the build does not have', () => {
    expect(() => selectShellFiles({ routeFiles, referencesOf, shellRoutes: ['/missing'] })).toThrow('/missing/page');
    expect(() => selectShellFiles({ routeFiles: { '/empty/page': [] }, referencesOf, shellRoutes: ['/empty'] })).toThrow('/empty/page');
  });

  it('reads the chunks and styles a client reference manifest names', () => {
    const source = `globalThis.__RSC_MANIFEST = globalThis.__RSC_MANIFEST || {};
globalThis.__RSC_MANIFEST["/kaspar/page"] = ${JSON.stringify({
      clientModules: { '[project]/src/x.tsx': { id: 1, name: '*', chunks: ['/_next/static/chunks/shared.js', '/_next/static/chunks/page.js'], async: false } },
      entryCSSFiles: { '[project]/src/app/layout': [{ path: 'static/chunks/layout.css', inlined: false }] },
      entryJSFiles: { '[project]/src/app/kaspar/page': ['static/chunks/shared.js', 'static/chunks/entry.js'] }
    })};`;
    expect(clientReferenceFiles(source)).toEqual([
      'static/chunks/entry.js',
      'static/chunks/layout.css',
      'static/chunks/page.js',
      'static/chunks/shared.js'
    ]);
  });
});

// The @font-face blocks next/font emits for Nunito (one weight shown).
const NUNITO_CSS = [
  '@font-face{font-family:Nunito;font-weight:600;src:url(/_next/static/media/cyrext.woff2) format("woff2");unicode-range:u+0460-052f,u+1c80-1c8a,u+20b4,u+2de0-2dff,u+a640-a69f,u+fe2e-fe2f}',
  '@font-face{font-family:Nunito;font-weight:600;src:url(/_next/static/media/cyr.woff2) format("woff2");unicode-range:u+0301,u+0400-045f,u+0490-0491,u+04b0-04b1,u+2116}',
  '@font-face{font-family:Nunito;font-weight:600;src:url(/_next/static/media/viet.woff2) format("woff2");unicode-range:u+0102-0103,u+0110-0111,u+0128-0129,u+0168-0169,u+01a0-01a1,u+01af-01b0,u+0300-0301,u+0303-0304,u+0308-0309,u+0323,u+0329,u+1ea0-1ef9,u+20ab}',
  '@font-face{font-family:Nunito;font-weight:600;src:url(/_next/static/media/latinext.p.woff2) format("woff2");unicode-range:u+0100-02ba,u+02bd-02c5,u+02c7-02cc,u+02ce-02d7,u+02dd-02ff,u+0304,u+0308,u+0329,u+1d00-1dbf,u+1e00-1e9f,u+1ef2-1eff,u+2020,u+20a0-20ab,u+20ad-20c4,u+2113,u+2c60-2c7f,u+a720-a7ff}',
  '@font-face{font-family:Nunito;font-weight:600;src:url(/_next/static/media/latin.p.woff2) format("woff2");unicode-range:u+00??,u+0131,u+0152-0153,u+02bb-02bc,u+02c6,u+02da,u+02dc,u+0304,u+0308,u+0329,u+2000-206f,u+20ac,u+2122,u+2191,u+2193,u+2212,u+2215,u+feff,u+fffd}'
].join('');

describe('precache font selection (WEB-10)', () => {
  it('parses unicode-range wildcards and spans', () => {
    const latin = parseFontFaces(NUNITO_CSS).find((face) => face.url.endsWith('latin.p.woff2'));
    expect(latin?.ranges?.[0]).toEqual([0x00, 0xff]);
    expect(latin?.ranges).toContainEqual([0x2000, 0x206f]);
  });

  it('keeps only the latin and latin-ext files the Estonian and English text uses', () => {
    expect(selectFontFiles([NUNITO_CSS, NUNITO_CSS.replace(/600/g, '700')])).toEqual([
      '/_next/static/media/latin.p.woff2',
      '/_next/static/media/latinext.p.woff2'
    ]);
  });

  it('keeps a face without unicode-range, which covers every character', () => {
    expect(selectFontFiles(['@font-face{font-family:X;src:url("/_next/static/media/all.woff2")}'])).toEqual(['/_next/static/media/all.woff2']);
  });
});
