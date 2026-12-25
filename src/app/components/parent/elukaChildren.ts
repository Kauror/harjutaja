// The two children in the Eluka demo, and how their pet page is titled.
export type ElukaChild = { id: 'kaspar' | 'janne'; name: string; title: string };

export const ELUKA_CHILDREN: ElukaChild[] = [
  { id: 'kaspar', name: 'Kaspar', title: 'Kaspari muna' },
  { id: 'janne', name: 'Janne', title: 'Janne muna' }
];

export function elukaChild(id: string): ElukaChild | null {
  return ELUKA_CHILDREN.find((child) => child.id === id) ?? null;
}
