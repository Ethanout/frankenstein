import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile, readdir, mkdir } from 'node:fs/promises';
import path from 'node:path';

const output = 'data/m6';
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const json = async filename => JSON.parse(await readFile(filename, 'utf8'));
const write = (name, value) => writeFile(path.join(output, name), JSON.stringify(value, null, 2) + '\n');
async function tests(filename) {
  const bytes = await readFile(filename); const text = bytes.toString('utf8');
  const count = name => Number([...text.matchAll(new RegExp(`^# ${name} (\\d+)`, 'gm'))].at(-1)?.[1]);
  const result = { tests: count('tests'), pass: count('pass'), fail: count('fail'), skipped: count('skipped'), cancelled: count('cancelled'), logSha256: sha256(bytes) };
  assert(result.tests > 0 && result.tests === result.pass && result.fail === 0 && result.skipped === 0 && result.cancelled === 0, 'Incomplete tests: ' + filename); return result;
}

const core = await tests('.local/m6/core-tests.log'); const versions = await tests('.local/m6/versions-tests.log');
const clean = await json('.local/m6/clean-acceptance.json');
assert(clean.passed && clean.realBeetEnabled && !clean.sourceDependenciesCopied && !clean.generatedDistCopied);
const cleanCore = await tests(path.join(clean.workspace, 'core.log')); const cleanVersions = await tests(path.join(clean.workspace, 'versions.log'));
assert.equal(core.tests, cleanCore.tests); assert.equal(versions.tests, cleanVersions.tests);
const hostBytes = await readFile('.local/m6/host.log'); const hostText = hostBytes.toString('utf8');
assert(hostText.includes('M6 HOST PASS:') && hostText.includes('HOST TEST PASS:') && !hostText.includes('TestRunFailedError'));
const host = { platform: process.platform, vscode: '1.146.0', isolated: true, externalLanguageServices: false, explicitRealBuild: true, logSha256: sha256(hostBytes) };
const performance = await json('.local/m6/performance.json');
assert(performance.functions === 10000 && performance.samples === 40 && performance.initiallyParsed === 30000);
assert(performance.completionP95Ms <= 150 && performance.diagnosticP95Ms <= 500);
const pack = await json('.local/m6/package-evidence.json');
assert(pack.runtimeOnly && pack.versions.length === 19); assert.equal(pack.sha256, sha256(await readFile('dist/frankenstein-lint.vsix')));
const official = await json('data/m6/integer-semantics.json'); const targets = await json('data/version-data/targets.json');
assert.equal(official.sourceLockSha256, sha256(await readFile('data/version-data/inputs.lock.json')));
assert.equal(official.probeSha256, sha256(await readFile('tools/version-data/IntegerSemanticsProbe.java')));
const integerPolicy = await json('src/data/integer-semantics.json'); assert.equal(integerPolicy.evidenceSha256, sha256(JSON.stringify(official)));
assert.deepEqual(official.results.map(result => result.version).sort(), [...targets].sort());
assert(official.results.every(result => result.cases === 1152 && result.result === 'matched'));
const audit = await json('.local/m6/audit.json'); assert.equal(audit.metadata.vulnerabilities.total, 0);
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
await write('performance.json', performance); await write('clean-install.json', clean); await write('package-evidence.json', pack); await write('production-audit.json', audit);
await write('maintenance.json', { tests: ['test/expressions.test.ts', 'test/contractHosts.test.ts'], engineChangesForNewReviewedSetCommand: 0,
  checks: ['existing parameter command and named set effect enters the same symbolic engine', 'missing terminal review remains unknown', 'exact-target arithmetic is gated by official evidence', 'CLI, Worker and service share outcomes'],
  boundary: 'New control or arithmetic semantics requires a local module and official evidence; missing semantics never silently inherits another target.' });
const gates = ['M6-EXPRESSIONS', 'M6-INTEGERS', 'M6-PROOF', 'M6-PYTHON', 'M6-HEADER', 'M6-INTEGRATION'];
const summary = { formatVersion: 1, date: new Date().toISOString(), milestone: 'M6', status: 'local-accepted', milestoneComplete: true,
  sourceSha256: sourceHash.digest('hex'), sourceFileCount: sourceFiles.length, targetVersions: targets,
  verification: { core, versions, host, clean: true, performance: true, package: true, rules: 149, officialIntegerVersions: 19, officialCasesPerVersion: 1152, productionAudit: 0 },
  identities: { data: performance.dataIdentity, parser: performance.parserRevision, vsix: pack.sha256, integers: sha256(await readFile('data/m6/integer-semantics.json')) },
  closedGates: gates, remaining: [], notRun: ['remote GitHub Actions', 'macOS and Linux VS Code hosts', 'M7 theme and high-contrast visual acceptance', 'in-world execution and Fabric state capture'],
  limits: ['Finite partial correctness under reported input existence/type/context assumptions; no termination or game-state proof.', 'Dynamic contexts, function tag callbacks, complex NBT aliases and unsupported conversions remain explicit unknowns.', 'Python is explicit concrete checking in a disposable user-permission process, not a sandbox or symbolic proof.'],
  publicRelease: false, dailyEditorInstallation: false };
await write('acceptance-summary.json', summary);
console.log(JSON.stringify({ status: summary.status, core: core.tests, versions: versions.tests, officialVersions: 19, closedGates: gates, vsix: pack.sha256 }));
