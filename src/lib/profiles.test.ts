import { describe, expect, it } from 'vitest';
import { CHILD_PROFILES, PARENT_IDS, PARENT_PROFILES } from '@/lib/profiles';
import { learnerName } from '@/lib/tasks';
import { learnerAccent, learnerGenitive } from '@/app/components/parent/format';

// The table replaces the per-file ternaries; these are the values they gave.
describe('profiles', () => {
  it('names, colours and pages per child', () => {
    expect(CHILD_PROFILES.kaspar).toEqual({ name: 'Kaspar', genitive: 'Kaspari', allative: 'Kasparile', ablative: 'Kasparilt', adessive: 'Kasparil', accent: 'blue', home: '/kaspar', store: '/kaspar/pood', album: '/kaspar/album', sibling: 'janne' });
    expect(CHILD_PROFILES.janne).toEqual({ name: 'Janne', genitive: 'Janne', allative: 'Jannele', ablative: 'Jannelt', adessive: 'Jannel', accent: 'pink', home: '/janne', store: '/janne/pood', album: '/janne/album', sibling: 'kaspar' });
    expect([learnerName('kaspar'), learnerName('janne'), learnerGenitive('kaspar'), learnerAccent('janne')]).toEqual(['Kaspar', 'Janne', 'Kaspari', 'pink']);
  });

  it('the parents, in the order the play links show them', () => {
    expect(PARENT_IDS).toEqual(['eneli', 'henrik']);
    expect(PARENT_IDS.map((id) => PARENT_PROFILES[id].essive)).toEqual(['Enelina', 'Henrikina']);
  });
});
