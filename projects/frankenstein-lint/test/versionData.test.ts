import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { canonicalRaw, canonical, canonicalReport } from '../tools/version-data/canonical.js';
import { packStore, importArchive } from '../tools/version-data/archive.js';
import { VersionStore, importVersionStore } from '../src/hosts/node/versionStore.js';
import { validateManifest, sha256 } from '../src/version/validate.js';
import { applyEnvironments } from '../src/version/environment.js';
import type { VersionBundle } from '../src/version/bundle.js';
import { selectJava } from '../tools/version-data/process.js';
import { download } from '../tools/version-data/download.js';
import { importEnvironment, loadEnvironments } from '../src/hosts/node/environmentStore.js';
import { VersionGrammarLoader } from '../src/hosts/node/versionGrammar.js';
import { releasePlan } from '../tools/version-data/release.js';
import { ownedBackend } from '../src/parser/backend.js';
import { validateEffects } from '../src/version/effects.js';
import { Ajv2020 } from 'ajv/dist/2020.js';
import structures from '../data/version-data/structures.json' with { type: 'json' };
import { gunzipSync, gzipSync } from 'node:zlib';
import { runProcess } from '../tools/version-data/process.js';

test('canonicalization preserves long integers, array semantics, and object-key equivalence', () => {
  assert.equal(canonicalRaw('{"z":[2,1],"n":9223372036854775807}'), '{"n":9223372036854775807,"z":[2,1]}\n');
  assert.equal(canonicalRaw('{"b":1,"a":2}'), canonicalRaw('{"a":2,"b":1}'));
  assert.notEqual(canonicalRaw('[1,2]'), canonicalRaw('[2,1]'));
  const a = '{"x":{"components":[{"type":"b","value":[2,1]},{"type":"a","value":{}}]}}';
  const b = '{"x":{"components":[{"type":"a","value":{}},{"type":"b","value":[2,1]}]}}';
  assert.equal(canonicalReport('reports/items.json', a), canonicalReport('reports/items.json', b));
  assert.notEqual(canonicalReport('other.json', a), canonicalReport('other.json', b));
  assert(canonicalReport('reports/items.json', a).includes('[2,1]'));
});

async function fixture(directory: string) {
  const commands = canonical({ type: 'root', children: { say: { type: 'literal', children: { message: { type: 'argument', parser: 'brigadier:string', executable: true } } } } });
  const reference = { sha256: sha256(commands), size: Buffer.byteLength(commands), source: 'official-report' as const, coverage: 'validated' as const };
  const manifest: VersionBundle = { formatVersion: 1, game: { id: '26.3', type: 'release', features: ['vanilla'] }, recipe: { id: 'fixture', version: 1 }, reader: { min: 1, max: 1 },
    sources: { metadataSha1: 'a'.repeat(40), serverSha1: 'b'.repeat(40), serverSha256: 'c'.repeat(64) }, content: { commands: reference }, dataStatus: 'partial', review: 'candidate',
    engine: { parameters: 'partial', structures: 'planned', effects: 'partial' }, gaps: [{ code: 'FIXTURE', subject: 'test', reason: 'synthetic test only' }] };
  const text = canonical(manifest); const identity = sha256(text);
  await mkdir(path.join(directory, 'objects'), { recursive: true }); await mkdir(path.join(directory, 'manifests'));
  await writeFile(path.join(directory, 'objects', `${reference.sha256}.json`), commands);
  await writeFile(path.join(directory, 'manifests', `${identity}.json`), text);
  await writeFile(path.join(directory, 'index.json'), canonical({ formatVersion: 1, channel: 'candidate', versions: { '26.3': { manifest: identity, recipe: 1 } } }));
  return { manifest, reference, identity };
}

