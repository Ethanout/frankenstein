import { msg } from '../model/messages.js';
import { CommandReader } from './reader.js';
import type { NbtShape } from './structures.js';

type IntegerType = 'byte' | 'short' | 'int' | 'long';
const widths: Record<IntegerType, bigint> = { byte: 8n, short: 16n, int: 32n, long: 64n };
const types: Record<string, IntegerType> = { b: 'byte', s: 'short', i: 'int', l: 'long' };
const digits = '[0-9](?:_*[0-9])*';
const decimal = new RegExp('^[+-]?(?:' + digits + '(?:\\.(?:' + digits + ')?)?|\\.' + digits + ')(?:[eE][+-]?' + digits + ')?');
const hexadecimal = /^[+-]?0[xX][a-fA-F0-9](?:_*[a-fA-F0-9])*/;
const binary = /^[+-]?0[bB][01](?:_*[01])*/;

/** Modern SNBT commits to a numeric prefix; it does not reinterpret malformed numbers as strings. */
export function modernNumber(reader: CommandReader, text: string, start: number, expected?: IntegerType): NbtShape {
  if (/^(true|false)$/.test(text) && !expected) { return 'byte'; }
  if (!/^[+-]?(?:[0-9]|\.[0-9])/.test(text)) {
    if (expected) { reader.fail(msg("parser.arrayInteger"), start); }
    return 'string';
  }
  const hex = /^[+-]?0[xX]/.test(text);
  const based = hex ? hexadecimal.exec(text) : binary.exec(text);
  const prefix = based?.[0] ?? (!hex ? decimal.exec(text)?.[0] : undefined);
  if (!prefix) { reader.fail(msg("parser.radix"), reader.cursor); }
  if (!based && /^[+-]?0[0-9_]/.test(prefix)) { reader.fail(msg("parser.leadingZero"), reader.cursor); }
  const floating = !based && /[.eE]/.test(prefix);
  const rest = text.slice(prefix.length);
  const suffix = (floating ? /^[fFdD]/ : /^(?:[uU]?[bBsSiIlL]|[fFdD])/).exec(rest)?.[0] ?? '';
  const consumed = prefix.length + suffix.length;
  if (floating && text[consumed] === '_' && /\.[0-9]+$/.test(prefix)) {
    const end = prefix.indexOf('.') + 1; reader.cursor = start + end;
    return 'double';
  }
  // A separator cannot terminate a numeric token, including before an exponent or type suffix.
  if (text[consumed] === '_' && !floating) { reader.fail(msg("parser.separator"), reader.cursor); }
  reader.cursor = start + consumed;
  const clean = prefix.replace(/_/g, '');
  if (floating || /[fFdD]/.test(suffix)) {
    if (expected) { reader.fail(msg("parser.arrayInteger"), start + (/^[+-]?[0-9_]+/.exec(text)?.[0].length ?? 0)); }
    const type = /f/i.test(suffix) ? 'float' : 'double';
    const value = Number(clean);
    if (!Number.isFinite(type === 'float' ? Math.fround(value) : value)) { reader.fail(msg("parser.floatRange"), start); }
    return type;
  }
  const type = suffix ? types[suffix.at(-1)!.toLowerCase()]! : expected ?? 'int';
  if (expected && widths[type] > widths[expected]) { reader.fail(msg("parser.arrayWidth"), reader.cursor + Number(reader.peek() === ']')); }
  const sign = clean.startsWith('-') ? -1n : 1n;
  const value = BigInt(clean.replace(/^[+-]/, '')) * sign;
  const width = widths[type]; const unsigned = /^[uU]/.test(suffix);
  const lower = unsigned ? 0n : -(1n << (width - 1n));
  const upper = (1n << (unsigned ? width : width - 1n)) - 1n;
  if (value < lower || value > upper) { reader.fail(msg("parser.integerRange"), reader.cursor + Number(!!expected && reader.peek() === ']')); }
  return type;
}
