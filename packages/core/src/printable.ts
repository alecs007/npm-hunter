/**
 * Replaces invisible characters. Package code is untrusted, and terminal escape
 * codes in it could otherwise hide or fake output.
 */
export function printable(text: string): string {
  return text.replaceAll('\t', '  ').replace(/[^\P{C}\n]/gu, '\uFFFD');
}
