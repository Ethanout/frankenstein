/** Historical adapter checks run only through test:legacy, never as production acceptance evidence. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import * as core from '@spyglassmc/core';
import { grammar } from './fixture.js';
import { CommandGrammarLoader } from './commandGrammar.js';
import { summaryExternals } from './summaryExternals.js';
import { snippetFiles } from './snippetFiles.js';

test('历史适配器合并并发加载、离线失败后可重试、缺版本不加载', async () => {
  let calls = 0;
  const loader = new CommandGrammarLoader(summaryExternals('file:///unused/'), async () => {
    calls++; if (calls === 1) { throw Error('offline'); } return { commands: grammar.tree };
  });
  assert((await loader.load('')).reason); assert.equal(calls, 0);
  assert((await loader.load('1.21.4')).reason?.includes('offline'));
  const [a, b] = await Promise.all([loader.load('1.21.4'), loader.load('1.21.4')]);
  assert(a.grammar); assert.equal(a.grammar, b.grammar); assert.equal(calls, 2);
});
test('历史适配器只读当前片段', async () => {
  const files = snippetFiles('file:///test', 'text');
  assert.equal(new TextDecoder().decode(await files.readFile('file:///test')), 'text');
  await assert.rejects(() => files.readFile('file:///other'));
});
test('历史私有HTTP缓存只回退到同版本，测试不访问网络', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'frank-http-cache-')); const originalFetch = globalThis.fetch;
  try {
    const externals = summaryExternals(pathToFileURL(directory).toString() + '/'); const cache = await externals.web.getCache();
    const url = 'https://api.spyglassmc.com/mcje/versions/26.3/commands';
    await cache.put(url, new Response('{"target":"26.3"}', { headers: { etag: 'test' } }));
    const reloaded = summaryExternals(pathToFileURL(directory).toString() + '/'); globalThis.fetch = async () => { throw Error('offline'); };
    const response = await core.fetchWithCache(reloaded, core.Logger.noop(), url, undefined, { retryMaxAttempts: 1, retryBaseMs: 0, totalTimeoutMs: 100 });
    assert(core.isStaleFetcherResponse(response)); assert.deepEqual(await response.json(), { target: '26.3' });
    await assert.rejects(() => core.fetchWithCache(reloaded, core.Logger.noop(), url.replace('26.3', '26.2'), undefined,
      { retryMaxAttempts: 1, retryBaseMs: 0, totalTimeoutMs: 100 }), /offline/);
  } finally { globalThis.fetch = originalFetch; await rm(directory, { recursive: true, force: true }); }
});
