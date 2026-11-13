import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

interface BuildEvidence {
  bridgeSha256: string;
  adapterSha256: string;
  sourceMapSha256: string;
  results: { cases: {
    status: string;
    pass: boolean;
    output?: string;
    pythonOutput?: string;
    originMapping?: string;
    detail?: string;
  }[] }[];
}

test('real build evidence matches the shipped bridge and adapter without relabeling rejected targets', async () => {
  const root = new URL('../../', import.meta.url);
  const evidence: BuildEvidence = JSON.parse(await readFile(new URL('data/dialect/build-evidence.json', root), 'utf8'));
  const fingerprint = async (filename: string) => createHash('sha256').update(await readFile(new URL(filename, root))).digest('hex');
  assert.equal(await fingerprint('scripts/beet-build.py'), evidence.bridgeSha256);
  assert.equal(await fingerprint('src/hosts/node/beetBuild.ts'), evidence.adapterSha256);
  assert.equal(await fingerprint('scripts/beet-sourcemap.py'), evidence.sourceMapSha256);
  const supported = evidence.results.filter(environment => environment.cases.some(test => test.status === 'built'));
  assert(supported.length >= 3);
  for (const environment of evidence.results) {
    for (const fixture of environment.cases) {
      assert(fixture.pass);
      if (fixture.status === 'built') {
        assert.equal(fixture.output, 'execute as @s run say hello\nexecute as @s run say hello\n');
        assert.equal(fixture.pythonOutput, 'say from_python\n');
        assert.equal(fixture.originMapping, 'ast-provenance-v1');
      } else { assert.equal(fixture.status, 'unsupported-target'); assert.match(fixture.detail!, /cannot load exact target/); }
    }
  }
});

test('multi-file project evidence covers real provenance, wrappers, cache reuse and plugin recovery', async () => {
  const root = new URL('../../', import.meta.url);
  const evidence = JSON.parse(await readFile(new URL('data/dialect/project-evidence.json', root), 'utf8')) as {
    bridgeSha256: string; sourceMapSha256: string; results: { pass: boolean; checks: string[]; repeatMappedSegments: number }[];
  };
  const fingerprint = async (filename: string) => createHash('sha256').update(await readFile(new URL(filename, root))).digest('hex');
  assert.equal(evidence.bridgeSha256, await fingerprint('scripts/beet-build.py'));
  assert.equal(evidence.sourceMapSha256, await fingerprint('scripts/beet-sourcemap.py'));
  assert(evidence.results.length >= 3);
  for (const environment of evidence.results) {
    assert(environment.pass && environment.repeatMappedSegments > 0);
    for (const check of ['AST provenance', 'exact UTF-16 and CRLF', 'multi-source navigation', 'ambiguous edit refusal', 'plugin failure and recovery']) { assert(environment.checks.includes(check)); }
  }
});
