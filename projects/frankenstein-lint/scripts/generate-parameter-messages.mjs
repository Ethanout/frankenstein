import { argumentsById } from '../dist/src/parser/arguments.js';
import { writeFile } from 'node:fs/promises';

const english = {
  'brigadier:bool': 'Boolean', 'brigadier:integer': '32-bit integer', 'brigadier:float': 'Single-precision number',
  'brigadier:double': 'Double-precision number', 'brigadier:string': 'String',
  resource_location: 'Resource location', resource: 'Registry resource', resource_key: 'Resource key',
  resource_or_tag: 'Resource or tag', resource_or_tag_key: 'Resource key or tag key', function: 'Function or function tag',
  dimension: 'Dimension', entity_anchor: 'Entity anchor', gamemode: 'Game mode', color: 'Text color', team_color: 'Team color',
  heightmap: 'Heightmap', template_mirror: 'Structure mirror', template_rotation: 'Structure rotation', operation: 'Scoreboard operation',
  objective: 'Scoreboard objective', team: 'Team', message: 'Message', uuid: 'UUID', vec3: '3D coordinates',
  block_pos: 'Block coordinates', vec2: '2D coordinates', column_pos: 'Column coordinates', rotation: 'Rotation',
  entity: 'Entity selector, player name or UUID', game_profile: 'Player profile', score_holder: 'Score holder or entity selector',
  int_range: 'Integer range', float_range: 'Numeric range', nbt_tag: 'SNBT value; fields require structure validation',
  nbt_compound_tag: 'SNBT compound; fields require structure validation', nbt_path: 'NBT path',
  component: 'Text component; fields require structure validation', style: 'Text style; fields require structure validation',
  block_state: 'Block state', block_predicate: 'Block predicate', item_stack: 'Item and components', item_predicate: 'Item predicate',
  loot_table: 'Loot table or inline value', loot_predicate: 'Predicate resource or inline value', loot_modifier: 'Item modifier resource or inline value',
  dialog: 'Dialog resource or inline value', angle: 'Angle, including relative values', time: 'Time in d, s or t',
  hex_color: 'Hexadecimal RGB color', swizzle: 'Distinct coordinate axes', scoreboard_slot: 'Scoreboard display slot',
  swing_animation: 'Swing animation', context_int_provider: 'Integer provider resource or inline value',
  context_float_provider: 'Float provider resource or inline value', feature: 'Feature resource or inline configuration',
  slot_source: 'Slot source or inline value', particle: 'Particle and optional SNBT configuration',
  resource_selector: 'Registry resource wildcard selector', item_slot: 'Item slot', item_slots: 'Item slots', objective_criteria: 'Scoreboard criterion',
};
const messages = Object.fromEntries(Object.entries(argumentsById).map(([id, spec]) => {
  const en = english[id] ?? english[id.replace(/^minecraft:/, '')];
  if (!en) { throw Error('Missing parameter translation: ' + id); }
  return ['argument.' + id, { en, 'zh-cn': spec.description }];
}));
await writeFile('src/data/argument-messages.json', JSON.stringify(messages, null, 2) + '\n');
