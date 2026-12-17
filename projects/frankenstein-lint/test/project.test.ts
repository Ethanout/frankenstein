import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm, readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFileSync, spawnSync } from 'node:child_process';
import { checkProject } from '../src/cli/check.js';
import { NodeProjectHost } from '../src/hosts/node/project.js';
import { loadProject, defaultExclude, excludedUri } from '../src/project/loader.js';
import { LanguageService } from '../src/service/languageService.js';
import { ownedBackend } from '../src/parser/backend.js';
import { grammar } from './fixtures/grammar.js';
import { VersionGrammarLoader } from '../src/hosts/node/versionGrammar.js';
import { VersionStore } from '../src/hosts/node/versionStore.js';
import { WorkerClient } from '../src/editor/workerClient.js';

test('excluded directory events follow the same boundary as excluded child files', () => {
  const root = 'file:///project';
  for (const name of ['.beet_cache', '__pycache__', '.local', '.venv']) {
    assert(excludedUri(root, `${root}/${name}`, defaultExclude), name);
    assert(excludedUri(root, `${root}/${name}/child`, defaultExclude), name);
  }
  assert(!excludedUri(root, `${root}/src/cache`, defaultExclude));
  assert(!excludedUri(root, `${root}/.beet_cache_source.py`, defaultExclude));
});

