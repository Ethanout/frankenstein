import { CommandReader, SyntaxFailure } from './reader.js';
import { readNbtPath } from './structures.js';
import { nbtTypeNames } from '../model/values.js';
import type { ValueIssue } from '../model/backend.js';
import { macroName } from './lexical.js';
import { msg } from '../model/messages.js';
import { messageFields } from '../model/text.js';

export function macroParameters(text: string): { names: string[]; issues: ValueIssue[] } {
  const result = { names: [] as string[], issues: [] as ValueIssue[] };
  const prefix = text.length - text.trimStart().length;
  if (text[prefix] !== '$') { return result; }
  for (let cursor = prefix + 1; cursor < text.length; cursor++) {
    if (text.slice(cursor, cursor + 2) !== '$(') { continue; }
    const end = text.indexOf(')', cursor + 2);
    if (end < 0) { result.issues.push({ start: cursor, end: text.length, ...messageFields(msg('parser.macroClose')) }); break; }
    const name = text.slice(cursor + 2, end);
    if (!macroName.test(name)) { result.issues.push({ start: cursor, end: end + 1, ...messageFields(msg('parser.macroName')) }); }
    else if (!result.names.includes(name)) { result.names.push(name); }
    cursor = end;
  }
  if (!result.names.length && !result.issues.length) { result.issues.push({ start: prefix, end: text.length, ...messageFields(msg('parser.macroEmpty')) }); }
  return result;
}
function nbtPath(text: string): { keys?: string[]; issues: ValueIssue[] } {
  if (text.includes('$(')) { return { issues: [] }; }
  const reader = new CommandReader(text);
  try {
    const keys = readNbtPath(reader); reader.skipSpace();
    if (!reader.end) { reader.fail(msg('parser.pathTrailing')); }
    return { keys, issues: [] };
  } catch (error) {
    if (!(error instanceof SyntaxFailure)) { throw error; }
    return { issues: [{ start: error.offset, end: Math.max(error.offset, reader.cursor), message: error.message, messageData: error.messageData }] };
  }
}
export const checkNbtPath = (text: string): ValueIssue[] => nbtPath(text).issues;
export const nbtPathKeys = (text: string): string[] | undefined => nbtPath(text).keys;
export function describeNbtType(name: string): string | undefined {
  if (!name.startsWith('minecraft_')) { return undefined; }
  const type = name.slice(10); if (!nbtTypeNames.has(type)) { return undefined; }
  return ({ byte_array: '[B;]', int_array: '[I;]', long_array: '[L;]', list: '[]', compound: '{}' } as Record<string, string>)[type] ?? type;
}
export function fitsNbtInteger(name: string, literal: string): boolean | undefined {
  const width = ({ minecraft_byte: 8n, minecraft_short: 16n, minecraft_int: 32n, minecraft_long: 64n } as Record<string, bigint>)[name];
  if (!width) { return undefined; }
  if (!/^[+-]?\d+$/.test(literal)) { return false; }
  const value = BigInt(literal); const half = 1n << (width - 1n); return value >= -half && value < half;
}
