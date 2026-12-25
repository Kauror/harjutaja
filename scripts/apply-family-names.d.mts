export const STAND_INS: string[];
export function parseFamilyNames(text: string): Record<string, string>;
export function replacer(names: Record<string, string>): (text: string) => string;
export function applyFamilyNames(root: string, names: Record<string, string>): number;
