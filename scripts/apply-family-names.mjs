// The public repository carries stand-in names. The family's real ones live in
// family-names.json beside the checkout on the server (git-ignored), and the
// image build swaps them in before `next build`:
//
//   { "kaspar": "...", "janne": "...", "henrik": "...", "eneli": "..." }
//
// The real names are what the pages, the database rows and the phones already
// use, so addresses, saved progress and unsynced work stay exactly the same.
// Each value is the lower-case id; Kaspar and KASPAR follow from it. Never run
// this in a working copy: it rewrites files in place.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const STAND_INS = ['kaspar', 'janne', 'henrik', 'eneli'];
// The browser tests too: `next build` type-checks them against the source.
const FOLDERS = ['src', 'public', 'scripts', 'e2e', 'e2e-prod', 'e2e-audit'];
const SELF = 'apply-family-names';

const capital = (value) => value[0].toUpperCase() + value.slice(1);

export function parseFamilyNames(text) {
  const names = JSON.parse(text);
  for (const key of STAND_INS) {
    if (typeof names[key] !== 'string' || !/^[a-z]{2,20}$/.test(names[key])) {
      throw new Error(`family-names: "${key}" must be a lower-case name of letters a-z.`);
    }
  }
  if (new Set(STAND_INS.map((key) => names[key])).size !== STAND_INS.length) throw new Error('family-names: the names must differ.');
  return names;
}

export function replacer(names) {
  const map = new Map();
  for (const key of STAND_INS) {
    for (const form of [(v) => v, capital, (v) => v.toUpperCase()]) map.set(form(key), form(names[key]));
  }
  const pattern = new RegExp([...map.keys()].join('|'), 'g');
  return (text) => text.replace(pattern, (match) => map.get(match));
}

export function applyFamilyNames(root, names) {
  const replace = replacer(names);
  let changed = 0;
  const visit = (folder) => {
    for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
      if (entry.name.startsWith(SELF)) continue;
      const before = path.join(folder, entry.name);
      if (entry.isDirectory()) visit(before);
      else if (entry.isFile()) {
        const data = fs.readFileSync(before);
        if (!data.subarray(0, 8000).includes(0)) {
          const text = data.toString('utf8');
          const next = replace(text);
          if (next !== text) {
            fs.writeFileSync(before, next);
            changed += 1;
          }
        }
      }
      const after = path.join(folder, replace(entry.name));
      if (after !== before) {
        if (fs.existsSync(after)) throw new Error(`family-names: ${after} already exists.`);
        // A folder that came from an earlier image layer cannot be renamed
        // during a Docker build (EXDEV), so folders are copied and removed.
        if (entry.isDirectory()) {
          fs.cpSync(before, after, { recursive: true });
          fs.rmSync(before, { recursive: true });
        } else fs.renameSync(before, after);
      }
    }
  };
  for (const folder of FOLDERS) {
    if (fs.existsSync(path.join(root, folder))) visit(path.join(root, folder));
  }
  return changed;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const file = path.resolve('family-names.json');
  if (process.env.ALLOW_STAND_IN_NAMES === '1') {
    console.log('Building with the stand-in names.');
  } else if (!fs.existsSync(file)) {
    console.error('family-names.json is missing: this build would not match the saved data. Set ALLOW_STAND_IN_NAMES=1 only for a test build.');
    process.exit(1);
  } else {
    console.log(`Family names applied in ${applyFamilyNames(process.cwd(), parseFamilyNames(fs.readFileSync(file, 'utf8')))} files.`);
  }
}
