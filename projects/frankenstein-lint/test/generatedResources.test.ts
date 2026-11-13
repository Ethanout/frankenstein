import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LanguageService } from '../src/service/languageService.js';
import { ownedBackend } from '../src/parser/backend.js';
import type { CommandGrammar } from '../src/model/commands.js';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { checkProject } from '../src/cli/check.js';

const root = 'file:///generated';
const grammar: CommandGrammar = { version: '26.3', revision: 'generated', tree: { type: 'root', children: {
  function: { type: 'literal', children: { target: { type: 'argument', parser: 'minecraft:function', executable: true } } },
} } };
const source = { uri: root + '/source.frank', version: 1, text: 'generated source' };
const caller = { uri: root + '/data/demo/function/start.mcfunction', version: 1, text: 'function demo:generated' };
const generated = { uri: root + '/data/demo/function/generated.mcfunction', version: 1, text: '', generated: { identity: 'build-1', source: { uri: source.uri, range: { start: 0, end: 9 } } } };
const settings = { [root]: { enabled: true, forceStyle: false, grammar, resources: { complete: true, packs: [{ id: 'main', root, priority: 1, dependencies: [] }] } } };

test('explicit generated snapshots navigate to sources and expire on source or context changes', () => {
  const service = new LanguageService(ownedBackend);
  service.updateDocuments([source, caller]); service.setProjectContext(settings);
  service.updateGenerated({ identity: 'build-1', sources: [source], files: [generated] });
  assert.deepEqual(service.getDefinitions(caller.uri, 14)?.locations, [generated.generated.source]);
  assert.equal(service.renameResource(caller.uri, 14, 'demo:new')?.complete, false);
  service.updateDocuments([{ ...source, version: 0, text: 'old notification' }]);
  assert.deepEqual(service.getDefinitions(caller.uri, 14)?.locations, [generated.generated.source]);
  const invalid = structuredClone(generated); invalid.generated.source.range.end = NaN;
  assert.throws(() => service.updateGenerated({ identity: 'invalid', sources: [source], files: [invalid] }), /location/);
  assert.deepEqual(service.getDefinitions(caller.uri, 14)?.locations, [generated.generated.source]);
  service.updateDocuments([{ ...source, text: 'changed source', version: 2 }]);
  assert.equal(service.getDefinitions(caller.uri, 14)?.locations.length, 0);
  assert.throws(() => service.updateGenerated({ identity: 'stale', sources: [source], files: [generated] }), /stale/);
  service.updateGenerated({ identity: 'build-2', sources: [{ ...source, text: 'changed source', version: 2 }], files: [generated] });
  service.setProjectContext({ [root]: { ...settings[root], locale: 'en' } });
  assert.equal(service.getDefinitions(caller.uri, 14)?.locations.length, 0);
  service.dispose();
});

