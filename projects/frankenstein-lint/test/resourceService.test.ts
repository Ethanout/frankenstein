import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { VersionGrammarLoader } from '../src/hosts/node/versionGrammar.js';
import { VersionStore } from '../src/hosts/node/versionStore.js';
import assert from 'node:assert/strict';
import { parseDataDocument, dataValue } from '../src/structure/document.js';
import { validateStructure } from '../src/structure/schema.js';
import { ProjectResourceGraph } from '../src/project/resourceGraph.js';
import { ResourceService } from '../src/service/resourceService.js';
import { LanguageService } from '../src/service/languageService.js';
import { ownedBackend } from '../src/parser/backend.js';
import type { CommandGrammar } from '../src/model/commands.js';
import type { FileInput } from '../src/model/project.js';
import type { ResourceContext } from '../src/model/resources.js';
import { schemaAtPath } from '../src/structure/catalog.js';
import { applicableSchema, type FieldSchema } from '../src/structure/schema.js';

const grammar: CommandGrammar = { version: '26.3', revision: 'm3-test', tree: { type: 'root', children: {
  function: { type: 'literal', children: { name: { type: 'argument', parser: 'minecraft:function', executable: true } } },
} } };
const file = (path: string, text: string): FileInput => ({ uri: 'file:///m3/' + path, text, version: 1 });
const a = file('a/data/demo/function/start.mcfunction', 'function demo:end');
const b = file('a/data/demo/function/end.mcfunction', '');
const tag = file('a/data/demo/tags/function/all.json', '{"values":["demo:start",{"id":"demo:optional","required":false}]}');
const completeContext: ResourceContext = { complete: true, packs: [{ id: 'a', root: 'file:///m3/a', priority: 0, dependencies: [] }] };

test('data model preserves Unicode offsets, duplicate keys, comments, recovery and cancellation', () => {
  const text = '{"中文😀": 1, /* note */ "中文😀": [true, null, "escaped\\n"]}';
  const data = parseDataDocument(text);
  assert.equal(data.comments.length, 1); assert.equal(data.issues[0]?.code, 'DATA_DUPLICATE_KEY');
  const key = data.root.properties![1]!.keyRange;
  assert.equal(text.slice(key.start, key.end), '"中文😀"');
  assert.deepEqual(dataValue(data.root), { '中文😀': [true, null, 'escaped\n'] });
  assert(parseDataDocument('{"a": [1,').issues.some(issue => issue.code === 'DATA_SYNTAX'));
  assert(parseDataDocument('{"a": 1,}').issues.length);
  assert.throws(() => parseDataDocument('{}', () => { throw Error('cancel'); }), /cancel/);
  assert(!parseDataDocument('{"a": 12, "b": false}').issues.length);
});

test('schema validation reports field locations and preserves dynamic constraints', () => {
  const data = parseDataDocument('{"count":0,"name":true}');
  const result = validateStructure(data.root, { kind: 'object', required: ['value'], fields: { count: { kind: 'integer', min: 1 }, name: { kind: 'string' } }, gap: 'context' });
  assert.deepEqual(result.issues.map(issue => issue.code), ['DATA_REQUIRED', 'DATA_RANGE', 'DATA_TYPE']);
  assert.equal(result.gaps[0]?.reason, 'context');
});

test('discriminator branches share validation, references and editing constraints', () => {
  const schema = { kind: 'object' as const, fields: { type: { kind: 'string' as const } }, dispatch: { field: 'type', cases: {
    'minecraft:test': { kind: 'object' as const, required: ['values'], additional: { kind: 'integer' as const, min: 1 }, fields: { values: { kind: 'array' as const, items: { kind: 'string' as const, reference: 'item' } } } },
  } } };
  assert.deepEqual(validateStructure(parseDataDocument('{"type":"test","values":[":stone"],"extra":0}').root, schema).issues.map(issue => issue.code), ['DATA_RANGE']);
  assert(validateStructure(parseDataDocument('{"type":"test"}').root, schema).issues.some(issue => issue.code === 'DATA_REQUIRED'));
  assert(validateStructure(parseDataDocument('{"__proto__":true}').root, { kind: 'object', fields: {} }).gaps.length);
});

test('named recursive schemas validate bounded trees and expose nested editing fields', () => {
  const schema: FieldSchema = { use: 'tree', definitions: { tree: { kind: 'object', fields: {
    child: { use: 'tree' }, values: { kind: 'array', minItems: 1, maxItems: 2, items: { kind: 'string', reference: 'item' } },
  } } } };
  const data = parseDataDocument('{"child":{"values":[":stone"]}}');
  assert.deepEqual(validateStructure(data.root, schema).issues, []);
  assert.equal(schemaAtPath(schema, data.root, ['child', 'values', '0'])?.reference, 'item');
  assert(applicableSchema(schema, data.root)?.fields?.child);
  assert.equal(validateStructure(parseDataDocument('{"values":[]}').root, schema).issues[0]?.code, 'DATA_LENGTH');
  const loop: FieldSchema = { use: 'loop', definitions: { loop: { use: 'loop' } } };
  assert(validateStructure(data.root, loop).gaps.length);
});

