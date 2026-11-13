import { msg } from '../model/messages.js';
import type { CommandGrammar, CommandTreeNode, JsonValue } from '../model/commands.js';
import type { ParameterCompletions } from './parameterEdits.js';
import type { ParserCatalogs, TokenKind } from '../model/syntax.js';
import { CommandReader, SyntaxFailure } from './reader.js';
import { checkStaticResource } from './registries.js';
import { resourceCharacter, wordCharacter } from './lexical.js';

export interface ArgumentContext { version: string; catalogs?: ParserCatalogs }
export interface ArgumentSpec {
  properties: readonly string[];
  description: string;
  kind: TokenKind;
  values?: readonly string[];
  suggestions?(properties: Record<string, JsonValue>, context: ArgumentContext): readonly string[];
  complete?(text: string, cursor: number, properties: Record<string, JsonValue>, grammar: CommandGrammar): ParameterCompletions | undefined;
  registry?: string;
  propertyValues?: Record<string, readonly JsonValue[]>;
  parse(reader: CommandReader, properties: Record<string, JsonValue>, context: ArgumentContext): void;
}

const integer = /^-?\d+$/;
const decimal = /^-?(?:\d+(?:\.\d*)?|\.\d+)$/;
export function numeric(reader: CommandReader, properties: Record<string, JsonValue>, integral: boolean, single = false): void {
  const start = reader.cursor;
  const value = reader.word(/[0-9.\-]/);
  if (!(integral ? integer : decimal).test(value)) { reader.fail(integral ? msg("parser.integer") : msg("parser.number"), start); }
  const number = single ? Math.fround(Number(value)) : Number(value);
  const min = typeof properties.min === 'number' ? (single ? Math.fround(properties.min) : properties.min) : integral ? -2147483648 : single ? -Math.fround(3.4028234663852886e38) : -Number.MAX_VALUE;
  const max = typeof properties.max === 'number' ? (single ? Math.fround(properties.max) : properties.max) : integral ? 2147483647 : single ? Math.fround(3.4028234663852886e38) : Number.MAX_VALUE;
  if (!Number.isFinite(number) || number < min || number > max) { reader.fail(msg('parser.range', { min, max }), start); }
  reader.token(start, 'number');
}
export function resource(reader: CommandReader, allowTag = false): void {
  const start = reader.cursor;
  if (allowTag && reader.char === '#') { reader.cursor++; }
  const value = reader.word(resourceCharacter, true);
  if (!/^(?:[a-z0-9_.-]*:)?[a-z0-9_./-]*$/.test(value)) { reader.fail(msg("parser.resource"), start); }
  reader.token(start, 'type');
}
function enumeration(values: readonly string[], description: string): ArgumentSpec {
  return { properties: [], description, values, kind: 'keyword', parse(reader) {
    const start = reader.cursor; const value = reader.word();
    if (!values.includes(value)) { reader.fail(msg('parser.expected', { value: values.join(', ') }), start); }
  } };
}
function plain(description: string): ArgumentSpec {
  return { properties: [], description, kind: 'variable', parse(reader) { reader.word(); } };
}
function coordinate(count: number, block: boolean, local: boolean, description: string): ArgumentSpec {
  return { properties: [], description, kind: 'number', values: [Array(count).fill('~').join(' '), ...(local ? [Array(count).fill('^').join(' ')] : [])], parse(reader) {
    const argumentStart = reader.cursor;
    let localMode: boolean | undefined;
    for (let index = 0; index < count; index++) {
      if (index) { if (reader.char !== ' ') { reader.fail(msg('parser.coordinates', { count }), argumentStart); } reader.cursor++; }
      const prefix = reader.char;
      const relative = prefix === '~'; const isLocal = prefix === '^';
      if (isLocal && !local) { reader.fail(msg("parser.localDisallowed")); }
      if (localMode !== undefined && localMode !== isLocal) { reader.fail(msg("parser.mixedCoordinates")); }
      localMode = isLocal;
      if (relative || isLocal) { reader.cursor++; }
      if (reader.end || /\s/.test(reader.char)) {
        if (!relative && !isLocal && block) { reader.fail(msg("parser.missingCoordinate"), argumentStart); }
      } else { numeric(reader, {}, block && !relative && !isLocal); }
    }
  } };
}

