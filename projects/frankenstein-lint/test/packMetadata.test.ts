import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ProjectResourceGraph } from '../src/project/resourceGraph.js';
import { ownedBackend } from '../src/parser/backend.js';
import { packMetadata } from '../src/project/packMetadata.js';
import type { CommandGrammar } from '../src/model/commands.js';
import { qualifiedId } from '../src/project/resourceGraph.js';

test('pack metadata applies exact target overlays, feature gates and lower-priority filters', () => {
  const grammar: CommandGrammar = { version: '26.3', revision: 'metadata', tree: { type: 'root', children: {} },
    catalogs: { registries: {}, components: [], structures: { formatVersion: 1, target: '26.3', source: 'a'.repeat(64), revision: 'test', packFormat: [121, 0], resources: {} } } };
  const file = (path: string, text: string) => ({ uri: 'file:///metadata/' + path, text, version: 1 });
  const base = file('main/data/demo/function/a.mcfunction', '');
  const overlay = file('main/new/data/demo/function/a.mcfunction', '');
  const inactive = file('main/old/data/demo/function/b.mcfunction', '');
  const meta = file('main/pack.mcmeta', JSON.stringify({ pack: { description: 'metadata' }, overlays: { entries: [
    { directory: 'new', min_format: [121, 0], max_format: [121, 1] }, { directory: 'old', formats: 41 },
  ] } }));
  const context = { complete: true, packs: [{ id: 'main', root: 'file:///metadata/main', priority: 1, dependencies: ['low'] }, { id: 'low', root: 'file:///metadata/low', priority: 0, dependencies: [] }] };
  const graph = new ProjectResourceGraph([base, overlay, inactive, meta], grammar, ownedBackend, context);
  assert.equal(graph.definitions('function', 'demo:a')[0]?.uri, overlay.uri);
  assert.equal(graph.definitions('function', 'demo:b').length, 0);
  const filter = file('main/pack.mcmeta', '{"pack":{},"filter":{"block":[{"namespace":"demo","path":"function/.*"}]}}');
  const low = file('low/data/demo/function/blocked.mcfunction', '');
  const filtered = new ProjectResourceGraph([base, low, filter], grammar, ownedBackend, context);
  assert.equal(filtered.definitions('function', 'demo:blocked', base.uri).length, 0);
  assert(packMetadata(file('main/pack.mcmeta', '{"overlays":{"entries":[{"directory":"new","formats":121}]}}')).gaps.length);
  const unsupported = packMetadata(file('main/pack.mcmeta', '{"filter":{"block":[{"path":"(?i)demo"}]}}'));
  assert(unsupported.gaps.length); assert.equal(unsupported.filters.length, 0);
  const minor = file('main/pack.mcmeta', '{"overlays":{"entries":[{"directory":"new","min_format":[94,1],"max_format":94}]}}');
  assert.equal(packMetadata(minor, [94, 2]).overlays[0]?.enabled, true);
  assert.equal(packMetadata(minor, [94, 0]).overlays[0]?.enabled, false);
  assert(packMetadata(file('main/pack.mcmeta', '{"overlays":{"entries":[{"directory":"new","formats":121}]}}'), [121, 0]).gaps.length);
});

test('pack filters remove builtin files and tags while preserving static registries', () => {
  const grammar: CommandGrammar = { version: '26.3', revision: 'builtin-filter', tree: { type: 'root', children: {} },
    catalogs: { registries: { 'minecraft:item': ['minecraft:stone'] }, components: [], resources: { formatVersion: 1, target: '26.3', source: 'a'.repeat(64),
      ids: { recipe: ['minecraft:stone'], 'tags/item': ['minecraft:stones'] }, tags: { item: { 'minecraft:stones': { values: ['minecraft:stone'] } } }, complete: false, limitations: [] } } };
  const root = 'file:///builtin-filter/main';
  const caller = { uri: root + '/data/demo/function/start.mcfunction', text: '', version: 1 };
  const meta = { uri: root + '/pack.mcmeta', text: '{"filter":{"block":[{"namespace":"minecraft","path":"(recipe|tags/item)/.*"}]}}', version: 1 };
  const context = { complete: true, packs: [{ id: 'main', root, priority: 1, dependencies: [] }] };
  const graph = new ProjectResourceGraph([caller, meta], grammar, ownedBackend, context);
  assert(!graph.hasBuiltin('recipe', 'stone', caller.uri));
  assert(!graph.hasBuiltin('tags/item', 'stones', caller.uri));
  assert(graph.hasBuiltin('item', 'stone', caller.uri));
  assert.equal(graph.expandTag('item', 'stones', caller.uri).complete, false);
  assert.deepEqual(graph.expandTag('item', 'stones', caller.uri).ids, []);
  assert.equal(qualifiedId(':stone'), 'minecraft:stone');
  const unchanged = new ProjectResourceGraph([caller], grammar, ownedBackend, context);
  assert.deepEqual(unchanged.expandTag('item', 'stones', caller.uri).ids, ['minecraft:stone']);
});

