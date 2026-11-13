import type { SourceRange } from '../model/source.js';
import type { SyntaxToken } from '../model/syntax.js';

export interface Lexeme extends SourceRange {
  kind: 'name' | 'number' | 'string' | 'operator' | 'comment' | 'newline';
  text: string;
  prefix?: string;
  closed?: boolean;
  content?: SourceRange;
}
const nameStart = /[\p{ID_Start}_]/u;
const namePart = /[\p{ID_Continue}_]/u;
const operators = ['**=', '//=', '<<=', '>>=', '...', '==', '!=', '<=', '>=', ':=', '->', '**', '//', '<<', '>>', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^='];
export const pythonKeywords = new Set('and as assert async await break class continue def del elif else except False finally for from global if import in is lambda None nonlocal not or pass raise return True try while with yield match case macro'.split(' '));

/** Source offsets stay in UTF-16, including inside incomplete strings. Never evaluates an escape or interpolation as code. */
export function lexDialect(text: string, checkpoint?: () => void): Lexeme[] {
  const result: Lexeme[] = [];
  let position = 0;
  const point = () => String.fromCodePoint(text.codePointAt(position)!);
  while (position < text.length) {
    if ((position & 1023) === 0) { checkpoint?.(); }
    const start = position;
    const character = point();
    if (character === '\r' || character === '\n') {
      position += text.startsWith('\r\n', position) ? 2 : 1;
      result.push({ kind: 'newline', start, end: position, text: text.slice(start, position) }); continue;
    }
    if (/\s/u.test(character)) { position += character.length; continue; }
    if (character === '#') {
      while (position < text.length && !/[\r\n]/.test(text[position]!)) { position++; }
      result.push({ kind: 'comment', start, end: position, text: text.slice(start, position) }); continue;
    }
    const quoted = /^(?:([rRuUbBfF]{1,2}))?(['"])/.exec(text.slice(position, position + 4));
    if (quoted) {
      const prefix = quoted[1] ?? '';
      position += prefix.length;
      const delimiter = text.startsWith(quoted[2]!.repeat(3), position) ? quoted[2]!.repeat(3) : quoted[2]!;
      position += delimiter.length;
      const contentStart = position;
      let closed = false;
      while (position < text.length) {
        if (text.startsWith(delimiter, position)) { closed = true; break; }
        if (text[position] === '\\') { position = Math.min(text.length, position + 2); continue; }
        if (delimiter.length === 1 && /[\r\n]/.test(text[position]!)) { break; }
        position++;
      }
      const contentEnd = position;
      if (closed) { position += delimiter.length; }
      result.push({ kind: 'string', start, end: position, text: text.slice(start, position), prefix, closed, content: { start: contentStart, end: contentEnd } }); continue;
    }
    if (nameStart.test(character)) {
      position += character.length;
      while (position < text.length && namePart.test(point())) { position += point().length; }
      result.push({ kind: 'name', start, end: position, text: text.slice(start, position) }); continue;
    }
    const number = /^(?:0[xX][\da-fA-F_]+|0[bB][01_]+|0[oO][0-7_]+|(?:\d[\d_]*(?:\.[\d_]*)?|\.\d[\d_]*)(?:[eE][+-]?[\d_]+)?[jJ]?)/.exec(text.slice(position));
    if (number) { position += number[0].length; result.push({ kind: 'number', start, end: position, text: number[0] }); continue; }
    const operator = operators.find(value => text.startsWith(value, position)) ?? character;
    position += operator.length;
    result.push({ kind: 'operator', start, end: position, text: operator });
  }
  return result;
}
export function lexicalTokens(tokens: Lexeme[]): SyntaxToken[] {
  return tokens.filter((token): token is Lexeme & { kind: Exclude<Lexeme['kind'], 'newline'> } => token.kind !== 'newline').map(token => ({ range: { start: token.start, end: token.end }, kind: token.kind === 'name'
    ? pythonKeywords.has(token.text) ? 'keyword' : 'variable' : token.kind }));
}
