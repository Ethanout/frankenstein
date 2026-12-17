import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { WorkerClient } from '../src/editor/workerClient.js';
import { LanguageService } from '../src/service/languageService.js';
import { Z3ProofBackend } from '../src/hosts/node/proofBackend.js';
import { ownedBackend } from '../src/parser/backend.js';
import { loadTarget } from './fixtures/grammar.js';

test('CLI, Worker and direct service agree on proof outcomes; normal check retains concrete-state gaps', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'frank-contract-hosts-')); const root = pathToFileURL(directory).toString();
  const filename = path.join(directory, 'data/demo/function/math/inc.mcfunction'); await mkdir(path.dirname(filename), { recursive: true });
  const grammar = await loadTarget('1.21.4');
  const settings = { [root]: { enabled: true, forceStyle: false, grammar } };
  const service = new LanguageService(ownedBackend, new Z3ProofBackend()); const worker = new WorkerClient(fileURLToPath(new URL('../worker.cjs', import.meta.url)));
  try {
    for (const [body, expected] of [['scoreboard players add math.x demo 1', 'proved'], ['scoreboard players add math.x demo 2', 'counterexample']] as const) {
      const text = '#> demo:math/inc\n# @input\n# minecraft_int x = score(math.x demo)\n# @output\n# score(math.x demo) == x + 1\n' + body;
      await writeFile(filename, text); const file = { uri: pathToFileURL(filename).toString(), text, version: expected === 'proved' ? 1 : 2 };
      service.updateDocuments([file]); service.setProjectContext(settings); await worker.update([file], settings);
      assert.equal((await service.prove(file.uri, { timeoutMs: 10000 }))?.status, expected);
      assert.equal((await worker.prove(file.uri, file.version, { timeoutMs: 10000 }))?.status, expected);
      const cli = spawnSync(process.execPath, [fileURLToPath(new URL('../frank.cjs', import.meta.url)), 'check', directory, '--minecraft-version', '1.21.4', '--prove', '--format', 'json'], { encoding: 'utf8', timeout: 30000 });
      assert.equal(cli.status, expected === 'proved' ? 2 : 1, cli.stderr);
      const result = JSON.parse(cli.stdout); assert.equal(result.proofs[0]?.status, expected); assert(result.reports.some((report: any) => report.coverage.some((gap: any) => gap.stage === 'contracts')));
    }
    const expression = path.join(directory, 'constant.frank'); await writeFile(expression, '0.1 + 0.2 == 0.3');
    const cli = spawnSync(process.execPath, [fileURLToPath(new URL('../frank.cjs', import.meta.url)), 'expressions', expression], { encoding: 'utf8' });
    assert.equal(cli.status, 0, cli.stderr); assert.equal(JSON.parse(cli.stdout).report.condition, 'true');
  } finally { service.dispose(); await worker.dispose(); await rm(directory, { recursive: true, force: true }); }
});
