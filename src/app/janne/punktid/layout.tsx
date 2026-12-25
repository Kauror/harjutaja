import type { Viewport } from 'next';
import type { ReactNode } from 'react';
// The Punktid styles still live with the parent area's (they started there,
// parent-only). The children's Punktid pages load the same sheet; its other
// rules are all scoped to parent-area classes.
import '@/app/vanem/vanem.css';

// Dark to the very top, like the parent area's Punktid (KO 19.12).
export const viewport: Viewport = { themeColor: '#000000', colorScheme: 'dark', viewportFit: 'cover' };

export default function ChildPunktidLayout({ children }: { children: ReactNode }) {
  return children;
}
