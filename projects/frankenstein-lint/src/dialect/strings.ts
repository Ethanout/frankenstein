import type { MappingSegment } from '../model/source.js';
import type { Lexeme } from './lexer.js';
import type { StringValue } from './model.js';

/** Decode literal text only. Escapes and interpolation never authorize a direct source replacement. */
export function stringValue(uri: string, source: string, token: Lexeme): StringValue {
  const result: StringValue = { text: '', segments: [], dynamic: false };
  if (!token.content || token.prefix?.toLowerCase().includes('b')) { return { ...result, dynamic: true }; }
  const raw = token.prefix?.toLowerCase().includes('r'); const formatted = token.prefix?.toLowerCase().includes('f');
  let cursor = token.content.start;
  const append = (text: string, start: number, end: number, precision: MappingSegment['precision']) => {
    const offset = result.text.length; result.text += text;
    result.segments.push({ generated: { start: offset, end: result.text.length }, precision, sources: [{ uri, range: { start, end } }] });
  };
  while (cursor < token.content.end) {
    const start = cursor;
    if (formatted && (source.startsWith('{{', cursor) || source.startsWith('}}', cursor))) { append(source[cursor]!, cursor, cursor + 2, 'approximate'); cursor += 2; continue; }
    if (formatted && source[cursor] === '{') {
      let depth = 1; cursor++;
      while (cursor < token.content.end && depth) { if (source[cursor] === '{') { depth++; } if (source[cursor] === '}') { depth--; } cursor++; }
      append(source.slice(start, cursor), start, cursor, 'hole'); result.dynamic = true; continue;
    }
    if (!raw && source[cursor] === '\\') {
      cursor++; const character = source[cursor++] ?? '';
      const simple: Record<string, string> = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', v: '\v', a: '\x07', '\\': '\\', "'": "'", '"': '"', '\n': '' };
      let value = simple[character];
      const count = character === 'u' ? 4 : character === 'U' ? 8 : character === 'x' ? 2 : 0;
      if (count) {
        const digits = source.slice(cursor, cursor + count);
        if (digits.length === count && /^[\da-f]+$/i.test(digits) && Number.parseInt(digits, 16) <= 0x10ffff) { value = String.fromCodePoint(Number.parseInt(digits, 16)); cursor += count; }
        else { result.dynamic = true; value = '\\' + character; }
      }
      if (value === undefined) { value = '\\' + character; result.dynamic = true; }
      append(value, start, Math.min(cursor, token.content.end), value === '\\' + character && !(character in simple) ? 'hole' : 'approximate'); continue;
    }
    cursor++;
    while (cursor < token.content.end && (raw || source[cursor] !== '\\') && (!formatted || !['{', '}'].includes(source[cursor]!))) { cursor++; }
    append(source.slice(start, cursor), start, cursor, 'exact');
  }
  if (!result.segments.length) { result.segments.push({ generated: { start: 0, end: 0 }, precision: 'exact', sources: [{ uri, range: { start: cursor, end: cursor } }] }); }
  if (!token.closed) { result.dynamic = true; }
  return result;
}

export function concatenateStrings(values: StringValue[]): StringValue {
  let text = ''; const segments: MappingSegment[] = [];
  for (const value of values) { segments.push(...value.segments.map(segment => ({ ...segment, generated: { start: segment.generated.start + text.length, end: segment.generated.end + text.length } }))); text += value.text; }
  return { text, segments, dynamic: values.some(value => value.dynamic) };
}
