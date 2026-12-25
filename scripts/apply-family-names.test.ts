import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { applyFamilyNames, parseFamilyNames, replacer } from './apply-family-names.mjs';

const names = { kaspar: 'aadu', janne: 'beata', henrik: 'ceeda', eneli: 'dora' };
let root = '';
afterEach(() => { if (root) fs.rmSync(root, { recursive: true, force: true }); root = ''; });

describe('apply-family-names', () => {
  it('replaces every spelling, with endings', () => {
    expect(replacer(names)('/kaspar Kaspari KASPAR_TOPICS isJanneMath Jannele')).toBe('/aadu Aadui AADU_TOPICS isBeataMath Beatale');
  });

  it('renames files and folders and leaves binary files alone', () => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'family-names-'));
    fs.mkdirSync(path.join(root, 'src/app/kaspar/pood'), { recursive: true });
    fs.writeFileSync(path.join(root, 'src/app/kaspar/pood/page.tsx'), "learner='kaspar'");
    const binary = Buffer.from('\0kaspar');
    fs.writeFileSync(path.join(root, 'src/icon.png'), binary);
    expect(applyFamilyNames(root, names)).toBe(1);
    expect(fs.readFileSync(path.join(root, 'src/app/aadu/pood/page.tsx'), 'utf8')).toBe("learner='aadu'");
    expect(fs.readFileSync(path.join(root, 'src/icon.png'))).toEqual(binary);
  });

  it('refuses a missing, odd or repeated name', () => {
    expect(() => parseFamilyNames('{"kaspar":"aadu"}')).toThrow(/janne/);
    expect(() => parseFamilyNames(JSON.stringify({ ...names, eneli: 'Dora' }))).toThrow(/eneli/);
    expect(() => parseFamilyNames(JSON.stringify({ ...names, eneli: 'aadu' }))).toThrow(/differ/);
  });
});
