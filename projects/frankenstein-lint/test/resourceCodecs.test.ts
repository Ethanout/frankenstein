import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import targets from '../data/version-data/targets.json' with { type: 'json' };
import lock from '../data/version-data/inputs.lock.json' with { type: 'json' };
import { VersionStore } from '../src/hosts/node/versionStore.js';
import { VersionGrammarLoader } from '../src/hosts/node/versionGrammar.js';
import { validateStructureDescription } from '../src/structure/bundle.js';
import { validateStructure, type FieldSchema } from '../src/structure/schema.js';
import { parseDataDocument } from '../src/structure/document.js';
import { resourceSchema, schemaAtPath } from '../src/structure/catalog.js';
import { mergeSchema } from '../tools/version-data/mergeSchema.js';
import { ResourceService } from '../src/service/resourceService.js';
import { ownedBackend } from '../src/parser/backend.js';
import { componentSchema } from '../src/structure/components.js';
import { parseSnbtDocument } from '../src/structure/snbt.js';

test('official Codec metadata covers all exact targets with locked artifact provenance', async () => {
  const loader = new VersionGrammarLoader(new VersionStore(fileURLToPath(new URL('../../data/version-data/m3-builtin', import.meta.url))));
  for (const version of targets) {
    const evidence = JSON.parse(await readFile(new URL('../../data/version-data/resource-codecs/' + version + '.json', import.meta.url), 'utf8'));
    assert.equal(evidence.target, version); assert.equal(evidence.mode, 'codec-metadata-no-world');
    assert.equal(evidence.source.serverSha1, lock.targets.find(target => target.id === version)?.server.sha1);
    assert.match(evidence.source.probeSha256, /^[a-f0-9]{64}$/);
    const { createHash } = await import('node:crypto');
    const source = await readFile(new URL('../../tools/version-data/ResourceCodecProbe.java', import.meta.url));
    assert.equal(evidence.source.probeSha256, createHash('sha256').update(source).digest('hex'));
    assert(Object.keys(evidence.resources).length >= 27);
    assert(Object.keys(evidence.componentValues.fields).length >= 50);
    assert.doesNotMatch(JSON.stringify(evidence), /No declarative adapter|adapter is unavailable|exceeds its bounded traversal|entry point needs an exact-version adapter|unsupported [^.]*interface shape/,
      version + ': static extraction gaps must be resolved before M3 acceptance');
    const official = evidence.resources.advancement as FieldSchema;
    const display = parseDataDocument('{"display":{"title":{"text":"hello","bold":true}}}');
    const title = schemaAtPath(official, display.root, ['display', 'title']);
    assert(title, version + ': official text composition');
    assert.equal(schemaAtPath(official, display.root, ['display', 'title', 'text'])?.kind, 'string', version);
    const typedDisplay = parseDataDocument('{"display":{"title":{"type":"text","text":"typed"}}}');
    assert.equal(schemaAtPath(official, typedDisplay.root, ['display', 'title', 'text'])?.kind, 'string', version + ': typed text branch');
    const textSchema = { ...title, definitions: official.definitions };
    assert.equal(validateStructure(parseDataDocument('{"text":"hello","bold":true}').root, textSchema).issues.length, 0, version);
    assert(validateStructure(parseDataDocument('{"bold":true}').root, textSchema).issues.length, version + ': content is required');
    validateStructureDescription({ formatVersion: 1, target: version, source: 'a'.repeat(64), revision: 'test', resources: Object.fromEntries(
      Object.entries(evidence.resources).map(([type, schema]) => [type, { format: 'json', schema, coverage: 'partial', references: [], constraints: [] }])) }, version);
    const { grammar, reason } = await loader.load(version); assert(grammar, reason);
    const entries = grammar.catalogs!.structures!.resources;
    for (const type of ['function', 'tags/function', 'predicate', 'item_modifier', 'structure', 'pack.mcmeta']) { assert(entries[type], version + ': ' + type); }
    for (const [type, entry] of Object.entries(entries)) {
      assert(Array.isArray(entry.references) && Array.isArray(entry.constraints), type);
      assert(!entry.constraints.some(constraint => constraint.includes('Schema composition exceeds its bounded traversal')),
        version + ': composition must retain all static fields for ' + type);
      if (entry.coverage === 'partial' && type !== 'function') { assert(entry.constraints.length, version + ': missing explicit constraints for ' + type); }
    }
  }
});

