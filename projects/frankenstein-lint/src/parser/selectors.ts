import { msg } from '../model/messages.js';
import { CommandReader } from './reader.js';
import { readSnbt } from './structures.js';
import type { JsonValue } from '../model/commands.js';
import { numeric, resource } from './primitives.js';
import { checkStaticResource } from './registries.js';
import type { ParserCatalogs } from '../model/syntax.js';
import { wordCharacter } from './lexical.js';

const repeatable = new Set(['tag', 'nbt', 'predicate']);
const ranges = new Set(['distance', 'level', 'x_rotation', 'y_rotation']);
const numbers = new Set(['x', 'y', 'z', 'dx', 'dy', 'dz']);
export const selectorOptions = ['x', 'y', 'z', 'distance', 'dx', 'dy', 'dz', 'scores', 'tag', 'team', 'limit', 'sort', 'level', 'gamemode', 'name', 'x_rotation', 'y_rotation', 'type', 'nbt', 'advancements', 'predicate'];
export function readRange(reader: CommandReader, integral = false, nonnegative = false): void {
  const start = reader.cursor;
  const value = reader.word(/[0-9.\-]/);
  const parts = value.split('..');
  if (parts.length > 2 || parts.every(part => !part)) { reader.fail(msg("parser.selectorRange"), start); }
  const pattern = integral ? /^-?\d+$/ : /^-?(?:\d+(?:\.\d*)?|\.\d+)$/;
  if (parts.some(part => part && (!pattern.test(part) || (nonnegative && Number(part) < 0)))) { reader.fail(msg("parser.selectorBounds"), start); }
  if (parts.some(part => part && (!Number.isFinite(Number(part)) || (integral && (BigInt(part) < -2147483648n || BigInt(part) > 2147483647n))))) { reader.fail(msg("parser.selectorBoundLimit"), start); }
  if (parts.length === 2 && parts[0] && parts[1] && Number(parts[0]) > Number(parts[1])) { reader.fail(msg("parser.reversedRange"), start); }
  reader.token(start, 'number');
}
function map(reader: CommandReader, advancement = false, criteria = false): void {
  reader.expect('{'); reader.skipSpace();
  while (reader.peek() !== '}') {
    if (advancement && !criteria) { const start = reader.cursor; resource(reader); reader.reference(start, 'advancement', reader.text.slice(start, reader.cursor)); } else { reader.word(wordCharacter); }
    reader.skipSpace(); reader.expect('='); reader.skipSpace();
    if (advancement && !criteria && reader.peek() === '{') { map(reader, true, true); }
    else if (advancement) { const start = reader.cursor; if (!['true', 'false'].includes(reader.word(/[a-z]/))) { reader.fail(msg("parser.boolean"), start); } }
    else { readRange(reader, true); }
    reader.skipSpace(); if (reader.peek() !== ',') { break; } reader.cursor++; reader.skipSpace();
  }
  reader.expect('}');
}
export function readSelector(reader: CommandReader, properties: Record<string, JsonValue>, score = false, profile = false, catalogs?: ParserCatalogs): void {
  const start = reader.cursor;
  if (reader.peek() !== '@') {
    const name = score || profile ? reader.word() : reader.quoted();
    if (!score && !profile && name.length > 16 && (properties.type === 'players' || !/^[a-fA-F0-9-]{36}$/.test(name))) { reader.fail(msg("parser.player"), start); }
    reader.token(start, 'variable'); return;
  }
  reader.cursor++; const kind = reader.peek();
  if (!['p', 'a', 'r', 's', 'e', ...(reader.syntax.nearestEntity ? ['n'] : [])].includes(kind)) { reader.fail(msg("parser.selector")); }
  reader.cursor++;
  reader.token(start, 'variable');
  let limit = ['p', 'r', 's', 'n'].includes(kind) ? 1 : Infinity;
  let players = ['p', 'a', 'r'].includes(kind);
  const seen = new Map<string, string>();
  if (reader.peek() === '[') {
    reader.cursor++; reader.skipSpace();
    while (reader.peek() !== ']') {
      const optionStart = reader.cursor; const key = reader.word(/[a-z_]/); const optionEnd = reader.cursor; reader.token(optionStart, 'property');
      if (!selectorOptions.includes(key)) { reader.fail(msg("parser.selectorOption"), optionStart); }
      reader.skipSpace(); reader.expect('='); reader.skipSpace();
      const negative = reader.peek() === '!'; if (negative) { reader.cursor++; }
      if (negative && !['name', 'team', 'gamemode', 'type', 'tag', 'nbt', 'predicate'].includes(key)) { reader.fail(msg("parser.selectorNegative"), optionStart); }
      const valueStart = reader.cursor;
      const afterNegative = seen.get(key) === '!' && (negative || (key === 'team' && reader.syntax.mixedTeamConditions));
      if (seen.has(key) && !repeatable.has(key) && !(['name', 'team', 'gamemode', 'type'].includes(key) && afterNegative)) {
        const at = seen.get(key) === '=' ? reader.syntax.mixedTeamConditions ? optionEnd : optionStart : valueStart - Number(negative);
        reader.fail(msg("parser.selectorDuplicate"), at);
      }
      if (numbers.has(key)) { numeric(reader, {}, false); }
      else if (ranges.has(key)) { readRange(reader, key === 'level', ['distance', 'level'].includes(key)); }
      else if (key === 'limit') { numeric(reader, { min: 1 }, true); limit = Number(reader.text.slice(valueStart, reader.cursor)); }
      else if (key === 'nbt') { if (readSnbt(reader) !== 'compound') { reader.fail(msg("parser.selectorNbt"), valueStart); } }
      else if (key === 'scores' || key === 'advancements') { map(reader, key === 'advancements'); if (key === 'advancements') { players = true; } }
      else if (key === 'type' || key === 'predicate') {
        resource(reader, true);
        reader.reference(valueStart, key === 'type' ? 'entity_type' : 'predicate', reader.text.slice(valueStart, reader.cursor));
        if (key === 'type') { checkStaticResource(reader, valueStart, 'minecraft:entity_type', catalogs, valueStart); }
        if (key === 'type' && !negative && ['player', 'minecraft:player'].includes(reader.text.slice(valueStart, reader.cursor))) { players = true; }
      } else {
        const quoted = reader.peek() === '"' || reader.peek() === "'";
        const value = quoted ? reader.quoted() : (reader.peek() === ',' || reader.peek() === ']' ? '' : reader.word(/[^\s,\]]/));
        reader.token(valueStart, key === 'sort' || key === 'gamemode' ? 'keyword' : 'string');
        if (key === 'sort' && !['nearest', 'furthest', 'random', 'arbitrary'].includes(value)) { reader.fail(msg("parser.sort"), valueStart); }
        if (key === 'gamemode') {
          if (!['survival', 'creative', 'adventure', 'spectator'].includes(value)) { reader.fail(msg("parser.gamemode"), valueStart); }
          players = true;
        }
      }
      if (['nbt', 'advancements', 'predicate'].includes(key)) {
        reader.unverified(valueStart, `选择器${key}的字段结构或项目资源尚未由M3服务验证。`);
      }
      seen.set(key, negative ? '!' : '='); reader.skipSpace();
      if (reader.peek() !== ',') { break; } reader.cursor++; reader.skipSpace();
    }
    reader.expect(']');
  }
  if (properties.amount === 'single' && limit > 1) { reader.fail(msg("parser.singleTarget"), score ? reader.cursor : start); }
  if (properties.type === 'players' && !players && (profile || kind !== 's')) { reader.fail(msg("parser.playersOnly"), profile ? reader.cursor : start); }
}
