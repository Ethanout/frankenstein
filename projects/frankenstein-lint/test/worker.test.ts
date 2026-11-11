import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { WorkerClient } from '../src/editor/workerClient.js';

test('真实 Worker 请求、增量版本和清理生命周期', async () => {
  const client = new WorkerClient(fileURLToPath(new URL('../worker.cjs', import.meta.url)));
  try {
    const uri = 'file:///workspace/pack/data/demo/function/foo/a.mcfunction';
    const settings = { 'file:///workspace': { forceStyle: true, enabled: true } };
    const result = await client.analyze({ files: [{ uri, version: 1, text: 'say a' }], deleted: [], settings });
    assert.equal(result.reports.length, 1);
    assert.equal(result.parsedLines, 1);
    const next = await client.analyze({ files: [{ uri, version: 2, text: 'say a\nsay b' }], deleted: [], settings });
    assert.equal(next.reports[0]?.version, 2);
    assert.equal(next.parsedLines, 1);
  } finally { await client.dispose(); }
  await assert.rejects(() => client.analyze({ files: [], deleted: [], settings: {} }), /停止/);
});