test('lenient official optional fields discard invalid values without accepting their semantics', () => {
  const schema: FieldSchema = { kind: 'object', fields: { value: { use: 'integer', discardInvalid: true } },
    definitions: { integer: { kind: 'integer', min: 0 } } };
  const invalid = validateStructure(parseDataDocument('{"value":"discarded"}').root, schema);
  assert.equal(invalid.issues.length, 0);
  assert(invalid.gaps.some(gap => gap.reason.includes('discarded')));
  assert.equal(validateStructure(parseDataDocument('{"value":2}').root, schema).gaps.length, 0);
  const strict = { ...schema, fields: { value: { use: 'integer' } } };
  assert(validateStructure(parseDataDocument('{"value":"rejected"}').root, strict).issues.some(issue => issue.code === 'DATA_TYPE'));
});

test('known empty-map defaults validate missing fields instead of ignoring required nested fields', () => {
  const schema: FieldSchema = { kind: 'object', fields: { conditions: { use: 'conditions', onMissing: 'empty-object' } },
    definitions: { conditions: { kind: 'object', fields: { count: { kind: 'integer' } }, required: ['count'] } } };
  assert(validateStructure(parseDataDocument('{}').root, schema).issues.some(issue => issue.code === 'DATA_REQUIRED'));
  assert.equal(validateStructure(parseDataDocument('{"conditions":{"count":1}}').root, schema).issues.length, 0);
  schema.definitions!.conditions!.required = [];
  assert.equal(validateStructure(parseDataDocument('{}').root, schema).issues.length, 0);
  assert(validateStructure(parseDataDocument('{"conditions":false}').root, schema).issues.some(issue => issue.code === 'DATA_TYPE'));
});

test('schema bounds and imported local definitions remain bounded declarative data', () => {
  const description = (schema: FieldSchema) => ({ formatVersion: 1, target: '26.3', source: 'a'.repeat(64), revision: 'test', resources: { test: { format: 'json', schema, coverage: 'partial', references: [], constraints: [] } } });
  assert.throws(() => validateStructureDescription(description({ kind: 'array', minItems: 3, maxItems: 1 }), '26.3'), /bounds/);
  assert.throws(() => validateStructureDescription(description({ nbtTypes: ['wrong' as never] }), '26.3'), /NBT/);
  assert.throws(() => validateStructureDescription(description({ use: 'absent' }), '26.3'), /Unresolved/);
  const schema: FieldSchema = { use: 'a', gap: 'outer', definitions: { a: { use: 'b', gap: 'mapping' }, b: { kind: 'string' } } };
  const result = validateStructure(parseDataDocument('"hello"').root, schema);
  assert(result.gaps.some(gap => gap.reason.includes('outer') && gap.reason.includes('mapping')));
});

test('exact-version component Codecs expose nested fields to SNBT validation and editing', async () => {
  const loader = new VersionGrammarLoader(new VersionStore(fileURLToPath(new URL('../../data/version-data/m3-builtin', import.meta.url))));
  for (const version of targets) {
    const { grammar, reason } = await loader.load(version); assert(grammar, reason);
    const schema = componentSchema('minecraft:food', version, grammar);
    const data = parseSnbtDocument('{nutrition:2,saturation:0.5}', version);
    assert.equal(schemaAtPath(schema, data.root, ['nutrition'])?.kind, 'number', version);
    assert.equal(validateStructure(data.root, schema).issues.length, 0, version);
    assert(validateStructure(parseSnbtDocument('{nutrition:"wrong",saturation:0.5}', version).root, schema).issues.some(issue => issue.code === 'DATA_TYPE'), version);
    assert(validateStructure(data.root, schema).gaps.length, 'opaque numeric semantics remain explicit: ' + version);
  }
  const { grammar } = await loader.load('26.3'); assert(grammar);
  const root = 'file:///components'; const uri = root + '/data/demo/function/test.mcfunction';
  const text = 'give @s minecraft:stone[minecraft:food={nut';
  const file = { uri, text, version: 1 }; const service = new ResourceService([file], grammar, ownedBackend);
  const command = ownedBackend.parseCommand(text, grammar).command!;
  assert(service.embeddedCompletions(uri, text, text.length, command).some(item => item.label === 'nutrition'));
});

