import './globals.css';
import './theme-dark.css';
import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import { OfflineProvider } from '@/app/components/offline/OfflineProvider';
import { OfflineStatusBar, UpdateAvailableNotice } from '@/app/components/offline/OfflineStatusBar';
import PeekModeBanner from '@/app/components/PeekModeBanner';
import ClientErrorReporter from '@/app/components/ClientErrorReporter';
import ThemeSync from '@/app/components/ThemeSync';
import { THEME_BAR_COLOURS, THEME_SCRIPT } from '@/lib/theme';

// Nunito, from files in this repository (src/app/fonts, SIL Open Font License).
// next/font/google downloaded them during every build, and the build crashed
// whenever Google answered with a file address without an extension (quality
// check 22.12). The files land under _next/static and therefore in the service
// worker's precache, so headings keep their face offline.
//
// Google's two variable-weight files as they are: the latin one is preloaded;
// the latin-ext one (š, ž) is fetched only when a page shows such a letter, as
// preloading it cost every first visit 36 KB (speed audit 19.12). Cyrillic and
// Vietnamese are left out: no page uses them.
const nunito = localFont({
  src: './fonts/nunito-latin.woff2',
  weight: '600 900',
  variable: '--font-nunito',
  display: 'swap',
  adjustFontFallback: 'Arial',
  declarations: [{ prop: 'unicode-range', value: 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD' }]
});
const nunitoExt = localFont({
  src: './fonts/nunito-latin-ext.woff2',
  weight: '600 900',
  variable: '--font-nunito-ext',
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
  declarations: [{ prop: 'unicode-range', value: 'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C4,U+2113,U+2C60-2C7F,U+A720-A7FF' }]
});

// Caveat, the handwriting of the Punktid game (KO 24.12), where the device has
// no "Bradley Hand" of its own. Never preloaded: only a Punktid board asks for it.
const caveat = localFont({
  src: './fonts/caveat.woff2',
  weight: '400 700',
  variable: '--font-caveat',
  display: 'swap',
  preload: false,
  adjustFontFallback: false
});

export const metadata: Metadata = {
  title: 'harjutaja',
  description: 'Kaspari ja Janne harjutuste äpp',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'harjutaja'
  }
};

export const viewport: Viewport = {
  themeColor: THEME_BAR_COLOURS.light
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="et" className={`${nunito.variable} ${nunitoExt.variable} ${caveat.variable}`} suppressHydrationWarning>
      <head>
        {/* Sets data-theme before the first paint; hence suppressHydrationWarning. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <OfflineProvider>
          <PeekModeBanner />
          <UpdateAvailableNotice />
          {children}
          <OfflineStatusBar />
          <ClientErrorReporter />
          <ThemeSync />
        </OfflineProvider>
      </body>
    </html>
  );
}
