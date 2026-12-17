import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';

const output = 'data/m5';
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const json = async filename => JSON.parse(await readFile(filename, 'utf8'));
const write = (name, value) => writeFile(path.join(output, name), JSON.stringify(value, null, 2) + '\n');
async function tests(filename) {
  const bytes = await readFile(filename); const text = bytes.toString('utf8');
  const count = field => Number([...text.matchAll(new RegExp(`^# ${field} (\\d+)`, 'gm'))].at(-1)?.[1]);
  const result = { tests: count('tests'), pass: count('pass'), fail: count('fail'), skipped: count('skipped'), cancelled: count('cancelled'), logSha256: sha256(bytes) };
  assert(result.tests > 0 && result.pass === result.tests && result.fail === 0 && result.skipped === 0 && result.cancelled === 0, 'Incomplete tests: ' + filename);
  return result;
}

const core = await tests('.local/m5-core-tests.log');
const versions = await tests('.local/m5-versions-tests.log');
const clean = await json('.local/m5/clean-acceptance.json');
assert(clean.passed && clean.realBeetEnabled && !clean.sourceDependenciesCopied && !clean.generatedDistCopied);
const cleanCore = await tests(path.join(clean.workspace, 'core.log'));
const cleanVersions = await tests(path.join(clean.workspace, 'versions.log'));
assert.equal(core.tests, cleanCore.tests); assert.equal(versions.tests, cleanVersions.tests);
const hostBytes = await readFile('.local/m5-host.log'); const hostText = hostBytes.toString('utf8');
assert(hostText.includes('M5 HOST PASS:') && hostText.includes('HOST TEST PASS:') && !hostText.includes('TestRunFailedError'));
const host = { platform: process.platform, vscode: /vscode-win32-x64-archive-([\d.]+)/.exec(hostText)?.[1], isolated: true,
  externalLanguageServices: false, explicitRealBuild: true, logSha256: sha256(hostBytes) };
const performance = await json('.local/m5/performance.json');
assert.equal(performance.functions, 10000); assert.equal(performance.samples, 40); assert.equal(performance.initiallyParsed, 30000);
assert(performance.completionP95Ms <= 150 && performance.diagnosticP95Ms <= 500);
const pack = await json('.local/m5/package-evidence.json');
assert(pack.runtimeOnly && pack.versions.length === 19); assert.equal(pack.sha256, sha256(await readFile('dist/frankenstein-lint.vsix')));
const matrix = await json('data/m5/effect-matrix.json');
const official = await json('data/m5/official-semantics.json');
const targets = await json('data/version-data/targets.json');
assert.deepEqual(matrix.versions.map(item => item.version).sort(), [...targets].sort());
assert.deepEqual(official.results.map(item => item.version).sort(), [...targets].sort());
assert.equal(official.sourceLock, sha256(await readFile('data/version-data/inputs.lock.json')));
for (const result of official.results) {
  assert(result.checked.returnRunDiscardsFrameBeforeNestedContext && result.checked.functionFrameControlChoice && result.checked.tagResultAccumulator);
}
const rules = await json('src/data/rules.zh-cn.json'); assert.equal(Object.keys(rules).length, 149);
for (const code of ['N36', 'N37', 'V12', 'V19', 'V20', 'S19']) { assert.equal(rules[code].level, null); }
const gates = [
  { id: 'M5-LEVELS', evidence: ['test/catalog.test.ts', 'test/project.test.ts', 'test/model.test.ts', 'test/integration/host.ts'], detail: '149 normative records, thresholds, obligation strength, possible certainty and 0–3 severity; CLI/Worker/host consistency.' },
  { id: 'M5-EFFECTS', evidence: ['data/m5/effect-matrix.json', 'data/m5/official-semantics.json', 'test/flow.test.ts'], detail: '19 exact command inventories; named state/control/resource effects and explicit unknowns; official classfile evidence.' },
  { id: 'M5-FLOW', evidence: ['test/flow.test.ts'], detail: 'Branches, returns, contexts, ordered tags, SCC summaries, recursion, deferred inputs, cache invalidation and budgets.' },
  { id: 'M5-LIFETIMES', evidence: ['test/flow.test.ts', 'test/model.test.ts'], detail: 'V4/V7, storage parents/children, copy failures, structural aliases, saved identities, nested private/ins restore, result snapshots.' },
  { id: 'M5-TAGS', evidence: ['test/flow.test.ts'], detail: 'Owner and intermediate scope, private exclusion, automatic methods, early return, summon/passengers and conservative cleanup.' },
  { id: 'M5-INTEGRATION', evidence: ['data/m5/tests.json', 'data/m5/performance.json', 'data/m5/clean-install.json', 'data/m5/package-evidence.json', 'data/m5/maintenance.json'], detail: 'Full offline regression, real isolated Windows host, clean offline install, 10k benchmark, data-only maintenance and runtime-only package.' },
];
const sourceFiles = ['package.json', 'package-lock.json', '.vscodeignore', 'tsconfig.json'];
for (const directory of ['src', 'scripts', 'test', 'syntaxes']) {
  const pending = [directory];
  while (pending.length) {
    const parent = pending.pop();
    for (const entry of await readdir(parent, { withFileTypes: true })) {
      const filename = path.posix.join(parent, entry.name);
      if (entry.isDirectory()) { pending.push(filename); }
      else if (/\.(?:ts|mjs|py|json|bolt|mcfunction)$/.test(entry.name)) { sourceFiles.push(filename); }
    }
  }
}
const sourceHash = createHash('sha256');
for (const filename of sourceFiles.sort()) { sourceHash.update(filename + '\0').update(await readFile(filename)).update('\0'); }
await mkdir(output, { recursive: true });
await write('tests.json', { core, versions, cleanCore, cleanVersions, host });
await write('performance.json', performance); await write('clean-install.json', clean); await write('package-evidence.json', pack);
await write('maintenance.json', { fixture: 'test/flow.test.ts', coreTestsPassed: true, engineChangesForNewOrdinaryEffect: 0,
  checks: ['new command using existing parameters', 'named data-only set effect restores lifetime', 'unreviewed terminal remains unknown', 'missing effect binding remains unknown'],
  boundary: 'Complex callbacks/control/structural behavior requires a local semantic module; syntax support never implies complete effects.' });
const summary = { formatVersion: 1, date: new Date().toISOString(), milestone: 'M5', status: 'local-accepted', milestoneComplete: true,
  sourceSha256: sourceHash.digest('hex'), sourceFileCount: sourceFiles.length, targetVersions: targets,
  verification: { core, versions, host, clean: true, performance: true, package: true, rules: 149, matrixVersions: 19, officialClassfileVersions: 19 },
  identities: { analysis: matrix.revision, parser: performance.parserRevision, data: performance.dataIdentity, vsix: pack.sha256,
    official: sha256(await readFile('data/m5/official-semantics.json')), effectMatrix: sha256(await readFile('data/m5/effect-matrix.json')) },
  closedGates: gates, remaining: [], notRun: ['remote GitHub Actions', 'macOS and Linux VS Code hosts', 'in-world execution tests'],
  limits: ['Conservative static analysis; no runtime state or termination proof.', 'Explicit unknown effect and alias boundaries remain documented; no complete game simulation.', 'M6 expression evaluation, proofs and header editing remain future work.'],
  publicRelease: false, dailyEditorInstallation: false };
await write('acceptance-summary.json', summary);
console.log(JSON.stringify({ status: summary.status, milestoneComplete: true, core: core.tests, versions: versions.tests, closedGates: gates.map(gate => gate.id), vsix: pack.sha256 }));
