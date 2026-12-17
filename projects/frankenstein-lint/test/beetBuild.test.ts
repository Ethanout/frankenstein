import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolveStaticBeet } from '../src/hosts/node/beetStatic.js';
import { buildBeet, pythonBridge } from '../src/hosts/node/beetBuild.js';
import { checkProject } from '../src/cli/check.js';
import { VersionGrammarLoader } from '../src/hosts/node/versionGrammar.js';
import { VersionStore } from '../src/hosts/node/versionStore.js';
import { captureBuildInputs } from '../src/hosts/node/buildInputs.js';
import { defaultExclude } from '../src/project/loader.js';

const python = process.env.BEET_TEST_PYTHON;
// The installed Beet environment is the execution oracle for these tests.
// Keep the fixture on the oldest exact target it can prove, while the owned
// parser and offline bundle tests cover every Frankenstein target.
const beetTarget = '1.21';
const bridge = fileURLToPath(new URL('../beet-build.py', import.meta.url));

test('static Beet discovery reads JSON, YAML and TOML without importing plugins or Python configuration', async () => {
  const root = path.resolve('static-beet');
  const files = [
    { path: path.join(root, 'beet.json'), text: '{"require":["bolt","missing.plugin"],"output":"out","pipeline":[{"directory":"child","output":"build"}]}' },
    { path: path.join(root, 'toml/beet.toml'), text: 'require=["bolt"]\noutput="out"' },
    { path: path.join(root, 'yaml/beet.yml'), text: 'output: out\nrequire: [bolt]' },
  ];
  const result = await resolveStaticBeet(files, async () => { throw Error('Unexpected file read.'); });
  assert.equal(result.failed, undefined); assert.equal(result.boltRoots.length, 3); assert.equal(result.directories.length, 4);
  const dynamic = await resolveStaticBeet([{ path: path.join(root, 'beet.json'), text: '{"extend":"project.py"}' }], async () => 'raise RuntimeError("must not execute")');
  assert(dynamic.failed); assert(dynamic.warnings.some(detail => detail.includes('explicit build')));
});

test('explicit builds require permission and saved sources before any interpreter is spawned', async () => {
  const request = { root: process.cwd(), python: 'must-not-run', bridge, target: '1.21.11', sources: [], trusted: false, allowProjectCode: true };
  await assert.rejects(buildBeet(request), /trusted/);
  await assert.rejects(buildBeet({ ...request, trusted: true, allowProjectCode: false }), /permission/);
  await assert.rejects(buildBeet({ ...request, trusted: true, dirty: ['unsaved.py'] }), /Save/);
});

