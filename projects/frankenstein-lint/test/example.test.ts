import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { Analyzer } from './fixtures/services.js';
import type { FileInput } from '../src/core/model.js';
import { grammar } from './fixtures/grammar.js';

test('随扩展交付的示例包通过本插件诊断', async () => {
  const root = fileURLToPath(new URL('../../examples/datapack/', import.meta.url));
  const files: FileInput[] = [];
  const walk = async (directory: string): Promise<void> => {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const name = path.join(directory, entry.name);
      if (entry.isDirectory()) { await walk(name); }
      else { files.push({ uri: pathToFileURL(name).toString(), text: await readFile(name, 'utf8'), version: 1 }); }
    }
  };
  await walk(root);
  const result = new Analyzer().analyze({ id: 1, files, deleted: [], settings: { [pathToFileURL(root).toString().replace(/\/$/, '')]: { enabled: true, forceStyle: false, grammar } } });
  const findings = result.reports.flatMap(x => x.findings);
  assert.deepEqual(findings.filter(x => x.code !== 'MC_UNCHECKED'), []);
  assert(findings.filter(x => x.code === 'MC_UNCHECKED').every(x => x.message === '此命令的状态效果尚未建模。'
    || ['flow.commandEffects', 'flow.alias'].includes(x.coverage?.reasonData?.key ?? '') || x.coverage?.code === 'SCHEMA_UNCHECKED'));
});