test('offline store, deterministic archive, corruption and atomic import protect prior cache', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'frank-bundle-')); const source = path.join(root, 'source'); const destination = path.join(root, 'imported');
  try {
    const { manifest, reference } = await fixture(source);
    const loaded = await new VersionStore(source).load('26.3'); assert(loaded.formatReadable); assert.equal(loaded.semanticsComplete, false);
    await assert.rejects(new VersionStore(source).load('26.2'), { messageData: { key: 'project.versionMissing', args: { version: '26.2' } } });
    assert.throws(() => validateManifest({ ...manifest, formatVersion: 2 }));
    assert.throws(() => validateManifest({ ...manifest, review: 'reviewed' }));
    const a = path.join(root, 'a.tar.gz'); const b = path.join(root, 'b.tar.gz');
    await packStore(source, a); await packStore(source, b); assert.deepEqual(await readFile(a), await readFile(b));
    await importArchive(a, destination); assert.equal((await new VersionStore(destination).load('26.3')).identity, loaded.identity);
    const tar = gunzipSync(await readFile(a));
    await writeFile(b, gzipSync(tar.subarray(0, tar.length - 1024))); await assert.rejects(importArchive(b, destination), /结束标记|截断/);
    const badPath = Buffer.from(tar); badPath.fill(0, 0, 100); badPath.write('../escape.json');
    await writeFile(b, gzipSync(badPath)); await assert.rejects(importArchive(b, destination), /条目无效/);
    await rm(path.join(source, 'objects', `${reference.sha256}.json`));
    await assert.rejects(importVersionStore(source, destination), /ENOENT/);
    await writeFile(path.join(source, 'objects', `${reference.sha256}.json`), '{}');
    await assert.rejects(importVersionStore(source, destination), /损坏/);
    assert.equal((await new VersionStore(destination).load('26.3')).identity, loaded.identity);
    await writeFile(a, Buffer.from('broken')); await assert.rejects(importArchive(a, destination));
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('extraction process failures, time limits and cancellation are explicit', async () => {
  await assert.rejects(runProcess(process.execPath, ['-e', 'process.exit(7)']), /退出 7/);
  await assert.rejects(runProcess(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { timeout: 50 }), /时限/);
  const abort = new AbortController();
  const pending = runProcess(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { signal: abort.signal });
  abort.abort(); await assert.rejects(pending, /abort/i);
});

test('environment add/replace requires exact base and refuses ordering-dependent conflicts', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'frank-env-'));
  try {
    const { manifest, identity, reference } = await fixture(root);
    const base = { formatVersion: 1, id: 'mod:a', base: identity, operations: [{ action: 'replace', name: 'commands', previous: reference.sha256, reference }] };
    assert.equal(applyEnvironments(manifest, identity, [base]).environments[0], 'mod:a');
    for (const invalid of [{ ...base, base: 'f'.repeat(64) }, { ...base, operations: [{ ...base.operations[0], previous: 'f'.repeat(64) }] },
      { ...base, operations: [{ action: 'add', name: 'commands', reference }] }]) { assert.throws(() => applyEnvironments(manifest, identity, [invalid])); }
    assert.throws(() => applyEnvironments(manifest, identity, [base, { ...base, id: 'mod:b' }]), /冲突/);
    assert.throws(() => applyEnvironments(manifest, identity, [base, base]), /重复/);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('download validates cache, length and hash; unavailable JDK is explicit', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'frank-download-')); const previous = globalThis.fetch;
  try {
    const filename = path.join(root, 'payload'); const bytes = Buffer.from('verified');
    globalThis.fetch = async () => new Response(bytes);
    await download({ url: 'https://example.invalid', sha256: sha256(bytes), size: bytes.length }, filename);
    globalThis.fetch = async () => { throw Error('offline'); };
    await download({ url: 'https://example.invalid', sha256: sha256(bytes) }, filename);
    await writeFile(filename, 'bad'); await assert.rejects(download({ url: 'https://example.invalid', sha256: sha256(bytes) }, filename), /SHA-256/);
    globalThis.fetch = async () => new Response('too long');
    await assert.rejects(download({ url: 'https://example.invalid', size: 1 }, path.join(root, 'new')), /超过/);
    await assert.rejects(selectJava(25, { 25: path.join(root, 'no-java') }), /Java 25/);
  } finally { globalThis.fetch = previous; await rm(root, { recursive: true, force: true }); }
});

