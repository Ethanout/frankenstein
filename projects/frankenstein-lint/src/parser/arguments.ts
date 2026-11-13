import { msg } from '../model/messages.js';
import type { ArgumentSpec, ArgumentContext } from './primitives.js';
import { primitiveArguments, numeric, resource } from './primitives.js';
import { CommandReader, SyntaxFailure } from './reader.js';
import { readJson, readNbtPath, readSnbt } from './structures.js';
import { readRange, readSelector } from './selectors.js';
import { versionSyntax } from './versionSyntax.js';
import { checkStaticResource, resourceId } from './registries.js';
import { nestedCompletions } from './parameterEdits.js';
import { wordCharacter } from './lexical.js';

const simple = (description: string, parse: ArgumentSpec['parse'], kind: ArgumentSpec['kind'] = 'variable'): ArgumentSpec => ({ properties: [], description, kind, parse });
function enumSpec(values: string[], description: string): ArgumentSpec {
  return { ...simple(description, reader => { if (!values.includes(reader.word(wordCharacter, true))) { reader.fail(msg("parser.invalidValue")); } }, 'keyword'), values };
}
function readBlock(reader: CommandReader, predicate: boolean, context: ArgumentContext): void {
  const start = reader.cursor;
  resource(reader, predicate);
  checkStaticResource(reader, start, 'minecraft:block', context.catalogs, start);
  const id = resourceId(reader.text.slice(start, reader.cursor));
  const states = context.catalogs?.blocks?.[id];
  const seen = new Set<string>();
  if (reader.peek() === '[') {
    reader.cursor++; reader.skipSpace();
    while (reader.peek() !== ']') {
      const keyStart = reader.cursor; const key = reader.quoted(); reader.token(keyStart, 'property');
      reader.skipSpace(); reader.expect('='); reader.skipSpace(); const valueStart = reader.cursor; const value = reader.quoted();
      if (seen.has(key)) { reader.fail(msg("parser.blockDuplicate"), keyStart); } seen.add(key);
      if (states && !states[key]) { reader.fail(msg("parser.blockProperty"), keyStart); }
      if (states?.[key] && !states[key]!.includes(value)) { reader.fail(msg("parser.blockValue"), valueStart); }
      reader.skipSpace(); if (reader.peek() !== ',') { break; } reader.cursor++; reader.skipSpace();
    }
    reader.expect(']');
  }
  if (reader.peek() === '{') { readSnbt(reader); }
}
function readItem(reader: CommandReader, predicate: boolean, context: ArgumentContext): void {
  const itemStart = reader.cursor;
  if (predicate && reader.peek() === '*') { reader.cursor++; } else { resource(reader, predicate); }
  if (reader.text[itemStart] !== '*') { checkStaticResource(reader, itemStart, 'minecraft:item', context.catalogs); }
  if (reader.peek() !== '[') { return; }
  reader.cursor++; reader.skipSpace(); const seen = new Set<string>();
  while (reader.peek() !== ']') {
    const start = reader.cursor; const removed = reader.peek() === '!';
    if (removed) { reader.cursor++; }
    if (removed && !predicate && context.version.startsWith('1.20.')) { reader.fail(msg("parser.componentRemoval"), start); }
    const componentStart = reader.cursor; resource(reader);
    const rawId = reader.text.slice(componentStart, reader.cursor); const id = rawId.includes(':') ? rawId : 'minecraft:' + rawId; reader.token(componentStart, 'property');
    if (!predicate && seen.has(id)) { reader.fail(msg("parser.componentDuplicate"), start); } seen.add(id);
    reader.skipSpace();
    const operator = reader.peek();
    const names = predicate && operator === '~'
      ? context.catalogs?.registries['minecraft:data_component_predicate_type'] ?? context.catalogs?.registries['minecraft:item_sub_predicate_type']
      : context.catalogs?.components;
    if (names && !names.includes(id) && !(predicate && id === 'minecraft:count')) { reader.fail(msg("parser.componentUnknown"), predicate ? reader.cursor : componentStart); }
    if (operator === '=' || (predicate && operator === '~')) {
      if (removed && !predicate) { reader.fail(msg("parser.componentRemovedValue")); }
      reader.cursor++; readSnbt(reader);
    } else if (!removed && !predicate) { reader.fail(msg("parser.componentValue")); }
    reader.skipSpace();
    if (predicate && reader.peek() === '|') { reader.cursor++; reader.skipSpace(); continue; }
    if (reader.peek() !== ',') { break; } reader.cursor++; reader.skipSpace();
  }
  reader.expect(']');
}
function readDataOrResource(reader: CommandReader): void {
  const token = /^[^\s,\]}]+/.exec(reader.text.slice(reader.cursor))?.[0] ?? '';
  if (/^0\d+$/.test(token) && !reader.syntax.inlineLeadingZeroReference) { readSnbt(reader); return; }
  if (/^[a-z0-9_./:\-]+$/.test(token)) { resource(reader); return; }
  if (['{', '[', '"', "'"].includes(reader.peek()) || /^[-+]?\d/.test(reader.text.slice(reader.cursor))) { readSnbt(reader); }
  else { resource(reader); }
}
export const argumentsById: Record<string, ArgumentSpec> = {
  ...primitiveArguments,
  'minecraft:entity': { ...simple('实体选择器、玩家名或UUID', (reader, properties, context) => readSelector(reader, properties, false, false, context.catalogs)), properties: ['amount', 'type'], propertyValues: { type: ['entities', 'players'], amount: ['single', 'multiple'] }, values: ['@s', '@p', '@a', '@e', '@r'] },
  'minecraft:game_profile': { ...simple('玩家档案', (reader, _p, context) => readSelector(reader, { type: 'players' }, false, true, context.catalogs)), values: ['@p', '@a'] },
  'minecraft:score_holder': { ...simple('记分项或实体选择器', (reader, properties, context) => readSelector(reader, properties, true, false, context.catalogs)), properties: ['amount'], values: ['@s', '*'] },
  'minecraft:int_range': simple('整数范围', reader => readRange(reader, true), 'number'),
  'minecraft:float_range': simple('数值范围', reader => readRange(reader), 'number'),
  'minecraft:nbt_tag': simple('SNBT值；字段约束需结构服务验证', reader => { readSnbt(reader); }),
  'minecraft:nbt_compound_tag': simple('SNBT compound；字段约束需结构服务验证', reader => {
    const start = reader.cursor; if (readSnbt(reader) !== 'compound') { reader.fail(msg("parser.compound"), reader.syntax.modernSnbt ? reader.cursor : start); }
  }),
  'minecraft:nbt_path': simple('NBT路径', reader => { readNbtPath(reader); }, 'property'),
  'minecraft:component': simple('文本组件；字段约束需结构服务验证', (reader, _properties, context) => {
    const start = reader.cursor;
    if (!versionSyntax(context.version).modernSnbt) {
      const value = readJson(reader);
      if (value === null || !['string', 'object'].includes(typeof value)) { reader.fail(msg("parser.textJson")); }
    } else if (!['string', 'compound', 'list'].includes(readSnbt(reader))) { reader.fail(msg("parser.textNbt"), start); }
  }, 'string'),
  'minecraft:style': simple('文本样式；字段约束需结构服务验证', (reader, _properties, context) => {
    const start = reader.cursor;
    if (!versionSyntax(context.version).modernSnbt) {
      const value = readJson(reader);
      if (!value || typeof value !== 'object' || Array.isArray(value)) { reader.fail(msg("parser.styleJson")); }
    } else if (readSnbt(reader) !== 'compound') { reader.fail(msg("parser.styleNbt"), start); }
  }),
  'minecraft:block_state': { ...simple('方块状态', (reader, _p, context) => readBlock(reader, false, context), 'type'), registry: 'minecraft:block' },
  'minecraft:block_predicate': { ...simple('方块谓词', (reader, _p, context) => readBlock(reader, true, context), 'type'), registry: 'minecraft:block' },
  'minecraft:item_stack': { ...simple('物品及组件', (reader, _p, context) => readItem(reader, false, context), 'type'), registry: 'minecraft:item' },
  'minecraft:item_predicate': { ...simple('物品谓词', (reader, _p, context) => readItem(reader, true, context), 'type'), registry: 'minecraft:item' },
  'minecraft:loot_table': { ...simple('战利品表或内联值', readDataOrResource, 'type'), registry: 'minecraft:loot_table' },
  'minecraft:loot_predicate': simple('谓词资源或内联值', readDataOrResource, 'type'),
  'minecraft:loot_modifier': simple('物品修饰器资源或内联值', readDataOrResource, 'type'),
  'minecraft:dialog': simple('对话资源或内联值', readDataOrResource, 'type'),
  'minecraft:angle': simple('角度，可使用相对值', reader => { if (reader.peek() === '~') { reader.cursor++; if (reader.end || /\s/.test(reader.peek())) { return; } } numeric(reader, {}, false); }, 'number'),
  'minecraft:time': { ...simple('时间，单位为d、s或t', (reader, properties) => {
    const start = reader.cursor; numeric(reader, {}, false); const value = Number(reader.text.slice(start, reader.cursor));
    const unit = reader.word(/[a-z]/, true); const scale = unit === 'd' ? 24000 : unit === 's' ? 20 : 1;
    if (!['', 'd', 's', 't'].includes(unit)) { reader.fail(msg("parser.timeUnit")); }
    if (Math.round(value * scale) < (typeof properties.min === 'number' ? properties.min : 0)) { reader.fail(msg("parser.timeMin")); }
  }, 'number'), properties: ['min'] },
  'minecraft:hex_color': simple('RGB十六进制颜色', reader => { const start = reader.cursor; if (!/^[a-fA-F0-9]{1,6}$/.test(reader.word())) { reader.fail(msg("parser.rgb"), /[a-fA-F0-9+\-]/.test(reader.text[start] ?? '') ? reader.cursor : start); } }, 'number'),
  'minecraft:swizzle': simple('不同的坐标轴组合', reader => {
    const seen = new Set<string>();
    while (!reader.end && reader.peek() !== ' ') { const axis = reader.peek(); reader.cursor++; if (!'xyz'.includes(axis) || seen.has(axis)) { reader.fail(msg("parser.axes")); } seen.add(axis); }
  }),
  'minecraft:scoreboard_slot': enumSpec(['list', 'sidebar', 'belowName', ...['black', 'dark_blue', 'dark_green', 'dark_aqua', 'dark_red', 'dark_purple', 'gold', 'gray', 'dark_gray', 'blue', 'green', 'aqua', 'red', 'light_purple', 'yellow', 'white'].map(color => 'sidebar.team.' + color)], '记分板显示位置'),
  'minecraft:template_rotation': enumSpec(['none', 'clockwise_90', '180', 'counterclockwise_90'], '结构旋转'),
  'minecraft:swing_animation': enumSpec(['whack', 'stab'], '挥动动画'),
  'minecraft:context_int_provider': simple('整数数值提供器资源或内联值', readDataOrResource, 'type'),
  'minecraft:context_float_provider': simple('浮点数值提供器资源或内联值', readDataOrResource, 'type'),
  'minecraft:feature': { ...simple('地物资源或内联配置', readDataOrResource, 'type'), registry: 'minecraft:worldgen/feature' },
  'minecraft:slot_source': simple('物品槽来源或内联值', reader => {
    if (/^[a-z_]+\.\*/.test(reader.text.slice(reader.cursor))) { readSlot(reader, true); } else { readDataOrResource(reader); }
  }, 'type'),
  'minecraft:particle': { ...simple('粒子及可选SNBT配置', (reader, _p, context) => { const start = reader.cursor; resource(reader);
    checkStaticResource(reader, start, 'minecraft:particle_type', context.catalogs); if (reader.peek() === '{') { readSnbt(reader); } }, 'type'), registry: 'minecraft:particle_type' },
  'minecraft:resource_selector': { ...simple('注册表资源通配选择', reader => {
    const start = reader.cursor; const value = reader.word(/[a-z0-9_.*:/\-]/);
    if (!/^(?:[a-z0-9_.*-]+:)?[a-z0-9_.*\/-]+$/.test(value)) { reader.fail(msg("parser.resourcePattern"), Math.max(start, reader.cursor)); }
  }, 'type'), properties: ['registry'] },
  'minecraft:item_slot': simple('物品槽', reader => readSlot(reader, false)),
  'minecraft:item_slots': simple('物品槽集合', reader => readSlot(reader, true)),
  'minecraft:objective_criteria': simple('记分板判据', reader => {
    const start = reader.cursor; const value = reader.word();
    if (!['dummy', 'trigger', 'deathCount', 'playerKillCount', 'totalKillCount', 'health', 'food', 'air', 'armor', 'xp', 'level'].includes(value)
      && !/^(?:teamkill|killedByTeam)\.(?:black|dark_blue|dark_green|dark_aqua|dark_red|dark_purple|gold|gray|dark_gray|blue|green|aqua|red|light_purple|yellow|white)$/.test(value)
      && !/^minecraft\.(?:mined|crafted|used|broken|picked_up|dropped|killed|killed_by|custom):(?:[a-z0-9_.-]+\.)?[a-z0-9_./-]+$/.test(value)) { reader.fail(msg("parser.criterion"), start); }
  }),
};

