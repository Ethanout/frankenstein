import { msg } from '../model/messages.js';
import { CommandReader, SyntaxFailure } from './reader.js';
import { wordCharacter } from './lexical.js';
import { parserLimits } from './budget.js';
import { modernNumber } from './snbtNumbers.js';

export type NbtShape = 'compound' | 'list' | 'byte_array' | 'int_array' | 'long_array' | 'string' | 'byte' | 'short' | 'int' | 'long' | 'float' | 'double';
const numericTypes: Record<string, NbtShape> = { b: 'byte', s: 'short', l: 'long', f: 'float', d: 'double' };
const bits: Partial<Record<NbtShape, bigint>> = { byte: 8n, short: 16n, int: 32n, long: 64n };
function numericShape(text: string): NbtShape {
  if (/^(true|false)$/i.test(text)) { return 'byte'; }
  const suffix = /^([-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?)([bslfd])$/i.exec(text);
  const type = suffix ? numericTypes[suffix[2]!.toLowerCase()]! : /^[-+]?\d+$/.test(text) ? 'int'
    : /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?$/.test(text) ? 'double' : 'string';
  const width = bits[type];
  if (width) {
    const value = suffix?.[1] ?? text;
    if (!/^[-+]?\d+$/.test(value)) { return 'string'; }
    const number = BigInt(value); const half = 1n << (width - 1n);
    if (number < -half || number >= half) { return 'string'; }
  }
  return type;
}

/** SNBT structure only. Codec fields and game-state constraints are a separate phase. */
export function readSnbt(reader: CommandReader, depth = 0): NbtShape {
  if (depth > parserLimits.nesting) { throw new SyntaxFailure(reader.cursor, msg("parser.nbtNesting"), false, false, true); }
  reader.skipSpace();
  return reader.node(reader.peek() === '{' ? 'compound' : reader.peek() === '[' ? 'list' : 'value', () => {
    const type = snbtValue(reader, depth); reader.nbtType(type); return type;
  });
}
function snbtValue(reader: CommandReader, depth: number): NbtShape {
  reader.skipSpace(); const start = reader.cursor;
  if (reader.end) { reader.fail(msg("parser.nbtValue")); }
  if (reader.peek() === '{') {
    reader.cursor++; reader.skipSpace();
    while (reader.peek() !== '}') {
      const key = reader.cursor;
      reader.node('property', () => reader.quoted(true, reader.syntax.modernSnbt)); reader.token(key, 'property'); reader.skipSpace(); reader.expect(':');
      readSnbt(reader, depth + 1); reader.skipSpace();
      if (reader.peek() !== ',') { break; }
      reader.cursor++; reader.skipSpace();
    }
    reader.expect('}'); return 'compound';
  }
  if (reader.peek() === '[') {
    reader.cursor++; reader.skipSpace();
    const array = /^[BIL];/.exec(reader.text.slice(reader.cursor));
    let element: NbtShape | undefined;
    if (array) { element = ({ B: 'byte', I: 'int', L: 'long' } as const)[array[0][0] as 'B' | 'I' | 'L']; reader.cursor += 2; reader.skipSpace(); }
    while (reader.peek() !== ']') {
      const item = reader.cursor;
      let shape: NbtShape;
      if (array && reader.syntax.modernSnbt) {
        shape = reader.node('value', () => {
          const value = reader.word(wordCharacter);
          const shape = modernNumber(reader, value, item, element as 'byte' | 'int' | 'long'); reader.nbtType(shape); return shape;
        }); reader.token(item, 'number');
      } else { shape = readSnbt(reader, depth + 1); }
      if (array && (reader.syntax.modernSnbt ? !['byte', 'short', 'int', 'long', 'float', 'double'].includes(shape) : shape !== element)) { reader.fail(msg("parser.arrayType"), item); }
      if (!array && !reader.syntax.modernSnbt && element !== undefined && shape !== element) { reader.fail(msg("parser.listType"), item); }
      element ??= shape;
      reader.skipSpace(); if (reader.peek() !== ',') { break; }
      reader.cursor++; reader.skipSpace();
    }
    reader.expect(']');
    return array ? ({ B: 'byte_array', I: 'int_array', L: 'long_array' } as const)[array[0][0] as 'B' | 'I' | 'L'] : 'list';
  }
  if (reader.peek() === '"' || reader.peek() === "'") { reader.quoted(true, reader.syntax.modernSnbt); return 'string'; }
  const value = reader.word(wordCharacter);
  if (reader.syntax.modernSnbt && reader.peek() === '(') {
    if (!['bool', 'uuid'].includes(value)) { const close = reader.text.indexOf(')', reader.cursor); reader.fail(msg("parser.builtin"), close < 0 ? reader.text.length : close + 1); }
    reader.token(start, 'type'); reader.cursor++; reader.skipSpace();
    const argumentStart = reader.cursor;
    const shape = readSnbt(reader, depth + 1); reader.skipSpace(); reader.expect(')');
    if (value === 'bool') {
      if (!['byte', 'short', 'int', 'long', 'float', 'double'].includes(shape)) { reader.fail(msg("parser.boolArgument"), argumentStart); }
      return 'byte';
    }
    if (shape !== 'string') { reader.fail(msg("parser.uuidArgument"), argumentStart); }
    const stringReader = new CommandReader(reader.text.slice(argumentStart, reader.cursor - 1));
    const uuid = stringReader.quoted(true, true);
    if (!/^[\da-fA-F]{8}(?:-[\da-fA-F]{4}){3}-[\da-fA-F]{12}$/.test(uuid)) { reader.fail(msg("parser.uuidString"), argumentStart); }
    return 'int_array';
  }
  const shape = reader.syntax.modernSnbt ? modernNumber(reader, value, start) : numericShape(value);
  reader.token(start, shape === 'string' ? 'string' : 'number'); return shape;
}

export function readJson(reader: CommandReader): unknown {
  const start = reader.cursor;
  const scan = (depth: number): void => {
    if (depth > parserLimits.nesting) { throw new SyntaxFailure(reader.cursor, msg("parser.jsonNesting"), false, false, true); }
    reader.skipSpace();
    reader.node(reader.peek() === '{' ? 'compound' : reader.peek() === '[' ? 'list' : 'value', () => scanValue(depth));
  };
  const scanValue = (depth: number): void => {
    reader.skipSpace();
    if (reader.peek() === '"') {
      const quoteStart = reader.cursor++;
      while (!reader.end) {
        if (reader.peek() === '\\') { reader.cursor += 2; continue; }
        if (reader.peek() === '"') { reader.cursor++; reader.token(quoteStart, 'string'); return; }
        reader.cursor++;
      }
      reader.fail(msg("parser.jsonQuote"));
    }
    if (reader.peek() === '{' || reader.peek() === '[') {
      const end = reader.peek() === '{' ? '}' : ']'; const object = reader.peek() === '{';
      reader.cursor++; reader.skipSpace();
      if (reader.peek() === end) { reader.cursor++; return; }
      while (!reader.end) {
        if (object) { if (reader.peek() !== '"') { reader.fail(msg("parser.jsonKey"), Math.min(reader.text.length, reader.cursor + 1)); }
          const keyStart = reader.cursor; reader.node('property', () => scan(depth + 1)); reader.token(keyStart, 'property'); reader.skipSpace(); reader.expect(':'); }
        scan(depth + 1); reader.skipSpace();
        if (reader.peek() === end) { reader.cursor++; return; }
        reader.expect(','); reader.skipSpace();
      }
      reader.fail(msg('parser.jsonClose', { value: end }));
    }
    const tokenStart = reader.cursor; const value = reader.word(/[^\s,\]}]/);
    reader.token(tokenStart, ['true', 'false', 'null'].includes(value) ? 'keyword' : 'number');
  };
  scan(0);
  let value: unknown;
  try { value = JSON.parse(reader.text.slice(start, reader.cursor)); } catch { reader.fail(msg("parser.jsonValue"), start); }
  return value;
}

