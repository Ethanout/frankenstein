import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseOwnedCommand } from '../src/parser/commands.js';
import { CommandReader } from '../src/parser/reader.js';
import { readSnbt } from '../src/parser/structures.js';
import type { CommandGrammar } from '../src/model/commands.js';
import type { SyntaxNode } from '../src/model/syntax.js';
import { unicodeCodePoint } from '../src/parser/unicodeNames.js';

const grammar: CommandGrammar = { version: '26.3', revision: 'structure', tree: { type: 'root', children: {
  probe: { type: 'literal', children: { value: { type: 'argument', parser: 'minecraft:nbt_tag', executable: true } } },
} } };
const flatten = (nodes: SyntaxNode[]): SyntaxNode[] => nodes.flatMap(node => [node, ...flatten(node.children ?? [])]);

test('SNBT argument trees retain nested values, properties and missing nodes during recovery', () => {
  const text = 'probe {foo:[{bar:1}]}'; const parsed = parseOwnedCommand(text, grammar);
  assert(parsed.complete);
  const nodes = flatten(parsed.command!.syntax!.nodes);
  assert(nodes.some(node => node.kind === 'list' && text.slice(node.range.start, node.range.end) === '[{bar:1}]'));
  assert(nodes.some(node => node.kind === 'property' && text.slice(node.range.start, node.range.end) === 'bar'));
  const broken = parseOwnedCommand('probe {foo:[{bar:', grammar);
  assert.equal(broken.command!.syntax!.status, 'incomplete');
  const partial = flatten(broken.command!.syntax!.nodes);
  assert(partial.some(node => node.kind === 'compound'));
  assert(partial.some(node => node.kind === 'missing'));
  assert(partial.some(node => node.kind === 'property'));
  assert.equal(broken.command!.captures.filter(capture => capture.name === 'value').length, 0, '未完成参数不得产生确定捕获');
  const jsonGrammar: CommandGrammar = { ...grammar, version: '1.21.4', tree: { type: 'root', children: {
    probe: { type: 'literal', children: { value: { type: 'argument', parser: 'minecraft:component', executable: true } } },
  } } };
  const invalid = parseOwnedCommand('probe {x', jsonGrammar);
  for (const parent of flatten(invalid.command!.syntax!.nodes)) {
    for (const child of parent.children ?? []) { assert(child.range.start >= parent.range.start && child.range.end <= parent.range.end, '恢复节点必须包含其错误位置'); }
  }
});

test('modern SNBT Unicode escapes use the target Java character names without Java at runtime', () => {
  for (const [input, expected] of [['LATIN CAPITAL LETTER A', 65], ['cjk unified ideographs 4e00', 0x4e00], ['GRINNING FACE', 0x1f600]] as const) {
    assert.equal(unicodeCodePoint(input, false), expected); assert.equal(unicodeCodePoint(input, true), expected);
  }
  assert.equal(unicodeCodePoint('GARAY CAPITAL LETTER A', false), undefined);
  assert.equal(unicodeCodePoint('GARAY CAPITAL LETTER A', true), 0x10d50);
  for (const version of ['1.21.5', '26.3']) {
    const reader = new CommandReader('"\\N{LATIN CAPITAL LETTER A}"', version);
    assert.equal(readSnbt(reader), 'string'); assert(reader.end);
  }
  assert.throws(() => readSnbt(new CommandReader('"\\N{LATIN CAPITAL LETTER A}"', '1.21.4')));
  assert.throws(() => readSnbt(new CommandReader('"\\N{NOT A NAME}"', '26.3')));
});

test('parsed selector syntax publishes field/resource gaps independently from syntax and command effects', () => {
  const selectorGrammar: CommandGrammar = { ...grammar, tree: { type: 'root', children: { probe: { type: 'literal', children: {
    targets: { type: 'argument', parser: 'minecraft:entity', properties: { type: 'entities', amount: 'multiple' }, executable: true },
  } } } } };
  assert.equal(parseOwnedCommand('probe @s', selectorGrammar).schemaGaps?.length, 0);
  for (const input of ['@e[nbt={Foo:1}]', '@e[predicate=demo:test]', '@e[advancements={demo:a=true}]']) {
    const parsed = parseOwnedCommand('probe ' + input, selectorGrammar);
    assert(parsed.complete); assert.equal(parsed.command?.syntax?.status, 'valid');
    assert(parsed.schemaGaps?.some(gap => gap.reason.includes('M3')));
  }
});
