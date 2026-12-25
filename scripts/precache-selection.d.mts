// Types for the precache selection, so the unit test can import it.
export function appPageKey(route: string): string;
export function clientReferenceFiles(source: string): string[];
export function chunkReferences(source: string): string[];
export function selectShellFiles(input: {
  routeFiles: Record<string, string[]>;
  referencesOf: (file: string) => string[];
  shellRoutes: string[];
}): string[];
export function parseFontFaces(css: string): { url: string; ranges: [number, number][] | null }[];
export const APP_TEXT_CODE_POINTS: number[];
export function selectFontFiles(cssTexts: string[], codePoints?: number[]): string[];
