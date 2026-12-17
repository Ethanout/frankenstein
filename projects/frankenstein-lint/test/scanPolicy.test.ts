import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { NodeProjectHost, nodeEnvironment } from '../src/hosts/node/project.js';
import { loadProject, type ProjectHost } from '../src/project/loader.js';
import { ScanPolicy, loadScanPolicy } from '../src/project/scanPolicy.js';
import { parseFrankConfig } from '../src/project/config.js';
import { resolveFrankConfig } from '../src/project/configFiles.js';
import { WorkerClient } from '../src/editor/workerClient.js';
import { grammar } from './fixtures/grammar.js';

const environment = { generated: () => false, syntax: <T>(file: T) => file, gaps: [] };
async function fixture(run: (root: string, uri: string, write: (name: string, text?: string) => Promise<void>) => Promise<void>) {
  const root = await mkdtemp(path.join(tmpdir(), 'frank-扫描 空间-'));
  const write = async (name: string, text = '') => {
    const filename = path.join(root, name);
    await mkdir(path.dirname(filename), { recursive: true }); await writeFile(filename, text);
  };
  try { await run(root, pathToFileURL(root).toString(), write); }
  finally { await rm(root, { recursive: true, force: true }); }
}

test('imported ignore defaults are replaced locally, accumulated and cleared explicitly', () => {
  const root = 'file:///project';
  const resolve = (text: string) => resolveFrankConfig(new Map([
    [root + '/frank.txt', { uri: root + '/frank.txt', text, version: 1 }],
    [root + '/base.txt', { uri: root + '/base.txt', text: 'import frankenstein\nignore shared/**', version: 1 }],
  ]), root + '/frank.txt').value.ignore;
  assert.deepEqual(resolve('import frankenstein'), ['**/.*/**']);
  assert.deepEqual(resolve('import base.txt\nignore custom/\nignore other/**'), ['custom/**', 'other/**']);
  assert.deepEqual(resolve('ignore none\nimport frankenstein'), []);
  assert.deepEqual(resolve('import frankenstein\nignore extra/**\nignore none\nignore keep-out/**'), ['keep-out/**']);
  assert.deepEqual(parseFrankConfig('', true).value.ignore, ['**/.*/**']);
  for (const pattern of ['', '../outside', '/absolute/**', 'C:/outside', '!keep/**', 're(foo)', 'a b']) {
    const parsed = parseFrankConfig('ignore ' + pattern);
    assert.equal(parsed.findings.length, 1, pattern); assert.equal(parsed.value.ignore, undefined);
  }
});

test('dot directories are pruned before the budget; dot files and explicit configuration imports survive', async () => {
  await fixture(async (_root, uri, write) => {
    await write('frank.txt', 'import frankenstein\nimport .rules/shared.txt');
    await write('.rules/shared.txt', 'level 1');
    await write('src/active.mcfunction', 'say hello');
    await write('.source.mcfunction', 'say dot file');
    for (let index = 0; index < 25; index++) { await write(`src/.process/f${index}.mcfunction`, 'invalid'); }
    await write('.process/beet.json', '{"extend":"./dynamic.py"}');
    const host = new NodeProjectHost(async () => ({ enabled: true, forceStyle: false }), [
      { uri: uri + '/src/.process/open.mcfunction', version: 1, text: 'invalid overlay' },
      { uri: uri + '/.process/frank.project.json', version: 1, text: 'invalid JSON' },
    ]);
    const policy = await loadScanPolicy(host, [uri], undefined, 4);
    const snapshot = await loadProject(host, [uri], environment, { maxFiles: 4, scanPolicy: policy });
    assert.equal(snapshot.files.size, 4);
    assert(snapshot.files.has(uri + '/.source.mcfunction'));
    assert(snapshot.files.has(uri + '/.rules/shared.txt'));
    assert(![...snapshot.files.keys()].some(name => name.includes('/.process/')));
    const beet = await nodeEnvironment(host, uri, { maxFiles: 4, allowProjectCode: false, bridge: '', scanPolicy: policy });
    assert.equal(beet.gaps.length, 0, 'ignored Beet configuration must not create an environment gap');
    await write('frank.txt', 'import frankenstein\nignore none');
    const diskHost = new NodeProjectHost(async () => ({ enabled: true, forceStyle: false }));
    assert((await loadProject(diskHost, [uri], environment, { maxFiles: 100 })).files.has(uri + '/src/.process/f0.mcfunction'));
    await assert.rejects(loadProject(host, [uri], environment, { maxFiles: 4 }), /scan limit/);
  });
});

test('a directory deletion and an identically named dot file have distinct ignore behavior', () => {
  const policy = new ScanPolicy(); policy.add('file:///project', ['**/.*/**']);
  assert(policy.excludes('file:///project/.process', true));
  assert(!policy.excludes('file:///project/.source.mcfunction'));
  assert(!policy.excludes('file:///project/.process'));
});

