import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseResourceProject } from '../src/project/resourceConfig.js';
import { loadProject, defaultExclude } from '../src/project/loader.js';
import { NodeProjectHost } from '../src/hosts/node/project.js';
import { LanguageService } from '../src/service/languageService.js';
import { ownedBackend } from '../src/parser/backend.js';
import { VersionStore } from '../src/hosts/node/versionStore.js';
import { VersionGrammarLoader } from '../src/hosts/node/versionGrammar.js';
import { validateResourceInventory } from '../src/structure/resourceInventory.js';
import { ProjectResourceGraph } from '../src/project/resourceGraph.js';

test('static project configuration rejects malformed or ambiguous definitions', () => {
  const uri = 'file:///workspace/frank.project.json';
  const parse = (value: unknown) => parseResourceProject({ uri, version: 1, text: JSON.stringify(value) });
  const value = { formatVersion: 1, complete: true, target: '26.3', packs: [{ id: 'main', root: './pack', priority: 2, dependencies: ['library'] }] };
  assert.equal(parse(value).context.packs[0]?.root, 'file:///workspace/pack');
  assert.deepEqual(parse(value).context.missingDependencies, ['library']);
  assert.throws(() => parse({ ...value, packs: [value.packs[0], value.packs[0]] }), /Duplicate/);
  assert.throws(() => parse({ ...value, packs: [{ ...value.packs[0], root: 'https://example.test/pack' }] }), /local/);
  assert.throws(() => parse({ ...value, locale: 'invalid' }), /locale/);
});

test('project loader includes external dependencies and overlays without executing code', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'frank-m3-'));
  const root = path.join(directory, 'project'); const library = path.join(directory, 'library');
  try {
    await mkdir(path.join(root, 'data/demo/function'), { recursive: true });
    await mkdir(path.join(library, 'data/lib/function'), { recursive: true });
    await writeFile(path.join(root, 'data/demo/function/main.mcfunction'), 'function lib:entry');
    await writeFile(path.join(library, 'data/lib/function/entry.mcfunction'), 'say library');
    await writeFile(path.join(root, 'frank.project.json'), JSON.stringify({ formatVersion: 1, complete: true, target: '1.21.4', packs: [
      { id: 'main', root: '.', priority: 2, dependencies: ['lib'] }, { id: 'lib', root: '../library', priority: 1, dependencies: [], readOnly: true },
    ] }));
    const loader = new VersionGrammarLoader(new VersionStore(fileURLToPath(new URL('../../data/version-data/m2-builtin', import.meta.url))));
    const host = new NodeProjectHost(async (_root, version) => {
      const loaded = await loader.load(version ?? ''); return { enabled: true, forceStyle: false, grammar: loaded.grammar, dataIdentity: loaded.dataIdentity };
    });
    const snapshot = await loadProject(host, [pathToFileURL(root).toString()], { generated: () => false, syntax: file => file, gaps: [] }, { maxFiles: 100, exclude: defaultExclude });
    assert.equal(snapshot.files.size, 3);
    const service = new LanguageService(ownedBackend); service.updateDocuments([...snapshot.files.values()]); service.setProjectContext(snapshot.settings);
    const source = pathToFileURL(path.join(root, 'data/demo/function/main.mcfunction')).toString();
    const target = pathToFileURL(path.join(library, 'data/lib/function/entry.mcfunction')).toString();
    assert.equal(service.getDefinitions(source, 10)?.locations[0]?.uri, target);
    assert(!service.renameResource(source, 10, 'lib:new')?.complete);
    await assert.rejects(loadProject(host, [pathToFileURL(root).toString()], { generated: () => false, syntax: file => file, gaps: [] }, { maxFiles: 2 }), /maxFiles/);
    service.dispose();
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('all 19 exact-version inventories load and builtin tags expand through the same graph', async () => {
  const store = new VersionStore(fileURLToPath(new URL('../../data/version-data/m3-builtin', import.meta.url)));
  const index = await store.index(); assert.equal(Object.keys(index.versions).length, 19);
  for (const version of Object.keys(index.versions)) {
    const loaded = await new VersionGrammarLoader(store).load(version); assert(loaded.grammar, loaded.reason);
    const inventory = loaded.grammar.catalogs?.resources; assert(inventory); assert.equal(inventory.target, version);
    assert(inventory.ids['tags/block']?.length);
    const graph = new ProjectResourceGraph([], loaded.grammar, ownedBackend);
    const logs = graph.expandTag('block', 'minecraft:acacia_logs');
    assert(logs.ids.includes('minecraft:acacia_log'), version); assert(logs.complete, version + ': ' + logs.missing.join(','));
  }
  assert.throws(() => validateResourceInventory({ formatVersion: 1, target: '26.3', source: 'a'.repeat(64), ids: { block: [1] }, tags: {}, complete: false, limitations: [] }, '26.3'), /Invalid/);
});
