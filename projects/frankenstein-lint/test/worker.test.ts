import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { WorkerClient } from '../src/editor/workerClient.js';
import { grammar } from './fixtures/grammar.js';

test('真实 Worker 请求、增量版本和清理生命周期', async () => {
  const client = new WorkerClient(fileURLToPath(new URL('../worker.cjs', import.meta.url)));
  try {
    const uri = 'file:///workspace/pack/data/demo/function/foo/a.mcfunction';
    const settings = { 'file:///workspace': { forceStyle: true, enabled: true, grammar } };
    const result = await client.analyze({ files: [{ uri, version: 1, text: 'say a' }], deleted: [], settings });
    assert.equal(result.reports.length, 1);
    assert.equal(result.parsedLines, 1);
    const next = await client.analyze({ files: [{ uri, version: 2, text: 'say a\nsay b' }], deleted: [], settings });
    assert.equal(next.reports[0]?.version, 2);
    assert.equal(next.parsedLines, 1);
  } finally { await client.dispose(); }
  await assert.rejects(() => client.analyze({ files: [], deleted: [], settings: {} }), /停止/);
});

test('真实 Worker 丢弃查询期间已切换的上下文、文档和取消请求', async () => {
  const client = new WorkerClient(fileURLToPath(new URL('../worker.cjs', import.meta.url)));
  const uri = 'file:///workspace/pack/data/demo/function/foo/a.mcfunction';
  const settings = { 'file:///workspace': { forceStyle: true, enabled: true, grammar } };
  try {
    client.update([{ uri, version: 1, text: 'sa' }], settings);
    const oldContext = client.query({ kind: 'completion', uri, version: 1, offset: 2 });
    client.update([], { 'file:///workspace': { ...settings['file:///workspace'], grammar: undefined } });
    assert.equal(await oldContext, undefined);
    client.update([], settings);
    const oldDocument = client.query({ kind: 'completion', uri, version: 1, offset: 2 });
    client.update([{ uri, version: 2, text: 'give @s minecraft:sto' }]);
    assert.equal(await oldDocument, undefined);
    const abort = new AbortController();
    const cancelled = client.query({ kind: 'tokens', uri, version: 2 }, abort.signal); abort.abort();
    assert.equal(await cancelled, undefined);
    const current = await client.query({ kind: 'completion', uri, version: 2, offset: 21 });
    assert(current && 'items' in current && current.items.some(item => item.label === 'minecraft:stone'));
  } finally { await client.dispose(); }
});

test('real Worker exposes versioned JSON fields, navigation, references and safe rename', async () => {
  const client = new WorkerClient(fileURLToPath(new URL('../worker.cjs', import.meta.url)));
  const root = 'file:///worker-m3'; const source = root + '/data/demo/function/start.mcfunction';
  const target = root + '/data/demo/function/end.mcfunction'; const tag = root + '/data/demo/tags/function/all.json';
  const settings = { [root]: { enabled: true, forceStyle: false, grammar,
    resources: { complete: true, packs: [{ id: 'main', root, priority: 0, dependencies: [] }] } } };
  try {
    client.update([{ uri: source, version: 1, text: 'function demo:end' }, { uri: target, version: -1, text: '' },
      { uri: tag, version: 1, text: '{"values":["demo:end"]}' }], settings);
    const definition = await client.query({ kind: 'definition', uri: source, version: 1, offset: 12 });
    assert(definition && 'locations' in definition && definition.locations[0]?.uri === target);
    const references = await client.query({ kind: 'references', uri: source, version: 1, offset: 12 });
    assert(references && 'locations' in references && references.locations.length === 2);
    const fields = await client.query({ kind: 'completion', uri: tag, version: 1, offset: 1 });
    assert(fields && 'items' in fields && fields.items.some(item => item.label === 'replace'));
    const hover = await client.query({ kind: 'hover', uri: tag, version: 1, offset: 3 });
    assert(hover && 'entries' in hover && hover.entries.some(entry => entry.text.includes('values')));
    const rename = await client.query({ kind: 'rename', uri: source, version: 1, offset: 12, newName: 'demo:renamed' });
    assert(rename && 'edits' in rename && rename.complete, JSON.stringify(rename));
    assert.equal(rename.edits.length, 2); assert.equal(rename.moves[0]?.target, root + '/data/demo/function/renamed.mcfunction');
  } finally { await client.dispose(); }
});

test('Worker accepts explicit generated snapshots and expires source mappings after edits', async () => {
  const client = new WorkerClient(fileURLToPath(new URL('../worker.cjs', import.meta.url)));
  const root = 'file:///worker-generated'; const uri = root + '/data/demo/function/start.mcfunction';
  const source = { uri: root + '/source.frank', version: 1, text: 'source' };
  const generated = { uri: root + '/data/demo/function/end.mcfunction', version: 1, text: '', generated: { identity: 'build', source: { uri: source.uri, range: { start: 0, end: 6 } } } };
  try {
    client.update([{ uri, version: 1, text: 'function demo:end' }, source], { [root]: { grammar, forceStyle: false, enabled: true } }, { identity: 'build', sources: [source], files: [generated] });
    const result = await client.query({ kind: 'definition', uri, version: 1, offset: 12 });
    assert(result && 'locations' in result); assert.deepEqual(result.locations, [generated.generated.source]);
    client.update([{ ...source, text: 'changed', version: 2 }]);
    const expired = await client.query({ kind: 'definition', uri, version: 1, offset: 12 });
    assert(expired && 'locations' in expired && !expired.locations.length);
  } finally { await client.dispose(); }
});

test('Worker acknowledges invalid generated snapshots and recovers for a later valid update', async () => {
  const client = new WorkerClient(fileURLToPath(new URL('../worker.cjs', import.meta.url)));
  const uri = 'file:///recovery/data/demo/function/run.mcfunction';
  try {
    await assert.rejects(client.update([], { 'file:///recovery': { grammar, forceStyle: false, enabled: true, locale: 'en' } }, { identity: '', sources: [], files: [] }), /Invalid generated/);
    await assert.rejects(client.update([], { 'file:///recovery': { grammar, forceStyle: false, enabled: true, locale: 'zh-cn' } }, { identity: '', sources: [], files: [] }), /生成资源快照无效/);
    await client.update([{ uri, version: 1, text: 'sa' }], { 'file:///recovery': { grammar, forceStyle: false, enabled: true } });
    const result = await client.query({ kind: 'completion', uri, version: 1, offset: 2 });
    assert(result && 'items' in result && result.items.some(item => item.label === 'say'));
  } finally { await client.dispose(); }
});