const colors = ['black', 'dark_blue', 'dark_green', 'dark_aqua', 'dark_red', 'dark_purple', 'gold', 'gray', 'dark_gray', 'blue', 'green', 'aqua', 'red', 'light_purple', 'yellow', 'white'];
function numericSuggestions(properties: Record<string, JsonValue>): string[] {
  const minimum = typeof properties.min === 'number' ? properties.min : -Infinity;
  const maximum = typeof properties.max === 'number' ? properties.max : Infinity;
  return [String(Math.min(maximum, Math.max(minimum, 0)))];
}
export const primitiveArguments: Record<string, ArgumentSpec> = {
  'brigadier:bool': enumeration(['true', 'false'], '布尔值'),
  'brigadier:integer': { properties: ['min', 'max'], description: '32位整数', kind: 'number', suggestions: numericSuggestions, parse: (r, p) => numeric(r, p, true) },
  'brigadier:float': { properties: ['min', 'max'], description: '单精度数值', kind: 'number', suggestions: numericSuggestions, parse: (r, p) => numeric(r, p, false, true) },
  'brigadier:double': { properties: ['min', 'max'], description: '双精度数值', kind: 'number', suggestions: numericSuggestions, parse: (r, p) => numeric(r, p, false) },
  'brigadier:string': { properties: ['type'], propertyValues: { type: ['word', 'phrase', 'greedy'] }, description: '字符串', kind: 'string', parse(reader, properties) {
    if (properties.type === 'greedy') { reader.cursor = reader.text.length; }
    else if (properties.type === 'word') { reader.word(wordCharacter, true); }
    else if (properties.type === 'phrase') { reader.quoted(true, false, true); }
    else { throw new SyntaxFailure(reader.cursor, msg("parser.stringType"), false, true); }
  } },
  'minecraft:resource_location': { properties: [], description: '资源位置', kind: 'type', parse: r => resource(r) },
  'minecraft:resource': { properties: ['registry'], description: '注册表资源', kind: 'type', parse(r, p, context) {
    const start = r.cursor; resource(r); checkStaticResource(r, start, String(p.registry), context.catalogs);
  } },
  'minecraft:resource_key': { properties: ['registry'], description: '资源键', kind: 'type', parse: r => resource(r) },
  'minecraft:resource_or_tag': { properties: ['registry'], description: '资源或标签', kind: 'type', parse(r, p, context) {
    const start = r.cursor; resource(r, true); checkStaticResource(r, start, String(p.registry), context.catalogs);
  } },
  'minecraft:resource_or_tag_key': { properties: ['registry'], description: '资源键或标签键', kind: 'type', parse: r => resource(r, true) },
  'minecraft:function': { properties: [], description: '函数或函数标签', kind: 'type', registry: 'minecraft:function', parse: r => resource(r, true) },
  'minecraft:dimension': { properties: [], description: '维度', kind: 'type', parse: r => resource(r) },
  'minecraft:entity_anchor': enumeration(['eyes', 'feet'], '实体锚点'),
  'minecraft:gamemode': enumeration(['survival', 'creative', 'adventure', 'spectator'], '游戏模式'),
  'minecraft:color': enumeration([...colors, 'reset'], '文本颜色'),
  'minecraft:team_color': enumeration([...colors, 'reset'], '队伍颜色'),
  'minecraft:heightmap': enumeration(['world_surface', 'motion_blocking', 'motion_blocking_no_leaves', 'ocean_floor'], '高度图'),
  'minecraft:template_mirror': enumeration(['none', 'front_back', 'left_right'], '结构镜像'),
  'minecraft:template_rotation': enumeration(['none', 'clockwise_90', '180', 'counterclockwise_90'], '结构旋转'),
  'minecraft:operation': enumeration(['=', '+=', '-=', '*=', '/=', '%=', '<', '>', '><'], '记分板运算'),
  'minecraft:objective': { ...plain('记分板名称'), parse(reader) { reader.word(wordCharacter); } },
  'minecraft:team': { ...plain('队伍名称'), parse(reader) { reader.word(wordCharacter); } },
  'minecraft:message': { ...plain('消息'), kind: 'string', parse(reader) { if (reader.end) { reader.fail(msg("parser.message")); } reader.cursor = reader.text.length; } },
  'minecraft:uuid': { ...plain('UUID'), parse(reader) { const start = reader.cursor; const value = reader.word();
    if (value.length > 36 || !/^[\da-fA-F]{1,16}(?:-[\da-fA-F]{1,16}){4}$/.test(value)
      || (!reader.syntax.unsignedUuidGroups && value.split('-').some(part => BigInt('0x' + part) > 0x7fffffffffffffffn))) { reader.fail(msg("parser.uuid"), start); } } },
  'minecraft:vec3': coordinate(3, false, true, '三维坐标'),
  'minecraft:block_pos': coordinate(3, true, true, '方块坐标'),
  'minecraft:vec2': coordinate(2, false, false, '二维坐标'),
  'minecraft:column_pos': coordinate(2, true, false, '区块列坐标'),
  'minecraft:rotation': coordinate(2, false, false, '旋转角度'),
};

export function argumentDescription(node: CommandTreeNode, spec: ArgumentSpec): string {
  const properties = node.properties ?? {};
  return spec.description + (Object.keys(properties).length ? ` · ${JSON.stringify(properties)}` : '');
}