test('CLI consumes explicit offline generated output with disk identities and rejects stale sources', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'frank-generated-'));
  const root = pathToFileURL(directory).toString();
  const uri = root + '/data/demo/function/start.mcfunction'; const output = root + '/data/demo/function/generated.mcfunction';
  const source = { uri: root + '/input.frank', version: -1, text: '' };
  try {
    await mkdir(path.join(directory, 'data/demo/function'), { recursive: true });
    await writeFile(path.join(directory, 'input.frank'), '');
    await writeFile(path.join(directory, 'data/demo/function/start.mcfunction'), 'function demo:generated');
    await writeFile(path.join(directory, 'frank.project.json'), JSON.stringify({ formatVersion: 1, complete: true, packs: [{ id: 'main', root: '.', priority: 0, dependencies: [] }] }));
    const options = { root, grammar, bridge: 'not-invoked.py', generated: { identity: 'disk-build', sources: [source], files: [{ uri: output, version: -1, text: '' }] } };
    const result = await checkProject(options);
    assert(result.reports.some(report => report.uri === output));
    assert(!result.reports.find(report => report.uri === uri)?.findings.some(finding => finding.code === 'RESOURCE_UNDEFINED'));
    await writeFile(path.join(directory, 'input.frank'), 'changed');
    await assert.rejects(checkProject(options), /stale/);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('generated snapshots reject source collisions and invalid mappings without replacing valid output', () => {
  const service = new LanguageService(ownedBackend);
  service.updateDocuments([source, caller]); service.setProjectContext(settings);
  service.updateGenerated({ identity: 'valid', sources: [source], files: [generated] });
  assert.throws(() => service.updateGenerated({ identity: 'invalid', sources: [source], files: [caller] }), /replace/);
  assert.equal(service.getDefinitions(caller.uri, 14)?.locations[0]?.uri, source.uri);
  const invalid = { ...generated, generated: { ...generated.generated, source: { uri: source.uri, range: { start: 0, end: 100 } } } };
  assert.throws(() => service.updateGenerated({ identity: 'invalid', sources: [source], files: [invalid] }), /location/);
  service.removeDocuments([source.uri]);
  assert.equal(service.getDefinitions(caller.uri, 14)?.locations.length, 0);
  service.dispose();
});

test('isolated build resources share their project target and replace source definitions only inside the build layer', () => {
  const service = new LanguageService(ownedBackend);
  const resourceRoot = 'frank-generated://build';
  const file = { uri: resourceRoot + '/data/demo/function/generated.mcfunction', version: 0, text: 'function demo:missing' };
  const original = { ...generated, generated: undefined };
  const dependency = { uri: root + '/data/demo/function/source_only.mcfunction', version: 1, text: '' };
  const generatedCaller = { uri: resourceRoot + '/data/demo/function/caller.mcfunction', version: 0, text: 'function demo:source_only' };
  try {
    service.updateDocuments([source, caller, original, dependency]); service.setProjectContext(settings);
    service.updateGenerated({ identity: 'build', projectRoot: root, resourceRoot, sources: [source], files: [file, generatedCaller] });
    assert.deepEqual(service.getDefinitions(generatedCaller.uri, 14)?.locations.map(location => location.uri), [dependency.uri]);
    assert.deepEqual(service.getDefinitions(caller.uri, 14)?.locations.map(location => location.uri), [file.uri]);
    service.updateDocuments([{ ...caller, version: 2 }]);
    assert.deepEqual(service.getDefinitions(caller.uri, 14)?.locations.map(location => location.uri), [file.uri]);
    service.analyze();
    assert.equal(service.getReport(file.uri)?.context.target, grammar.version);
    assert(service.getReport(file.uri)?.findings.some(finding => finding.code === 'RESOURCE_UNDEFINED'));
    assert(!service.getReport(caller.uri)?.findings.some(finding => finding.code === 'RESOURCE_AMBIGUOUS'));
    assert(!service.getReport(generatedCaller.uri)?.findings.some(finding => finding.code === 'RESOURCE_UNDEFINED' || finding.code === 'RESOURCE_DEPENDENCY'));
    service.updateDocuments([{ ...source, text: 'changed', version: 2 }]);
    assert.deepEqual(service.getDefinitions(caller.uri, 14)?.locations.map(location => location.uri), [original.uri]);
  } finally { service.dispose(); }
});

test('dialect generation prevents a complete static pack declaration from proving a resource absent', () => {
  const service = new LanguageService(ownedBackend);
  try {
    service.updateDocuments([caller, { uri: root + '/generator.py', text: 'from beet import Function', version: 1 }]);
    service.setProjectContext(settings); service.analyze();
    assert(!service.getReport(caller.uri)?.findings.some(finding => finding.code === 'RESOURCE_UNDEFINED'));
    assert(service.getReport(caller.uri)?.coverage.some(gap => gap.stage === 'schema'));
  } finally { service.dispose(); }
});

test('binary source changes invalidate a generated snapshot even when its text remains empty', () => {
  const service = new LanguageService(ownedBackend); const binary = { uri: root + '/input.nbt', version: 1, text: '', nbt: [10, 0, 0, 0] };
  try {
    service.updateDocuments([caller, binary]); service.setProjectContext(settings);
    service.updateGenerated({ identity: 'binary-build', sources: [binary], files: [{ ...generated, generated: undefined }] });
    assert(service.getDefinitions(caller.uri, 14)?.locations.length);
    service.updateDocuments([{ ...binary, version: 2, nbt: [10, 0, 0, 1] }]);
    assert.equal(service.getDefinitions(caller.uri, 14)?.locations.length, 0);
  } finally { service.dispose(); }
});