test('Codec composition retains nested official fields, reviewed references and both constraint sources', () => {
  const official: FieldSchema = { use: 'root', gap: 'official context', definitions: { root: { kind: 'object', fields: {
    child: { kind: 'object', fields: { count: { kind: 'number' }, id: { kind: 'string' } }, required: ['count'] },
  } } } };
  const reviewed: FieldSchema = { kind: 'object', fields: { child: { kind: 'object', fields: { id: { kind: 'string', reference: 'function' } }, gap: 'reviewed context' } } };
  const merged = mergeSchema(official, reviewed);
  const data = parseDataDocument('{"child":{"count":2,"id":"demo:run"}}');
  assert.equal(schemaAtPath(merged, data.root, ['child','id'])?.reference, 'function');
  assert.equal(schemaAtPath(merged, data.root, ['child','count'])?.kind, 'number');
  const result = validateStructure(data.root, merged);
  assert.equal(result.issues.length, 0);
  assert(result.gaps.some(gap => gap.reason.includes('official context')));
  assert(result.gaps.some(gap => gap.reason.includes('reviewed context')));
  assert(validateStructure(parseDataDocument('{"child":{"id":"demo:run"}}').root, merged).issues.some(issue => issue.code === 'DATA_REQUIRED'));
});

test('recursive alternative aliases cannot loop in field navigation', () => {
  const schema: FieldSchema = { use: 'loop', definitions: { loop: { alternatives: [{ use: 'loop' }] } } };
  const data = parseDataDocument('{}');
  assert.equal(schemaAtPath(schema, data.root, ['anything']), undefined);
  assert(validateStructure(data.root, schema).issues.some(issue => issue.code === 'DATA_LIMIT'));
});

test('field-presence choices select one branch for validation and field navigation', () => {
  const schema: FieldSchema = { kind: 'object', fieldChoice: { field: 'type',
    present: { kind: 'object', fields: { type: { kind: 'string' }, typed: { kind: 'number' } }, required: ['typed'] },
    absent: { kind: 'object', fields: { text: { kind: 'string' } }, required: ['text'] },
  } };
  const typed = parseDataDocument('{"type":"test","typed":2}');
  assert.equal(validateStructure(typed.root, schema).issues.length, 0);
  assert.equal(schemaAtPath(schema, typed.root, ['typed'])?.kind, 'number');
  assert(validateStructure(parseDataDocument('{"type":"test","text":"wrong branch"}').root, schema).issues.some(issue => issue.code === 'DATA_REQUIRED'));
  assert.equal(validateStructure(parseDataDocument('{"text":"plain"}').root, schema).issues.length, 0);
});

test('nested field choices and dispatch share bounded navigation and lenient semantics', () => {
  const schema: FieldSchema = { kind: 'object', discardInvalid: true, fieldChoice: { field: 'type',
    present: { dispatch: { field: 'type', cases: { 'minecraft:typed': { fields: { target: { kind: 'string', reference: 'function' } }, required: ['target'] } } } },
    absent: { fields: { text: { kind: 'string' } } },
  } };
  const data = parseDataDocument('{"type":"typed","target":"demo:run"}');
  const target = schemaAtPath(schema, data.root, ['target']);
  assert.equal(target?.reference, 'function');
  assert.equal(target?.discardInvalid, true);
  assert.equal(validateStructure(data.root, schema).issues.length, 0);
  const recursive: FieldSchema = { use: 'loop', definitions: { loop: { fieldChoice: { field: 'type', present: { use: 'loop' }, absent: { use: 'loop' } } } } };
  assert.equal(schemaAtPath(recursive, data.root, ['target']), undefined);
  assert(validateStructure(data.root, recursive).issues.some(issue => issue.code === 'DATA_LIMIT'));
  const variants: FieldSchema = { allOf: [{ alternatives: [
    { kind: 'object', fields: { text: { kind: 'string' } }, required: ['text'] },
    { kind: 'object', fields: { translate: { kind: 'string', reference: 'translation_key' } }, required: ['translate'] },
  ] }, { fields: { bold: { kind: 'boolean' } } }] };
  const translated = parseDataDocument('{"translate":"demo.key","bold":true}');
  assert.equal(schemaAtPath(variants, translated.root, ['translate'])?.reference, 'translation_key');
});

test('reviewed reference constraints survive official branch selection', () => {
  for (const official of [
    { fieldChoice: { field: 'type', present: { fields: { target: { kind: 'string' } } }, absent: {} } },
    { dispatch: { field: 'type', cases: { 'minecraft:typed': { fields: { target: { kind: 'string' } } } } } },
  ] as FieldSchema[]) {
    const schema = mergeSchema(official, { kind: 'object', fields: { target: { kind: 'string', reference: 'function' } } });
    const data = parseDataDocument('{"type":"typed","target":"demo:run"}');
    assert.equal(schemaAtPath(schema, data.root, ['target'])?.reference, 'function');
    assert(validateStructure(parseDataDocument('{"type":"typed","target":"BAD"}').root, schema).issues.some(issue => issue.code === 'RESOURCE_ID'));
  }
});

