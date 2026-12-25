// Who is who: the children's and the parents' names, colours and pages, in
// one table (audit 4.12 P3: the same ternaries were in a dozen files).
// Client-safe — no database.

export type ChildId = 'kaspar' | 'janne';
export type ParentId = 'eneli' | 'henrik';

export const CHILD_PROFILES: Readonly<Record<ChildId, {
  name: string;
  // "Kaspari tähti", "Janne tähti": the possessor in the genitive.
  genitive: string;
  // "Kingi Jannele", "Kingitus Jannelt", "Jannel on see olemas".
  allative: string;
  ablative: string;
  adessive: string;
  accent: 'blue' | 'pink';
  home: `/${ChildId}`;
  store: `/${ChildId}/pood`;
  album: `/${ChildId}/album`;
  sibling: ChildId;
}>> = {
  kaspar: { name: 'Kaspar', genitive: 'Kaspari', allative: 'Kasparile', ablative: 'Kasparilt', adessive: 'Kasparil', accent: 'blue', home: '/kaspar', store: '/kaspar/pood', album: '/kaspar/album', sibling: 'janne' },
  janne: { name: 'Janne', genitive: 'Janne', allative: 'Jannele', ablative: 'Jannelt', adessive: 'Jannel', accent: 'pink', home: '/janne', store: '/janne/pood', album: '/janne/album', sibling: 'kaspar' }
};

export const PARENT_PROFILES: Readonly<Record<ParentId, {
  name: string;
  // "Mängi Enelina": as whom a parent plays (essive).
  essive: string;
}>> = {
  eneli: { name: 'Eneli', essive: 'Enelina' },
  henrik: { name: 'Henrik', essive: 'Henrikina' }
};

export const PARENT_IDS = Object.keys(PARENT_PROFILES) as ParentId[];