test('real Beet build captures resources and verifies target before executing project plugins', { skip: !python }, async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'frank-build-'));
  try {
    const config = JSON.stringify({ minecraft: beetTarget, output: 'out', pipeline: ['generator'] });
    const script = 'from pathlib import Path\nfrom beet import Function, Structure\nimport gzip\ndef beet_default(ctx):\n    Path("executed.txt").write_text("executed")\n    ctx.data.functions["demo:generated"] = Function(["say hello"])\n    ctx.data.structures["demo:empty"] = Structure(gzip.compress(bytes([10, 0, 0, 0])))\n';
    await writeFile(path.join(root, 'beet.json'), config); await writeFile(path.join(root, 'generator.py'), script);
    const request = { root, python: python!, bridge, trusted: true, allowProjectCode: true, target: beetTarget,
      sources: [{ uri: pathToFileURL(path.join(root, 'generator.py')).toString(), text: script, version: 1 }] };
    await assert.rejects(buildBeet({ ...request, target: '26.3' }), /same Minecraft/);
    await assert.rejects(readFile(path.join(root, 'executed.txt')), { code: 'ENOENT' });
    const result = await buildBeet(request);
    assert.equal(await readFile(path.join(root, 'executed.txt'), 'utf8'), 'executed');
    assert(result.snapshot.files.some(file => file.uri.endsWith('/data/demo/function/generated.mcfunction') && file.text === 'say hello\n'));
    assert.equal(result.environment.protocol, 1); assert(result.environment.packages.beet);
    const structure = result.snapshot.files.find(file => file.uri.endsWith('/data/demo/structure/empty.nbt'));
    assert.deepEqual(structure?.nbt, [10, 0, 0, 0]); assert.equal(structure?.loadIssue, undefined);
    assert(result.unmapped.length);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('build input stamps detect non-text edits and additions while ignoring output and cache directories', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'frank-build-inputs-'));
  const scope = { maxFiles: 20, exclude: defaultExclude, generated: (uri: string) => uri.includes('/out/') || uri.endsWith('/out') };
  try {
    await writeFile(path.join(root, 'asset.bin'), Buffer.from([1, 2]));
    const initial = await captureBuildInputs(root, scope);
    await mkdir(path.join(root, '.beet_cache')); await mkdir(path.join(root, 'out'));
    await writeFile(path.join(root, 'out/generated.bin'), Buffer.from([3]));
    assert.equal(await captureBuildInputs(root, scope), initial);
    await writeFile(path.join(root, 'asset.bin'), Buffer.from([4, 5]));
    const edited = await captureBuildInputs(root, scope); assert.notEqual(edited, initial);
    await writeFile(path.join(root, 'new-input.bin'), Buffer.from([6]));
    const added = await captureBuildInputs(root, scope); assert.notEqual(added, edited);
    await assert.rejects(captureBuildInputs(root, { ...scope, maxFiles: 1 }), /budget/);
    await rm(path.join(root, 'asset.bin'));
    assert.notEqual(await captureBuildInputs(root, scope), added);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('Python bridge terminates on timeout and supports subsequent requests', { skip: !python }, async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'frank-process-'));
  try {
    const script = path.join(root, 'bridge.py'); await mkdir(root, { recursive: true });
    await writeFile(script, 'import json, sys, time\nrequest=json.load(sys.stdin)\ntime.sleep(request.get("wait",0))\nprint(json.dumps({"ok":True}))\n');
    await assert.rejects(pythonBridge(python!, script, root, { wait: 30 }, { timeoutMs: 300 }), /timed out/);
    const abort = new AbortController();
    const running = pythonBridge(python!, script, root, { wait: 30 }, { signal: abort.signal }); setTimeout(() => abort.abort(), 300);
    await assert.rejects(running, /cancelled/);
    assert.deepEqual(await pythonBridge(python!, script, root, {}), { ok: true });
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('CLI explicit build checks real generated Bolt output with the same target and keeps source effects unknown', { skip: !python }, async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'frank-cli-build-'));
  try {
    const config = { minecraft: beetTarget, output: 'out', require: ['bolt'], pipeline: ['generator', 'mecha'] };
    await writeFile(path.join(root, 'beet.json'), JSON.stringify(config));
    const generator = 'from beet import Function\ndef beet_default(ctx):\n    ctx.data.functions["demo:generated"] = Function("for i in range(3):\\n    say hello\\n")\n';
    await writeFile(path.join(root, 'generator.py'), generator);
    const loaded = await new VersionGrammarLoader(new VersionStore(fileURLToPath(new URL('../../data/version-data/m3-builtin', import.meta.url)))).load(beetTarget);
    assert(loaded.grammar, loaded.reason);
    const options = { root: pathToFileURL(root).toString(), grammar: loaded.grammar, bridge, python: python!, allowProjectCode: true, build: true };
    const result = await checkProject(options);
    assert(result.build);
    const generated = result.reports.find(report => report.uri.startsWith('frank-generated://') && report.uri.endsWith('/data/demo/function/generated.mcfunction'));
    assert.equal(generated?.sourceText, 'say hello\nsay hello\nsay hello\n');
    assert.equal(generated?.context.target, beetTarget);
    assert(!generated?.findings.some(finding => finding.code === 'MC_SYNTAX'));
    assert(result.build.snapshot.files.every(file => file.uri.startsWith('frank-generated://')));
    await writeFile(path.join(root, 'generator.py'), 'from pathlib import Path\n' + generator + '    Path("new-input.bin").write_bytes(b"changed")\n');
    await assert.rejects(checkProject(options), /inputs changed during the build/);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('real bolt-expressions build lowers Score and Data operations with project-installed plugins', { skip: !python }, async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'frank-expressions-build-'));
  const source = 'from bolt_expressions import Scoreboard, Data\nvalue = Scoreboard.score("@s", "demo")\nvalue += 2\nscoreboard players set var value 7\nstate = Data.storage("demo:state")\nstate.value = 4\n';
  try {
    await writeFile(path.join(root, 'beet.json'), JSON.stringify({ minecraft: beetTarget, output: 'out', require: ['bolt', 'bolt_expressions'], pipeline: ['generator', 'mecha'] }));
    const script = 'from beet import Function\ndef beet_default(ctx):\n    ctx.data.functions["demo:expressions"] = Function(' + JSON.stringify(source) + ')\n';
    await writeFile(path.join(root, 'generator.py'), script);
    const result = await buildBeet({ root, python: python!, bridge, trusted: true, allowProjectCode: true, target: beetTarget,
      sources: [{ uri: pathToFileURL(path.join(root, 'generator.py')).toString(), text: script, version: 1 }] });
    const output = result.snapshot.files.find(file => file.uri.endsWith('/data/demo/function/expressions.mcfunction'));
    assert(output, 'Expression function output is missing.');
    assert.match(output.text, /scoreboard players add @s demo 2/);
    assert.match(output.text, /scoreboard players set @s demo 7/);
    assert.match(output.text, /data modify storage demo:state value set value 4/);
    assert.match(result.environment.packages['bolt-expressions'] ?? '', /^\d+\.\d+\.\d+$/);
  } finally { await rm(root, { recursive: true, force: true }); }
});