export function readNbtPath(reader: CommandReader): string[] | undefined {
  const keys: string[] = []; let exact = true; let needKey = true; let canFilter = true;
  while (!reader.end && !/\s/.test(reader.peek())) {
    if (reader.peek() === '{') {
      if (!canFilter) { reader.fail(msg("parser.pathFilter")); }
      readSnbt(reader); exact = false; needKey = false; canFilter = false;
    }
    else if (reader.peek() === '[') {
      reader.cursor++; exact = false;
      if (reader.peek() === '{') { readSnbt(reader); }
      else if (reader.peek() !== ']') { const start = reader.cursor; const value = reader.word(/[0-9\-]/);
        if (!/^-?\d+$/.test(value) || BigInt(value) < -2147483648n || BigInt(value) > 2147483647n) { reader.fail(msg("parser.pathIndex"), start); } }
      reader.expect(']'); needKey = false; canFilter = false;
    } else if (needKey) {
      const start = reader.cursor;
      const key = reader.peek() === '"' || reader.peek() === "'" ? reader.quoted() : reader.word(/[^\s.\[\]{}"']/);
      if (!key && reader.syntax.modernSnbt) { reader.fail(msg("parser.pathEmpty")); }
      keys.push(key); reader.token(start, 'property'); needKey = false; canFilter = true;
    } else { reader.fail(msg("parser.pathDot")); }
    if (reader.peek() === '.') { reader.cursor++; needKey = true; canFilter = false; }
  }
  if (needKey && !keys.length) { reader.fail(msg("parser.pathKey")); }
  return exact && keys.length ? keys : undefined;
}