function readSlot(reader: CommandReader, multiple: boolean): void {
  const value = reader.word();
  const named = ['weapon', 'weapon.mainhand', 'weapon.offhand', 'armor.head', 'armor.chest', 'armor.legs', 'armor.feet', 'armor.body', ...(!reader.syntax.modernSlots ? ['horse.saddle'] : []), 'horse.chest'];
  const match = /^(container|hotbar|inventory|enderchest|villager|horse)\.(\d+|\*)$/.exec(value);
  const max = match ? ({ container: 54, hotbar: 9, inventory: 27, enderchest: 27, villager: 8, horse: 15 } as Record<string, number>)[match[1]!]! : 0;
  if (named.includes(value) || (multiple && ['weapon.*', 'armor.*', ...(reader.syntax.universalSlotWildcard ? ['*'] : [])].includes(value))) { return; }
  if (!match || (match[2] === '*' ? !multiple : Number(match[2]) >= max)) { reader.fail(msg("parser.slot")); }
}

for (const [id, spec] of Object.entries(argumentsById)) {
  spec.complete = (text, cursor, properties, grammar) => nestedCompletions(id, properties, text, cursor, grammar);
}
export function parameterSpec(id: string | undefined): ArgumentSpec | undefined { return id ? argumentsById[id] : undefined; }
export function validateProperties(spec: ArgumentSpec, properties: Record<string, unknown>, at: number): void {
  if (Object.keys(properties).some(key => !spec.properties.includes(key))) { throw new SyntaxFailure(at, msg("parser.properties"), false, true); }
  for (const [key, value] of Object.entries(properties)) {
    const valid = spec.propertyValues?.[key] ? spec.propertyValues[key]!.includes(value as never)
      : key === 'min' || key === 'max' ? typeof value === 'number' && Number.isFinite(value)
      : key === 'registry' ? typeof value === 'string' && /^[a-z0-9_.-]+:[a-z0-9_./-]+$/.test(value)
      : key === 'amount' ? value === 'single' || value === 'multiple'
      : key === 'type' ? ['entities', 'players', 'word', 'phrase', 'greedy'].includes(String(value)) : false;
    if (!valid) { throw new SyntaxFailure(at, '未知参数属性值：' + key, false, true); }
  }
  if (typeof properties.min === 'number' && typeof properties.max === 'number' && properties.min > properties.max) {
    throw new SyntaxFailure(at, msg("parser.propertyBounds"), false, true);
  }
}
