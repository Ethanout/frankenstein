/** Regex sources shared by the reader and generated TextMate fallback. No filesystem or host state. */
export const lexical = {
  wordCharacter: '[0-9A-Za-z_.+\\-]',
  resourceCharacter: '[a-z0-9_./:\\-]',
  macroName: '[a-zA-Z0-9_]+',
  selector: '@[paresn]\\b',
  punctuation: '[{}\\[\\](),=:]',
  number: '[-+]?(?:0[xX][0-9a-fA-F_]+|0[bB][01_]+|(?:[0-9][0-9_]*(?:\\.[0-9_]*)?|\\.[0-9_]+)(?:[eE][-+]?[0-9_]+)?)[uU]?[bBsSiIlLfFdD]?',
} as const;
export const wordCharacter = new RegExp(lexical.wordCharacter);
export const resourceCharacter = new RegExp(lexical.resourceCharacter);
export const macroName = new RegExp('^' + lexical.macroName + '$');

/** CommandFunction uses Java String.trim(), whose boundary is U+0020, rather than Unicode whitespace. */
export const trimFunctionStart = (text: string): string => text.replace(/^[\u0000-\u0020]+/, '');
export const trimFunctionEnd = (text: string): string => text.replace(/[\u0000-\u0020]+$/, '');

export interface DelimiterFrame { open: string; start: number; segment: number; separator?: number }
/** Recover nesting without interpreting incomplete values; quote and escape handling is shared. */
export function delimiterFrames(text: string): DelimiterFrame[] {
  const stack: DelimiterFrame[] = []; let quote = ''; let escaped = false;
  for (let cursor = 0; cursor < text.length; cursor++) {
    const char = text[cursor]!;
    if (quote) {
      if (escaped) { escaped = false; } else if (char === '\\') { escaped = true; } else if (char === quote) { quote = ''; }
    } else if (char === '"' || char === "'") { quote = char; }
    else if ('[{('.includes(char)) { stack.push({ open: char, start: cursor, segment: cursor + 1 }); }
    else if (']})'.includes(char)) {
      if ('[{('.indexOf(stack.at(-1)?.open ?? '') !== ']})'.indexOf(char)) { return stack; }
      stack.pop();
    } else if (char === ',' || char === '|') { const top = stack.at(-1); if (top) { top.segment = cursor + 1; top.separator = undefined; } }
    else if (char === ':' || char === '=') { const top = stack.at(-1); if (top && top.separator === undefined) { top.separator = cursor; } }
  }
  return stack;
}