test('shared project snapshot, service and real CLI agree; caps fail before returning partial data', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'frank-project-'));
  const uri = pathToFileURL(root).toString();
  try {
    await mkdir(path.join(root, 'data/demo/function/foo'), { recursive: true });
    const fn = path.join(root, 'data/demo/function/foo/a.mcfunction');
    await writeFile(fn, 'say hello');
    const result = await checkProject({ root: uri, bridge: '', overlays: [{ uri: pathToFileURL(fn).toString(), version: 1, text: 'say edited' }] });
    assert.equal(result.reports[0]?.sourceText, 'say edited'); assert.equal(result.exitCode, 2);
    const host = new NodeProjectHost(async () => ({ enabled: true, forceStyle: false }));
    const environment = { generated: () => false, syntax: (file: any) => file, gaps: [] };
    const snapshot = await loadProject(host, [uri], environment, { maxFiles: 1 });
    const excludedOverlay = new NodeProjectHost(async () => ({ enabled: true, forceStyle: false }), [
      { uri: uri + '/.local/hidden.mcfunction', text: 'bad command', version: 1 },
    ]);
    assert.equal((await loadProject(excludedOverlay, [uri], environment, { maxFiles: 1, exclude: defaultExclude })).files.size, 1);
    const service = new LanguageService(ownedBackend);
    service.updateDocuments([...snapshot.files.values()]); service.setProjectContext(snapshot.settings);
    const direct = service.analyze();
    const cli = spawnSync(process.execPath, [fileURLToPath(new URL('../frank.cjs', import.meta.url)), 'check', root, '--format', 'json'], { encoding: 'utf8' });
    assert.equal(cli.status, 2, cli.stderr);
    // Unconfigured target has the same stable coverage identity through both hosts.
    const remote = JSON.parse(cli.stdout);
    assert.deepEqual(remote.reports.map((r: any) => r.coverage.map((g: any) => g.code)), direct.reports.map(r => r.coverage.map(g => g.code)));
    service.dispose();
    const loaded = await new VersionGrammarLoader(new VersionStore(fileURLToPath(new URL('../../data/version-data/m3-builtin', import.meta.url)))).load('1.21.4');
    assert(loaded.grammar);
    const configured = new NodeProjectHost(async () => ({ enabled: true, forceStyle: false, grammar: loaded.grammar, dataIdentity: loaded.dataIdentity }));
    const configuredSnapshot = await loadProject(configured, [uri], environment, { maxFiles: 1 });
    const directService = new LanguageService(ownedBackend);
    const worker = new WorkerClient(fileURLToPath(new URL('../worker.cjs', import.meta.url)));
    try {
      const request = { reset: true, files: [...configuredSnapshot.files.values()], deleted: [], settings: configuredSnapshot.settings };
      const expected = directService.request({ ...request, id: 1 }).reports;
      assert.deepEqual((await worker.analyze(request)).reports, expected);
      const checked = spawnSync(process.execPath, [fileURLToPath(new URL('../frank.cjs', import.meta.url)), 'check', root, '--minecraft-version', '1.21.4', '--format', 'json'], { encoding: 'utf8' });
      assert.equal(checked.status, 0, checked.stderr); assert.deepEqual(JSON.parse(checked.stdout).reports, expected);
    } finally { directService.dispose(); await worker.dispose(); }
    await writeFile(path.join(root, 'second.frank'), 'true');
    await assert.rejects(loadProject(host, [uri], environment, { maxFiles: 1 }), /scan limit/);
    const constantContract = await checkProject({ root: uri, grammar, bridge: '' }); assert.equal(constantContract.exitCode, 0, 'M6 evaluates constant true without game state');
    await writeFile(path.join(root, 'second.frank'), 'score(@s demo) > 0');
    const incompleteContract = await checkProject({ root: uri, grammar, bridge: '' }); assert.equal(incompleteContract.exitCode, 2);
    await writeFile(path.join(root, 'second.frank'), '');
    const complete = await checkProject({ root: uri, grammar, bridge: '' }); assert.equal(complete.exitCode, 0);
    await writeFile(fn, 'scoreboard players set #a demo nope');
    assert.equal((await checkProject({ root: uri, grammar, bridge: '' })).exitCode, 1);
    await writeFile(path.join(root, 'beet.json'), '{}');
    const gap = await checkProject({ root: uri, grammar, bridge: '', level: 0 });
    assert(!gap.coverage.some(g => g.stage === 'project'), 'An empty static Beet configuration no longer requires Python.'); assert.equal(gap.exitCode, 1);
    await writeFile(path.join(root, 'beet.json'), '{"extend":"./project.py"}');
    const dynamic = await checkProject({ root: uri, grammar, bridge: '', level: 0 });
    assert(dynamic.coverage.some(g => g.stage === 'project'), 'Dynamic Beet configuration must retain its coverage gap.');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('all rule records are reproducible and core imports stay within owned boundaries', async () => {
  execFileSync(process.execPath, [fileURLToPath(new URL('../../scripts/rule-coverage.mjs', import.meta.url)), '--check']);
  const root = fileURLToPath(new URL('../../src/', import.meta.url));
  const pending = ['core', 'rules', 'frank', 'model', 'project', 'service'];
  while (pending.length) {
    const relative = pending.pop()!;
    for (const entry of await readdir(path.join(root, relative), { withFileTypes: true })) {
      const name = path.join(relative, entry.name);
      if (entry.isDirectory()) { pending.push(name); continue; }
      if (!name.endsWith('.ts')) { continue; }
      assert(!/(?:from\s*|import\s*\()['"](?:vscode|@spyglassmc|[^'"]*\/adapters\/)/.test(await readFile(path.join(root, name), 'utf8')), name);
    }
  }
});

test('N38 的信息、警告和 CLI 退出码在直接服务、Worker 与真实 CLI 中一致', async () => {
  const folder = await mkdtemp(path.join(tmpdir(), 'frank-subclass-cli-'));
  const uri = pathToFileURL(folder).toString();
  const worker = new WorkerClient(fileURLToPath(new URL('../worker.cjs', import.meta.url)));
  try {
    await mkdir(path.join(folder, 'data/demo/function/material'), { recursive: true });
    await mkdir(path.join(folder, 'data/demo/function/material.properties'), { recursive: true });
    await writeFile(path.join(folder, 'frank.project.json'), JSON.stringify({ formatVersion: 1, complete: true,
      packs: [{ id: 'pack', root: '.', priority: 0, dependencies: [] }] }));
    await writeFile(path.join(folder, 'frank.txt'), 'version 1.0.0\nimport frankenstein');
    await writeFile(path.join(folder, 'data/demo/function/material/classify.mcfunction'), 'function demo:material.properties/refresh');
    await writeFile(path.join(folder, 'data/demo/function/material.properties/refresh.mcfunction'), '');
    const host = new NodeProjectHost(async () => ({ enabled: true, forceStyle: false, grammar }));
    const snapshot = await loadProject(host, [uri], { generated: () => false, syntax: file => file, gaps: [] }, { maxFiles: 100 });
    const service = new LanguageService(ownedBackend);
    try {
      for (const level of [0, 1, 2, 3] as const) {
        const request = { reset: true, files: [...snapshot.files.values()], deleted: [], settings: snapshot.settings, level };
        const direct = service.request({ ...request, id: level + 1 }).reports;
        const remote = (await worker.analyze(request)).reports;
        const cli = spawnSync(process.execPath, [fileURLToPath(new URL('../frank.cjs', import.meta.url)), 'check', folder,
          '--minecraft-version', '1.21.4', '--level', String(level), '--format', 'json'], { encoding: 'utf8' });
        assert.equal(cli.status, 0, cli.stderr || cli.stdout);
        const select = (reports: typeof direct) => reports.flatMap(report => report.findings.filter(finding => finding.code === 'N38'));
        const expected = JSON.parse(JSON.stringify(select(direct)));
        assert.equal(expected.length, 1);
        assert.equal(expected[0].severity, level === 3 ? 'warning' : 'information');
        assert.deepEqual(JSON.parse(JSON.stringify(select(remote))), expected);
        assert.deepEqual(select(JSON.parse(cli.stdout).reports), expected);
      }
    } finally { service.dispose(); }
  } finally { await worker.dispose(); await rm(folder, { recursive: true, force: true }); }
});

test('M5 real CLI matches shared service lifetime certainty, evidence and level overrides', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'frank-flow-cli-')); const uri = pathToFileURL(root).toString();
  const base = path.join(root, 'data/demo/function/foo');
  try {
    await mkdir(base, { recursive: true });
    await writeFile(path.join(root, 'frank.txt'), 'version 1.0.0\nimport frankenstein\nlevel 3');
    await writeFile(path.join(base, 'a.mcfunction'), 'scoreboard players set #a demo 1\nexecute if entity @s run function demo:foo/b\nscoreboard players get #a demo');
    await writeFile(path.join(base, 'b.mcfunction'), '');
    for (const level of [0, 1, 2, 3] as const) {
      const direct = await checkProject({ root: uri, grammar, bridge: '', level });
      const cli = spawnSync(process.execPath, [fileURLToPath(new URL('../frank.cjs', import.meta.url)), 'check', root,
        '--minecraft-version', '1.21.4', '--level', String(level), '--format', 'json'], { encoding: 'utf8' });
      assert(cli.status !== null, cli.stderr);
      const remote = JSON.parse(cli.stdout);
      const select = (reports: typeof direct.reports) => reports.flatMap(report => report.findings.filter(finding => finding.code === 'V7'));
      assert.deepEqual(select(remote.reports), JSON.parse(JSON.stringify(select(direct.reports))));
      assert.equal(select(remote.reports)[0]?.severity, level === 0 ? 'information' : 'warning');
      assert.equal(select(remote.reports)[0]?.certainty, 'possible');
      assert(select(remote.reports)[0]?.related?.length);
    }
  } finally { await rm(root, { recursive: true, force: true }); }
});