test('environment data imports without executing code and unknown parser remains a coverage gap', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'frank-environment-'));
  try {
    const storeDir = path.join(root, 'base'); const env = path.join(root, 'package');
    const { reference, identity } = await fixture(storeDir); const base = await new VersionStore(storeDir).load('26.3');
    const tree = { type: 'root', children: { ...base.commands.children, custom: { type: 'literal', children: { value: { type: 'argument', parser: 'demo:missing_parser', executable: true } } } } };
    const text = canonical(tree); const ref = { ...reference, sha256: sha256(text), size: Buffer.byteLength(text), source: 'environment-data' };
    await mkdir(path.join(env, 'objects'), { recursive: true }); await writeFile(path.join(env, 'objects', `${ref.sha256}.json`), text);
    await writeFile(path.join(env, 'environment.json'), JSON.stringify({ formatVersion: 1, id: 'mod:test', base: identity,
      operations: [{ action: 'replace', name: 'commands', previous: reference.sha256, reference: ref }] }));
    await writeFile(path.join(env, 'plugin.js'), 'throw Error("must not execute")');
    const imported = await importEnvironment(env, path.join(root, 'environments'), base);
    const loaded = await loadEnvironments(base, [imported], storeDir);
    assert.notEqual(loaded.identity, base.identity); assert.equal(loaded.baseIdentity, identity);
    const result = await new VersionGrammarLoader(new VersionStore(storeDir), [imported]).load('26.3'); assert(result.grammar);
    assert.equal(ownedBackend.parseCommand('custom value', result.grammar).coverageCode, 'UNSUPPORTED_PARSER');
    assert.throws(() => validateEffects({ schemaVersion: 2, rules: [{ path: 'custom/x', kind: 'score' }], reviewedNoTemporaryEffects: [] }));
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('release plan requires exact index and archive review, candidate never becomes stable implicitly', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'frank-release-'));
  try {
    const directory = path.join(root, 'data'); await fixture(directory);
    const archive = path.join(root, 'candidate.tar.gz'); await packStore(directory, archive);
    const index = sha256(await readFile(path.join(directory, 'index.json')));
    const plan = await releasePlan(directory, archive, 'test-1', index); assert.equal(plan.publishAllowed, false); assert(plan.prerelease);
    await assert.rejects(releasePlan(directory, archive, 'test-1', 'f'.repeat(64)), /索引身份/);
    const approval = path.join(root, 'review.json');
    await writeFile(approval, JSON.stringify({ revision: 'test-1', indexSha256: index, archiveSha256: sha256(await readFile(archive)), channel: 'candidate', reviewer: 'test', evidence: ['synthetic-contract-test'] }));
    assert.equal((await releasePlan(directory, archive, 'test-1', index, approval)).publishAllowed, true);
    const other = path.join(root, 'other'); const otherFixture = await fixture(other);
    const changedManifest = canonical({ ...otherFixture.manifest, recipe: { id: 'other', version: 2 } });
    await writeFile(path.join(other, 'manifests', `${sha256(changedManifest)}.json`), changedManifest);
    await writeFile(path.join(other, 'index.json'), canonical({ formatVersion: 1, channel: 'candidate', versions: { '26.3': { manifest: sha256(changedManifest), recipe: 2 } } }));
    const otherArchive = path.join(root, 'other.tar.gz'); await packStore(other, otherArchive);
    await assert.rejects(releasePlan(directory, otherArchive, 'test-1', index), /索引内容不一致/);
    await writeFile(archive, 'tampered'); await assert.rejects(releasePlan(directory, archive, 'test-1', index, approval), /审核记录/);
    const stableIndex = canonical({ ...(await new VersionStore(directory).index()), channel: 'stable' });
    await writeFile(path.join(directory, 'index.json'), stableIndex);
    await assert.rejects(releasePlan(directory, otherArchive, 'test-1', sha256(stableIndex)), /稳定索引/);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('a reused grammar loader observes a replaced exact-version index and rejects later corruption', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'frank-refresh-'));
  try {
    const { manifest, reference } = await fixture(root);
    const loader = new VersionGrammarLoader(new VersionStore(root));
    const first = await loader.load('26.3'); assert(first.grammar);
    const text = canonical({ type: 'root', children: { fresh: { type: 'literal', executable: true } } });
    const updated = canonical({ ...manifest, content: { commands: { ...reference, sha256: sha256(text), size: Buffer.byteLength(text) } } });
    await writeFile(path.join(root, 'objects', `${sha256(text)}.json`), text);
    await writeFile(path.join(root, 'manifests', `${sha256(updated)}.json`), updated);
    await writeFile(path.join(root, 'index.json'), canonical({ formatVersion: 1, channel: 'candidate', versions: { '26.3': { manifest: sha256(updated), recipe: 1 } } }));
    const second = await loader.load('26.3'); assert(second.grammar?.tree.children.fresh);
    assert.notEqual(second.dataIdentity, first.dataIdentity);
    await writeFile(path.join(root, 'objects', `${sha256(text)}.json`), 'bad');
    assert((await loader.load('26.3')).reason);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('representative structure descriptions express open objects, collections and polymorphic constraints', () => {
  const ajv = new Ajv2020({ strict: false });
  const custom = ajv.compile(structures.schemas['minecraft:custom_data']);
  assert(custom({ 中文: { nested: [1, 2] } })); assert(!custom([]));
  const loot = ajv.compile(structures.schemas.loot_table);
  assert(loot({ pools: [{ entries: [{ type: 'minecraft:item', name: 'minecraft:stone' }], rolls: 1 }] }));
  assert(!loot({ pools: 'wrong' })); assert(loot({ type: 'minecraft:unknown_context' }));
  const density = ajv.compile(structures.schemas.density_function);
  assert(density({ type: 'minecraft:constant', value: 0.5 })); assert(!density({ type: 'minecraft:constant', argument: 0.5 }));
  // Shape validation deliberately leaves unknown dispatch keys for the future semantic layer.
  assert(density({ type: 'minecraft:unknown_type' }));
});
