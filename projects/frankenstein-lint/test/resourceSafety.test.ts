import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ResourceService } from '../src/service/resourceService.js';
import { ProjectResourceGraph } from '../src/project/resourceGraph.js';
import { ownedBackend } from '../src/parser/backend.js';
import { parseSnbtDocument } from '../src/structure/snbt.js';
import { exactInteger, validateStructure } from '../src/structure/schema.js';
import { parseDataDocument, property } from '../src/structure/document.js';
import type { CommandGrammar } from '../src/model/commands.js';
import type { ResourceContext } from '../src/model/resources.js';

const grammar: CommandGrammar = { version: '26.3', revision: 'safety', tree: { type: 'root', children: {
  function: { type: 'literal', children: { target: { type: 'argument', parser: 'minecraft:function', executable: true } } },
} } };
const file = (name: string, text: string) => ({ uri: 'file:///safety/main/data/demo/' + name, text, version: 1 });
const target = file('function/end.mcfunction', '');
const caller = file('function/start.mcfunction', 'function demo:end');
const context: ResourceContext = { complete: true, packs: [{ id: 'main', root: 'file:///safety/main', priority: 1, dependencies: [] }] };

test('rename refuses incomplete commands, invalid JSON and unchecked embedded structures', () => {
  for (const source of [file('function/broken.mcfunction', 'function'), file('tags/function/bad.json', '{"values":false}'), file('recipe/unknown.json', '{"type":"demo:unknown"}')]) {
    assert.equal(new ResourceService([target, caller, source], grammar, ownedBackend, context).rename(caller.uri, 12, 'demo:new').complete, false, source.uri);
  }
  assert(new ResourceService([target, caller], grammar, ownedBackend, context).rename(caller.uri, 12, 'demo:new').complete);
});

test('dependency cycles block completeness and disabled feature packs do not define resources', () => {
  const cyclic = { ...context, packs: [{ ...context.packs[0]!, dependencies: ['lib'] }, { id: 'lib', root: 'file:///safety/lib', priority: 0, dependencies: ['main'] }] };
  const graph = new ProjectResourceGraph([caller, target], grammar, ownedBackend, cyclic);
  assert(graph.issues.some(issue => issue.code === 'RESOURCE_DEPENDENCY_CYCLE')); assert(!graph.completeFor(caller.uri));
  const disabled = new ProjectResourceGraph([target], grammar, ownedBackend, { ...context, packs: [{ ...context.packs[0]!, features: ['demo:experimental'] }] });
  assert.equal(disabled.definitions('function', 'demo:end').length, 0);
});

test('long dependency chains report a bounded traversal gap instead of overflowing the Worker', () => {
  const packs = Array.from({ length: 2000 }, (_, i) => ({ id: 'pack' + i, root: 'file:///chain/' + i,
    priority: i, dependencies: i < 1999 ? ['pack' + (i + 1)] : [] }));
  const graph = new ProjectResourceGraph([], grammar, ownedBackend, { complete: true, packs });
  assert(graph.issues.some(issue => issue.code === 'RESOURCE_LIMIT'));
  assert(!graph.completeFor());
});

test('partial JSON key completion replaces the key once and preserves its colon', () => {
  const data = file('tags/function/all.json', '{"rep":false,"values":[]}');
  const item = new ResourceService([data], grammar, ownedBackend, context).completions(data, 5).find(item => item.label === 'replace');
  assert(item); assert.equal(item.text, '"replace"');
  assert.equal(data.text.slice(item.range.start, item.range.end), '"rep"');
});

test('SNBT shares exact-version syntax, recovery, tag types and precise integer values', () => {
  const data = parseSnbtDocument('{n:9223372036854775807L,items:[I;1,2],name:"中文😀"}', '26.3');
  assert(data.complete, JSON.stringify(data.issues));
  const long = property(data.root, 'n')!; assert.equal(long.nbtType, 'long'); assert.equal(exactInteger(long), 9223372036854775807n);
  assert.equal(property(data.root, 'items')?.items?.length, 2);
  assert.equal(validateStructure(long, { kind: 'integer', nbtTypes: ['int'] }).issues[0]?.code, 'DATA_NBT_TYPE');
  assert.equal(exactInteger(parseDataDocument('9007199254740993').root), 9007199254740993n);
  assert.equal(exactInteger(parseDataDocument('1.0000000000000001').root), undefined);
  assert(!parseSnbtDocument('{n:[1,}', '26.3').complete);
  assert.throws(() => parseSnbtDocument('{}', '26.3', () => { throw Error('cancel'); }), /cancel/);
});