test('resource graph resolves parser captures and JSON references in original source coordinates', () => {
  const graph = new ProjectResourceGraph([a, b, tag], grammar, ownedBackend);
  assert.equal(graph.references.length, 3);
  assert.equal(graph.referenceAt(a.uri, 10)?.id, 'demo:end');
  assert.equal(graph.definitions('function', 'demo:end', a.uri)[0]?.uri, b.uri);
  const expanded = graph.expandTag('function', 'demo:all', a.uri);
  assert.deepEqual(expanded.ids, ['demo:start']); assert(expanded.complete);
});

test('tag merge follows explicit priority, replace, optional members and cycles', () => {
  const low = file('low/data/demo/tags/function/all.json', '{"values":["demo:start"]}');
  const high = file('high/data/demo/tags/function/all.json', '{"replace":true,"values":["demo:end"]}');
  const context: ResourceContext = { complete: true, packs: [
    { id: 'low', root: 'file:///m3/low', priority: 1, dependencies: [] },
    { id: 'high', root: 'file:///m3/high', priority: 2, dependencies: ['low'] },
  ] };
  const graph = new ProjectResourceGraph([low, high, file('low/data/demo/function/start.mcfunction', ''), file('high/data/demo/function/end.mcfunction', '')], grammar, ownedBackend, context);
  assert.deepEqual(graph.expandTag('function', 'demo:all', high.uri).ids, ['demo:end']);
  const cycle = new ProjectResourceGraph([file('a/data/demo/tags/function/a.json', '{"values":["#demo:b"]}'), file('a/data/demo/tags/function/b.json', '{"values":["#demo:a"]}')], grammar, ownedBackend);
  assert.deepEqual(cycle.expandTag('function', 'demo:a').cycles, [['demo:a', 'demo:b', 'demo:a']]);
});

test('safe rename includes versioned references and a file move, blocks collisions and incomplete inputs', () => {
  const service = new ResourceService([a, b, tag], grammar, ownedBackend, completeContext);
  const rename = service.rename(a.uri, 10, 'demo:renamed');
  assert(rename.complete, rename.reason); assert.equal(rename.edits.length, 1);
  assert.equal(rename.moves[0]?.target, 'file:///m3/a/data/demo/function/renamed.mcfunction');
  assert(!service.rename(a.uri, 10, 'demo:start').complete);
  assert(!service.rename(a.uri, 10, 'demo:../escape').complete);
  const unknown = new ResourceService([a, b], grammar, ownedBackend, { complete: false, packs: [{ id: 'a', root: 'file:///m3/a', priority: 0, dependencies: [] }] });
  assert(!unknown.rename(a.uri, 10, 'demo:new').complete);
});

test('LanguageService and queries expose one resource result and invalidate on unsaved edits', () => {
  const service = new LanguageService(ownedBackend); service.updateDocuments([a, b, tag]);
  service.setProjectContext({ 'file:///m3': { grammar, enabled: true, forceStyle: false } });
  assert.equal(service.getDefinitions(a.uri, 10)?.locations[0]?.uri, b.uri);
  const result = service.analyze();
  assert(!result.reports.find(report => report.uri === tag.uri)?.findings.some(f => f.code.startsWith('DATA_')));
  const changed = { ...tag, version: 2, text: '{"values":false}' }; service.updateDocuments([changed]);
  assert(service.analyze().reports.find(report => report.uri === tag.uri)?.findings.some(f => f.code === 'DATA_TYPE'));
  assert(service.getCompletions(tag.uri, 1)?.items.some(item => item.label === 'replace'));
  service.dispose();
});
test('inline SNBT shares field completion, Hover and resource references with JSON files', async () => {
  const root = 'file:///inline'; const uri = root + '/data/demo/function/run.mcfunction';
  const loader = new VersionGrammarLoader(new VersionStore(fileURLToPath(new URL('../../data/version-data/m3-builtin', import.meta.url))));
  const { grammar, reason } = await loader.load('26.3'); assert(grammar, reason);
  const service = new LanguageService(ownedBackend);
  const text = 'execute if predicate {type:"minecraft:reference",name:"demo:check"} run say ok';
  const target = root + '/data/demo/predicate/check.json';
  try {
    service.setProjectContext({ [root]: { grammar, enabled: true, forceStyle: false, resources: { complete: true, packs: [{ id: 'main', root, priority: 0, dependencies: [] }] } } });
    service.updateDocuments([{ uri, text, version: 1 }, { uri: target, text: '{"type":"minecraft:survives_explosion"}', version: 1 }]);
    const definitions = service.getDefinitions(uri, text.indexOf('demo:check') + 2);
    assert.equal(definitions?.locations[0]?.uri, target);
    assert(service.getHover(uri, text.indexOf('name:') + 1)?.entries.some(item => item.text.includes('name')));
    const partial = 'execute if predicate {ty'; service.updateDocuments([{ uri, text: partial, version: 2 }]);
    const completions = service.getCompletions(uri, partial.length);
    assert(completions?.items.some(item => item.label === 'type'), JSON.stringify(completions));
    const candidates = 'execute if predicate {type:"minecraft:reference",name:"demo:c"} run say ok';
    service.updateDocuments([{ uri, text: candidates, version: 3 }]);
    assert(service.getCompletions(uri, candidates.indexOf('demo:c') + 6)?.items.some(item => item.label === 'demo:check'));
  } finally { service.dispose(); }
});
