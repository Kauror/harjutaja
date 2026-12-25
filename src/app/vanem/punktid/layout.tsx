import type { Viewport } from 'next';
import type { ReactNode } from 'react';

// Punktid is dark to the very top (KO 19.12: no light strip above the page):
// a black browser/status-bar colour on these routes only, and the page may
// draw under the notch (it pads itself with the safe-area insets).
export const viewport: Viewport = {
  themeColor: '#000000',
  colorScheme: 'dark',
  viewportFit: 'cover'
};

export default function PunktidLayout({ children }: { children: ReactNode }) {
  return children;
}