test('overlays replace a tag file within a pack before cross-pack merging', () => {
  const root = 'file:///overlay-tags';
  const grammar: CommandGrammar = { version: '26.3', revision: 'overlays', tree: { type: 'root', children: {} }, catalogs: {
    registries: { 'minecraft:item': ['minecraft:stone', 'minecraft:dirt'] }, components: [], structures: {
      formatVersion: 1, target: '26.3', source: 'a'.repeat(64), revision: 'test', packFormat: [121, 0], resources: {},
    },
  } };
  const file = (name: string, text: string) => ({ uri: root + '/' + name, version: 1, text });
  const base = file('data/demo/tags/item/a.json', '{"values":["minecraft:stone"]}');
  const overlay = file('new/data/demo/tags/item/a.json', '{"values":["minecraft:dirt"]}');
  const meta = file('pack.mcmeta', '{"overlays":{"entries":[{"directory":"new","min_format":[121,0],"max_format":[121,0]}]}}');
  const context = { complete: true, packs: [{ id: 'main', root, priority: 0, dependencies: [] }] };
  const graph = new ProjectResourceGraph([base, overlay, meta], grammar, ownedBackend, context);
  assert.deepEqual(graph.expandTag('item', 'demo:a').ids, ['minecraft:dirt']);
  assert.deepEqual(graph.definitions('tags/item', 'demo:a').map(def => def.uri), [overlay.uri]);
  const invalid = new ProjectResourceGraph([{ ...base, text: '{"values":false}' }], grammar, ownedBackend, context);
  assert.equal(invalid.expandTag('item', 'demo:a').complete, false);
});

test('Java character-class intersections remain explicitly unsupported', () => {
  for (const path of ['[a-z&&[^bc]]+', '\\0', '(?i)demo', 'a++']) {
    const result = packMetadata({ uri: 'file:///patterns/pack.mcmeta', version: 1, text: JSON.stringify({ filter: { block: [{ path }] } }) });
    assert(result.gaps.length, path); assert.equal(result.filters.length, 0, path);
  }
});

test('inactive feature packs cannot filter resources and dependent packs report unavailable inputs', () => {
  const grammar: CommandGrammar = { version: '26.3', revision: 'features', tree: { type: 'root', children: {} },
    catalogs: { registries: {}, components: [], resources: { formatVersion: 1, target: '26.3', source: 'a'.repeat(64), ids: { recipe: ['minecraft:stone'] }, tags: {}, complete: false, limitations: [] } } };
  const main = 'file:///features/main'; const library = 'file:///features/library';
  const caller = { uri: main + '/data/demo/function/start.mcfunction', text: '', version: 1 };
  const filter = { uri: library + '/pack.mcmeta', text: '{"features":{"enabled":["demo:future"]},"filter":{"block":[{"namespace":"minecraft"}]}}', version: 1 };
  const context = { complete: true, packs: [{ id: 'main', root: main, priority: 1, dependencies: ['library'] }, { id: 'library', root: library, priority: 2, dependencies: [] }] };
  const graph = new ProjectResourceGraph([caller, filter], grammar, ownedBackend, context);
  assert(graph.hasBuiltin('recipe', 'stone', caller.uri));
  assert(graph.issues.some(issue => issue.code === 'RESOURCE_DEPENDENCY' && issue.detail === 'library'));
  assert(!graph.completeFor(caller.uri));
});