test('object intersections retain fields, branches and reviewed references without false unknown fields', () => {
  const official: FieldSchema = { kind: 'object', allOf: [
    { fields: { bold: { kind: 'boolean' } } },
    { fieldChoice: { field: 'type', present: { dispatch: { field: 'type', cases: {
      'minecraft:typed': { fields: { target: { kind: 'string' } }, required: ['target'] },
    } } }, absent: { fields: { text: { kind: 'string' } }, required: ['text'] } } },
  ] };
  const schema = mergeSchema(official, { fields: { target: { kind: 'string', reference: 'function' } } });
  const data = parseDataDocument('{"type":"typed","target":"demo:run","bold":true}');
  assert.equal(schemaAtPath(schema, data.root, ['target'])?.reference, 'function');
  assert.equal(schemaAtPath(schema, data.root, ['bold'])?.kind, 'boolean');
  assert.equal(validateStructure(data.root, schema).issues.length, 0);
  assert(!validateStructure(data.root, schema).gaps.some(gap => gap.reasonData?.key === 'data.fieldUnknown' && gap.reason.includes('bold')));
  assert(validateStructure(parseDataDocument('{"type":"typed","bold":true}').root, schema).issues.some(issue => issue.code === 'DATA_REQUIRED'));
  assert(validateStructure(parseDataDocument('{"text":"plain","bold":"wrong"}').root, schema).issues.some(issue => issue.code === 'DATA_TYPE'));
  const recursive: FieldSchema = { use: 'loop', definitions: { loop: { allOf: [{ use: 'loop' }, { use: 'loop' }] } } };
  assert.equal(schemaAtPath(recursive, data.root, ['target']), undefined);
  assert(validateStructure(data.root, recursive).issues.some(issue => issue.code === 'DATA_LIMIT'));
});

test('resource-key maps share navigation and validation with their schema', () => {
  const root = 'file:///key-map'; const uri = root + '/data/demo/custom/a.json';
  const schema: FieldSchema = { kind: 'object', keys: { kind: 'string', reference: 'function' }, additional: { kind: 'boolean' } };
  const target = root + '/data/demo/function/run.mcfunction';
  const service = new ResourceService([{ uri, text: '{"demo:run":true}', version: 1 }, { uri: target, text: '', version: 1 }], {
    version: '26.3', tree: { type: 'root', children: {} }, revision: 'keys', catalogs: { registries: {}, components: [], structures: {
      formatVersion: 1, target: '26.3', source: 'a'.repeat(64), revision: 'keys', resources: { custom: { schema, format: 'json', coverage: 'complete', references: ['function'], constraints: [] } },
    } },
  }, ownedBackend, { complete: true, packs: [{ id: 'main', root, priority: 0, dependencies: [] }] });
  assert.equal(service.definitions(uri, 4).locations[0]?.uri, target);
  assert(service.completions({ uri, text: '{"demo:run":true}', version: 1 }, 4).some(item => item.label === 'demo:run'));
});

test('26.3 predicates and loot tags use their own field layout and preserve recursive references', () => {
  const predicate = parseDataDocument('{"type":"minecraft:match_block","blocks":["minecraft:smoker"]}');
  assert.equal(validateStructure(predicate.root, resourceSchema('predicate', '26.3')).issues.length, 0);
  assert(validateStructure(predicate.root, resourceSchema('predicate', '1.21.11')).issues.some(issue => issue.code === 'DATA_REQUIRED'));
  const table = parseDataDocument('{"pools":[{"rolls":1,"entries":[{"type":"minecraft:tag","items":"#demo:items"}]}]}');
  const schema = resourceSchema('loot_table', '26.3');
  assert.equal(validateStructure(table.root, schema).issues.length, 0);
  const referenced = parseDataDocument('{"pools":[{"rolls":1,"entries":[{"type":"minecraft:item","name":"minecraft:stone","condition":{"type":"minecraft:any_of","terms":["demo:one","demo:two"]}}]}]}');
  assert.equal(validateStructure(referenced.root, schema).issues.length, 0);
  assert.equal(schemaAtPath(schema, table.root, ['pools','0','entries','0','items'])?.alternatives?.[0]?.reference, 'item');
});