test('package-relative custom ignores, forced style overrides and hidden nested configs use one policy', async () => {
  await fixture(async (_root, uri, write) => {
    await write('frank.txt', 'import frankenstein\nignore none');
    await write('.included/frank.txt', 'ignore generated/**');
    await write('.included/generated/hidden.mcfunction');
    await write('.included/visible.mcfunction');
    await write('sub/frank.txt', 'ignore cache/');
    await write('sub/cache/hidden.mcfunction');
    await write('sub/visible.mcfunction');
    await write('cache/visible.mcfunction');
    const host = new NodeProjectHost(async () => ({ enabled: true, forceStyle: true }));
    const snapshot = await loadProject(host, [uri], environment, { maxFiles: 10 });
    assert(snapshot.files.has(uri + '/.included/visible.mcfunction'));
    assert(snapshot.files.has(uri + '/sub/visible.mcfunction'));
    assert(snapshot.files.has(uri + '/cache/visible.mcfunction'));
    assert(!snapshot.files.has(uri + '/sub/cache/hidden.mcfunction'));
    assert(!snapshot.files.has(uri + '/.included/generated/hidden.mcfunction'));
  });
});

test('root custom ignores prune configuration discovery before its budget and technical excludes stay enforced', async () => {
  await fixture(async (_root, uri, write) => {
    await write('frank.txt', 'import frankenstein\nimport .rules/shared.txt\nignore archived/**');
    await write('.rules/shared.txt', 'level 1');
    await write('active.mcfunction');
    for (let index = 0; index < 10; index++) { await write(`archived/p${index}/frank.txt`, 'invalid'); }
    const host = new NodeProjectHost(async () => ({ enabled: true, forceStyle: false }));
    const snapshot = await loadProject(host, [uri], environment, { maxFiles: 2, exclude: '**/.rules/**' });
    assert.equal(snapshot.files.size, 2);
    assert(!snapshot.files.has(uri + '/.rules/shared.txt'));
  });
});

test('external resource packs resolve their own ignore configuration', async () => {
  await fixture(async (_root, uri, write) => {
    await write('workspace/frank.project.json', JSON.stringify({ formatVersion: 1, complete: true,
      packs: [{ id: 'dependency', root: '../dependency', priority: 0, dependencies: [] }] }));
    await write('dependency/frank.txt', 'import frankenstein');
    await write('dependency/data/demo/function/active.mcfunction');
    for (let index = 0; index < 10; index++) { await write(`dependency/.process/f${index}.mcfunction`); }
    const host = new NodeProjectHost(async () => ({ enabled: true, forceStyle: false }));
    const snapshot = await loadProject(host, [uri + '/workspace'], environment, { maxFiles: 4 });
    assert.equal(snapshot.files.size, 3);
    assert(snapshot.scanPolicy.excludes(uri + '/dependency/.process', true));
  });
});

test('a generic project discovers nested style configuration even inside an otherwise visible dot directory', async () => {
  await fixture(async (_root, uri, write) => {
    await write('.pack/frank.txt', 'import frankenstein');
    await write('.pack/active.mcfunction');
    await write('.pack/.cache/hidden.mcfunction');
    const host = new NodeProjectHost(async () => ({ enabled: true, forceStyle: false }));
    const snapshot = await loadProject(host, [uri], environment, { maxFiles: 5 });
    assert(snapshot.files.has(uri + '/.pack/active.mcfunction'));
    assert(!snapshot.files.has(uri + '/.pack/.cache/hidden.mcfunction'));
  });
});

test('cancelled scans stop scheduling reads and never return a partial snapshot', async () => {
  await fixture(async (_root, uri, write) => {
    for (let index = 0; index < 20; index++) { await write(`f${index}.mcfunction`); }
    const cancellation = new AbortController(); let reads = 0;
    const base = new NodeProjectHost(async () => ({ enabled: true, forceStyle: false }));
    const host: ProjectHost = { enumerate: base.enumerate.bind(base), settings: base.settings.bind(base), overlays: () => [],
      read: async target => { reads++; cancellation.abort(); return base.read(target); } };
    await assert.rejects(loadProject(host, [uri], environment, { maxFiles: 30, signal: cancellation.signal, scanPolicy: new ScanPolicy() }), { name: 'AbortError' });
    assert.equal(reads, 1);
  });
});

test('editing Worker accepts a complete replacement snapshot without full analysis or old resources', async () => {
  const worker = new WorkerClient(fileURLToPath(new URL('../worker.cjs', import.meta.url)));
  const root = 'file:///project'; const uri = root + '/data/demo/function/caller.mcfunction';
  const caller = { uri, version: 1, text: 'function demo:old' };
  const old = { uri: root + '/data/demo/function/old.mcfunction', version: 1, text: '' };
  const settings = { [root]: { enabled: true, forceStyle: false, grammar } };
  try {
    await worker.update([caller, old], settings, undefined, true);
    const before = await worker.query({ kind: 'definition', uri, version: 1, offset: 14 });
    assert(before && 'locations' in before && before.locations.some(location => location.uri === old.uri));
    await worker.update([caller], settings, undefined, true);
    const after = await worker.query({ kind: 'definition', uri, version: 1, offset: 14 });
    assert(after && 'locations' in after && !after.locations.length);
    await worker.update([{ uri, version: 2, text: 'say hello' }]);
    const tokens = await worker.query({ kind: 'tokens', uri, version: 2 });
    assert(tokens && 'tokens' in tokens && tokens.tokens.length);
    await worker.update([], { [root]: { enabled: true, forceStyle: false } });
    const missing = await worker.query({ kind: 'completion', uri, version: 2, offset: 2 });
    assert(missing && 'items' in missing && !missing.items.some(item => item.label === 'say'));
  } finally { await worker.dispose(); }
});
