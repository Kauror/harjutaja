import { describe, expect, it } from 'vitest';
import { childSeatOfPath, PUNKTID_API, PUNKTID_PAGES } from '@/lib/punktid/api';

describe('Punktid paths', () => {
  it('knows a child Punktid page by its path', () => {
    expect(childSeatOfPath('/kaspar/punktid')).toBe('kaspar');
    expect(childSeatOfPath('/janne/punktid/pk_1')).toBe('janne');
    expect(childSeatOfPath('/kaspar')).toBeNull();
    expect(childSeatOfPath('/vanem/punktid')).toBeNull();
    expect(childSeatOfPath('/kaspar/punktidx')).toBeNull();
  });

  it('sends a child to their own pages and API, a parent to the parent area', () => {
    expect(PUNKTID_PAGES.dashboard('kaspar', 'child')).toBe('/kaspar/punktid');
    expect(PUNKTID_PAGES.game('pk_1', 'janne', 'child')).toBe('/janne/punktid/pk_1');
    expect(PUNKTID_PAGES.stats('kaspar', 'child')).toBe('/kaspar/punktid/statistika');
    expect(PUNKTID_PAGES.stats('henrik', 'parent')).toBe('/vanem/punktid/statistika?seat=henrik');
    expect(PUNKTID_PAGES.dashboard('henrik', 'parent')).toBe('/vanem/punktid?seat=henrik');
    expect(PUNKTID_PAGES.dashboard('kaspar', 'parent')).toBe('/vanem/punktid?seat=kaspar');
    expect(PUNKTID_API.dashboard('kaspar', 'child')).toBe('/api/punktid?seat=kaspar');
    expect(PUNKTID_API.move('henrik', 'pk_1', 'parent')).toBe('/api/parent/punktid/games/pk_1/moves?seat=henrik');
  });
});
