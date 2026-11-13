import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';

const root = process.cwd(); const output = path.join(root, 'data/m4');
const json = async filename => JSON.parse(await readFile(filename, 'utf8'));
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const write = (name, value) => writeFile(path.join(output, name), JSON.stringify(value, null, 2) + '\n');
async function testEvidence(filename) {
  const bytes = await readFile(filename); const text = bytes.toString('utf8');
  const count = field => Number([...text.matchAll(new RegExp(`^# ${field} (\\d+)`, 'gm'))].at(-1)?.[1]);
  const result = { tests: count('tests'), pass: count('pass'), fail: count('fail'), skipped: count('skipped'), cancelled: count('cancelled'), logSha256: sha256(bytes) };
  assert(result.tests > 0 && result.pass === result.tests && result.fail === 0 && result.skipped === 0 && result.cancelled === 0, `Incomplete tests: ${filename}`);
  return result;
}

const core = await testEvidence('.local/m4/core-final.log');
const versions = await testEvidence('.local/m4/versions-final.log');
const clean = await json('.local/m4/clean-acceptance.json');
assert(clean.passed && clean.realBeetEnabled && !clean.sourceDependenciesCopied && !clean.generatedDistCopied);
const cleanCore = await testEvidence(path.join(clean.workspace, 'core.log'));
const cleanVersions = await testEvidence(path.join(clean.workspace, 'versions.log'));
assert.equal(core.tests, cleanCore.tests); assert.equal(versions.tests, cleanVersions.tests);
const hostBytes = await readFile('.local/m4/host-final.log'); const hostText = hostBytes.toString('utf8');
assert(hostText.includes('HOST TEST PASS:') && !hostText.includes('TestRunFailedError'));
const host = { platform: process.platform, vscode: /vscode-win32-x64-archive-([\d.]+)/.exec(hostText)?.[1], isolated: true, externalLanguageServices: false, explicitRealBuild: true, logSha256: sha256(hostBytes) };
const performance = await json('.local/m4/performance.json');
assert(performance.coldParsedCommands >= 10000 && performance.completionP95Ms <= 150 && performance.diagnosticP95Ms <= 500);
const pack = await json('.local/m4/package-evidence.json');
assert(pack.runtimeOnly && pack.versions.length === 19);
assert.equal(pack.sha256, sha256(await readFile('dist/frankenstein-lint.vsix')));
const compiler = await json('data/dialect/build-evidence.json');
assert.equal(compiler.bridgeSha256, sha256(await readFile('scripts/beet-build.py')));
assert.equal(compiler.adapterSha256, sha256(await readFile('src/hosts/node/beetBuild.ts')));
assert.equal(compiler.sourceMapSha256, sha256(await readFile('scripts/beet-sourcemap.py')));
assert(compiler.results.every(environment => environment.cases.every(fixture => fixture.pass)));
assert(compiler.results.filter(environment => environment.cases.some(fixture => fixture.status === 'built')).length >= 3);
const upstream = await json('data/dialect/upstream-evidence.json');
assert(upstream.results.length >= 3 && upstream.results.every(environment => environment.cases.length >= 27 && environment.cases.every(fixture => fixture.pass)));
const projects = await json('data/dialect/project-evidence.json');
assert.equal(projects.bridgeSha256, compiler.bridgeSha256);
assert.equal(projects.sourceMapSha256, compiler.sourceMapSha256);
assert(projects.results.length >= 3 && projects.results.every(result => result.pass && result.repeatMappedSegments > 0));
const projectChecks = ['static analysis does not execute project code', 'multi-file imports', 'Python custom container and wrapper', 'AST provenance',
  'exact UTF-16 and CRLF', 'multi-source navigation', 'ambiguous edit refusal', 'cached rebuild provenance', 'plugin failure and recovery'];
assert(projects.results.every(result => projectChecks.every(check => result.checks.includes(check))));

// Snapshot the implemented source and acceptance machinery without hashing this report into itself.
const files = ['package.json', 'package-lock.json', '.vscodeignore', 'tsconfig.json'];
for (const directory of ['src', 'scripts', 'test', 'tools/dialect', 'syntaxes']) {
  const pending = [directory];
  while (pending.length) {
    const parent = pending.pop();
    for (const entry of await readdir(parent, { withFileTypes: true })) {
      const filename = path.posix.join(parent, entry.name);
      if (entry.isDirectory()) { pending.push(filename); }
      else if (/\.(?:ts|mjs|py|json|bolt|mcfunction)$/.test(entry.name)) { files.push(filename); }
    }
  }
}
const sourceHash = createHash('sha256');
for (const filename of files.sort()) { sourceHash.update(filename + '\0').update(await readFile(filename)).update('\0'); }
const closedGates = [
  { id: 'M4-SYNTAX', evidence: 'data/dialect/upstream-evidence.json', detail: 'Declaration signatures, nested structured interpolation and declarative/procedural macro syntax; accepted and rejected upstream fixtures.' },
  { id: 'M4-SOURCEMAP', evidence: 'data/dialect/project-evidence.json', detail: 'AST identity and serializer provenance, exact UTF-16/CRLF ranges, approximate Python wrappers, multi-source navigation and ambiguous edit refusal.' },
  { id: 'M4-PROJECTS', evidence: 'data/dialect/project-evidence.json', detail: 'Three compiler environments with imports, macros, Python containers, static non-execution, cached rebuilds and plugin failure recovery.' },
];
await mkdir(output, { recursive: true });
await write('tests.json', { core, versions, host, cleanCore, cleanVersions });
await write('performance.json', performance); await write('package-evidence.json', pack); await write('clean-install.json', clean);
await write('maintenance.json', { fixture: 'test/dialectMaintenance.test.ts', verifiedByCoreTests: true, languages: ['bolt', 'beet-python'], engineChangesForFixture: 0,
  checks: ['new command from existing parser', 'new registry candidate', 'completion', 'Hover', 'highlighting', 'syntax', 'unknown parser remains unsupported', 'effects remain unknown'] });
const cases = compiler.results.flatMap(environment => environment.cases);
const summary = { formatVersion: 1, date: new Date().toISOString(), milestone: 'M4', status: 'local-accepted', milestoneComplete: true,
  sourceSha256: sourceHash.digest('hex'), sourceFileCount: files.length, targetVersions: pack.versions,
  verification: { core, versions, host, clean: true, performance: true, package: true, productionSpyglass: false,
    compilerEnvironments: compiler.results.length, realBuildCases: cases.filter(fixture => fixture.status === 'built').length,
    unsupportedTargetRejections: cases.filter(fixture => fixture.status === 'unsupported-target').length,
    historicalLanguageCases: upstream.results.reduce((sum, environment) => sum + environment.cases.length, 0),
    multiFileProjectEnvironments: projects.results.length, projectChecks },
  identities: { vanillaParser: performance.parserRevision, bolt: performance.boltRevision, beetPython: performance.pythonRevision, data: performance.dataIdentity, vsix: pack.sha256 },
  closedGates, remaining: [], notRun: ['remote GitHub Actions', 'macOS and Linux VS Code hosts'], publicRelease: false, dailyEditorInstallation: false };
await write('acceptance-summary.json', summary);
console.log(JSON.stringify({ status: summary.status, milestoneComplete: summary.milestoneComplete, core: core.tests, versions: versions.tests, vsix: pack.sha256, closedGates: closedGates.map(item => item.id) }));
