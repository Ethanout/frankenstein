import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile, readdir, mkdir } from 'node:fs/promises';
import path from 'node:path';

const directory = 'data/m7';
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const json = async filename => JSON.parse(await readFile(filename, 'utf8'));
const write = (name, value) => writeFile(path.join(directory, name), JSON.stringify(value, null, 2) + '\n');
async function tests(filename) {
  const bytes = await readFile(filename); const text = bytes.toString('utf8');
  const count = name => Number([...text.matchAll(new RegExp(`^(?:# |ℹ )${name} (\\d+)`, 'gm'))].at(-1)?.[1]);
  const result = { tests: count('tests'), pass: count('pass'), fail: count('fail'), skipped: count('skipped'), cancelled: count('cancelled'), logSha256: sha256(bytes) };
  assert(['tests', 'pass', 'fail', 'skipped', 'cancelled'].every(name => Number.isInteger(result[name])), 'Missing test counters: ' + filename);
  assert(result.tests > 0 && result.tests === result.pass && !result.fail && !result.skipped && !result.cancelled, 'Incomplete test run: ' + filename);
  return result;
}
const core = await tests('.local/m7/core.log'); const versions = await tests('.local/m7/versions.log');
const clean = await json('.local/m7/clean-acceptance.json');
assert(clean.passed && clean.realBeetEnabled && !clean.sourceDependenciesCopied && !clean.generatedDistCopied);
const cleanCore = await tests(path.join(clean.workspace, 'core.log')); const cleanVersions = await tests(path.join(clean.workspace, 'versions.log'));
assert.equal(core.tests, cleanCore.tests); assert.equal(versions.tests, cleanVersions.tests);
const hostLog = await readFile('.local/m7/host.log'); const hostText = hostLog.toString('utf8');
assert(hostText.includes('M7 HOST PASS:') && hostText.includes('HOST TEST PASS:') && !hostText.includes('TestRunFailedError'));
const host = { platform: process.platform, vscode: '1.146.0', isolatedSavedWorkspace: true, externalLanguageServices: false,
  automatedThemes: ['dark', 'light', 'high-contrast-dark', 'high-contrast-light'], userColorOverrides: true, semanticToggle: true,
  multipleRoots: true, visualManualReview: false, logSha256: sha256(hostLog) };
const performance = await json('.local/m7/performance.json');
const firstPerformance = await json('.local/m7/performance-attempt1.json');
assert(performance.functions === 10000 && performance.samples === 40 && performance.initiallyParsed === 30000);
assert(performance.completionP95Ms <= 150 && performance.signatureP95Ms <= 150 && performance.diagnosticP95Ms <= 500);
const pack = await json('.local/m7/package-evidence.json'); assert(pack.runtimeOnly && pack.versions.length === 19);
assert.equal(pack.sha256, sha256(await readFile('dist/frankenstein-lint.vsix')));
const productionAudit = await json('.local/m7/production-audit.json'); assert.equal(productionAudit.metadata.vulnerabilities.total, 0);
const developmentAudit = await json('.local/m7/development-audit.json');
const schema = await json('test/fixtures/sarif-schema.provenance.json'); assert.equal(schema.sha256, sha256(await readFile('test/fixtures/sarif-schema.json')));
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
await mkdir(directory, { recursive: true });
await write('tests.json', { core, versions, cleanCore, cleanVersions, host, sarifSchema: schema });
await write('performance.json', performance); await write('clean-install.json', clean); await write('package-evidence.json', pack);
await write('performance-trials.json', { beforeOptimization: firstPerformance, accepted: performance,
  changes: ['reuse source line indexes for immutable document snapshots', 'cache empty embedded-structure results by parsed command, exact text and grammar identity'],
  analysisScopeReduced: false, samplesDiscarded: false });
await write('dependency-audit.json', { production: productionAudit.metadata.vulnerabilities, developmentIncludingProduction: developmentAudit.metadata.vulnerabilities,
  developmentOnlyAffectedPackages: Object.keys(developmentAudit.vulnerabilities), productionLogSha256: sha256(await readFile('.local/m7/production-audit.json')), developmentLogSha256: sha256(await readFile('.local/m7/development-audit.json')) });
const targets = await json('data/version-data/targets.json');
const summary = { formatVersion: 1, date: new Date().toISOString(), milestone: 'M7', status: 'local-candidate-public-gates-pending', milestoneComplete: false,
  sourceSha256: sourceHash.digest('hex'), sourceFileCount: sourceFiles.length, targetVersions: targets,
  verification: { core, versions, host, clean: true, performance: true, package: true, productionAudit: 0, rules: Object.keys(await json('src/data/rules.zh-cn.json')).length },
  identities: { data: performance.dataIdentity, parser: performance.parserRevision, vsix: pack.sha256, sarifSchema: schema.sha256 },
  closedLocalGates: ['shared signatures', 'capability guidance', 'fix preview and stale rejection', 'CLI JSON/SARIF parity', 'version bundle validation', 'offline clean install', 'Windows host', 'automated theme and multi-root behavior', 'runtime licenses and VSIX'],
  remaining: ['actual macOS/Linux host and installation acceptance', 'actual three-platform GitHub Actions run', 'manual theme readability and contrast review', 'development-only dependency advisories disposition', 'explicit public release decision'],
  notRun: ['remote CI', 'macOS/Linux hosts', 'manual pixel-level theme review', 'in-world execution and Fabric capture'],
  publicRelease: false, dailyEditorInstallation: false };
await write('acceptance-summary.json', summary);
console.log(JSON.stringify({ status: summary.status, core: core.tests, versions: versions.tests, vsix: pack.sha256, remaining: summary.remaining }));
