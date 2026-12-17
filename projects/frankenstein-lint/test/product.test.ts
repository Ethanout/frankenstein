import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { LanguageService } from '../src/service/languageService.js';
import { ownedBackend } from '../src/parser/backend.js';
import { WorkerClient } from '../src/editor/workerClient.js';
import { VersionStore } from '../src/hosts/node/versionStore.js';
import { VersionGrammarLoader } from '../src/hosts/node/versionGrammar.js';
import { commandSignatures } from '../src/parser/signatures.js';
import AjvDraft04 from 'ajv-draft-04';
import addFormats from 'ajv-formats';
import sarifSchema from './fixtures/sarif-schema.json' with { type: 'json' };
import { sarifResult } from '../src/cli/sarif.js';
import type { CheckResult } from '../src/cli/check.js';
import type { CommandGrammar } from '../src/model/commands.js';

const root = 'file:///product'; const uri = root + '/data/demo/function/test/a.mcfunction';
const storePath = fileURLToPath(new URL('../../data/version-data/m3-builtin', import.meta.url));
const store = new VersionStore(storePath); const loader = new VersionGrammarLoader(store);
const loaded = await loader.load('1.21.4'); assert(loaded.grammar); const grammar = loaded.grammar;
const settings = { [root]: { grammar, enabled: true, forceStyle: false, dataIdentity: loaded.dataIdentity } };
const ajv = new AjvDraft04.default({ strict: false }); addFormats.default(ajv); const validSarif = ajv.compile(sarifSchema);
const assertSarif = (value: unknown) => assert(validSarif(JSON.parse(JSON.stringify(value))), JSON.stringify(validSarif.errors));

test('all 19 exact versions supply command parameter signatures, nested commands and constraints', async () => {
  const service = new LanguageService(ownedBackend);
  try {
    for (const version of Object.keys((await store.index()).versions)) {
      const target = await loader.load(version); assert(target.grammar);
      service.setProjectContext({ [root]: { ...settings[root], grammar: target.grammar } });
      for (const text of ['give @s ', 'execute run give @s ', 'scoreboard players set #x demo ', 'say hello ']) {
        service.updateDocuments([{ uri, version: 1, text }]);
        const result = service.getSignatureHelp(uri, text.length)!;
        assert(result.signatures.length, `${version}: ${text}`);
        assert(result.signatures.every(signature => signature.documentation.includes(version)));
        const first = result.signatures[0]!; const parameter = first.parameters[first.activeParameter!];
        assert(parameter, `${text}: ${JSON.stringify(result)}`);
        assert(first.label.slice(...parameter.label).startsWith('<'));
        if (text.includes('set')) { assert(parameter.documentation.includes('brigadier:integer') || /整数|Integer/.test(parameter.documentation)); }
      }
    }
  } finally { service.dispose(); }
});

test('signature mappings cover CRLF, usage, Bolt and Beet Python; ordinary prose and Python have no signatures', () => {
  const service = new LanguageService(ownedBackend); service.setProjectContext(settings);
  try {
    for (const [filename, text, needle] of [
      ['a.mcfunction', '# 中文😀\r\nexecute run \\\r\n give @s ', 'give @s '],
      ['a.mcfunction', '#> demo:test/a\r\n# 中文😀\r\n# @usage\r\n# give @s ', 'give @s '],
      ['a.bolt', 'def demo():\n    give @s ', 'give @s '],
      ['a.py', 'from beet import Function\nf = Function("give @s ")', 'give @s '],
    ] as const) {
      const document = root + '/' + filename; service.updateDocuments([{ uri: document, text, version: 1 }]);
      const help = service.getSignatureHelp(document, text.indexOf(needle) + needle.length)!;
      assert(help.signatures.some(signature => /give <targets> <item>/.test(signature.label)), JSON.stringify(help));
    }
    const prose = '#> demo:test/a\n# 中文😀 普通说明\n# @custom 自定义内容';
    service.updateDocuments([{ uri, text: prose, version: 2 }]); assert.equal(service.getSignatureHelp(uri, prose.length)?.signatures.length, 0);
    const python = root + '/ordinary.py'; const text = 'value = "give @s "';
    service.updateDocuments([{ uri: python, text, version: 1 }]); assert.equal(service.getSignatureHelp(python, text.indexOf('"', 10))?.signatures.length, 0);
  } finally { service.dispose(); }
});

test('signature graph loops and wide branches respect budgets; unknown parsers remain partial', () => {
  const cyclic: CommandGrammar = { version: 'test', revision: '1', tree: { type: 'root', children: { loop: { type: 'literal', redirect: [] } } } };
  const parsed = ownedBackend.parseCommand('loop ', cyclic).command!;
  const bounded = commandSignatures('loop ', 5, parsed, cyclic, 'en'); assert.equal(bounded.complete, false); assert(bounded.reason);
  const wide: CommandGrammar = { version: 'test', revision: '1', tree: { type: 'root', children: { cmd: { type: 'literal', children: Object.fromEntries(Array.from({ length: 100 }, (_, i) => ['a' + i, { type: 'argument', parser: 'brigadier:integer', executable: true }])) } } } };
  const options = commandSignatures('cmd ', 4, ownedBackend.parseCommand('cmd ', wide).command!, wide, 'en');
  assert(options.signatures.length <= 32); assert.equal(options.complete, false);
  const unknown: CommandGrammar = { version: 'test', revision: '1', tree: { type: 'root', children: { cmd: { type: 'literal', children: { x: { type: 'argument', parser: 'mod:unknown', executable: true } } } } } };
  const command = ownedBackend.parseCommand('cmd value', unknown).command!;
  const help = commandSignatures('cmd value', 9, command, unknown, 'en'); assert.equal(help.complete, false);
});

test('frank expression signatures support nested calls and partial multiline headers without executing expressions', () => {
  const service = new LanguageService(ownedBackend); service.setProjectContext(settings);
  try {
    for (const [name, text, expected, active] of [
      ['a.frank', 'score(@s ', 'score(<targets> <objective>)', 1],
      ['a.frank', 'exists(storage(demo:io ', 'storage(<storage> <path>)', 1],
      ['a.mcfunction', '#> demo:test/a\r\n# @input\r\n# exists(\r\n#   score(@s ', 'score(<targets> <objective>)', 1],
      ['a.frank', 'abs(', 'abs(<number>)', 0],
    ] as const) {
      const document = root + '/' + name; service.updateDocuments([{ uri: document, text, version: 1 }]);
      const help = service.getSignatureHelp(document, text.length); assert.equal(help?.signatures[0]?.label, expected); assert.equal(help?.signatures[0]?.activeParameter, active);
    }
  } finally { service.dispose(); }
});

test('capability queries preserve unknown reasons, pending project revisions and disabled state without analyzing', () => {
  let parses = 0;
  const service = new LanguageService({ ...ownedBackend, parseCommand(...args) { parses++; return ownedBackend.parseCommand(...args); } });
  try {
    service.setProjectContext({ [root]: { enabled: true, forceStyle: false } });
    service.updateDocuments([{ uri, text: 'give @s stone', version: 1 }]);
    assert.equal(service.getCapabilities(uri)?.state, 'pending'); assert.equal(parses, 0);
    service.analyze(); const before = parses;
    const current = service.getCapabilities(uri)!; assert.equal(current.state, 'checked');
    assert(current.stages.flatMap(stage => stage.gaps).some(gap => gap.code === 'NO_VERSION' && gap.next.includes('Minecraft')));
    assert.equal(parses, before);
    service.updateDocuments([{ uri: root + '/other.mcfunction', text: 'say new', version: 1 }]);
    assert.equal(service.getCapabilities(uri)?.state, 'pending');
    service.setProjectContext({ [root]: { enabled: false, forceStyle: false } });
    assert.equal(service.getCapabilities(uri)?.state, 'disabled');
  } finally { service.dispose(); }
});

test('Worker signatures and capability state match the direct service; cancellation and switched data discard old queries', async () => {
  const worker = new WorkerClient(fileURLToPath(new URL('../worker.cjs', import.meta.url)));
  const service = new LanguageService(ownedBackend); const file = { uri, text: 'give @s ', version: 1 };
  try {
    service.updateDocuments([file]); service.setProjectContext(settings); await worker.update([file], settings);
    const help = await worker.query({ kind: 'signature', uri, version: 1, offset: file.text.length });
    assert(help && 'signatures' in help); assert.deepEqual(help.signatures, service.getSignatureHelp(uri, file.text.length)?.signatures);
    const capabilities = await worker.query({ kind: 'capabilities', uri, version: 1 }); assert(capabilities && 'stages' in capabilities);
    assert.deepEqual(capabilities.stages, service.getCapabilities(uri)?.stages);
    const abort = new AbortController(); const pending = worker.query({ kind: 'signature', uri, version: 1, offset: 1 }, abort.signal); abort.abort(); assert.equal(await pending, undefined);
    const old = worker.query({ kind: 'signature', uri, version: 1, offset: file.text.length });
    const next = worker.update([], { [root]: { ...settings[root], grammar: undefined } });
    assert.equal(await old, undefined); await next;
    const missing = await worker.query({ kind: 'signature', uri, version: 1, offset: file.text.length }); assert(missing && 'signatures' in missing && !missing.complete && missing.reason);
  } finally { service.dispose(); await worker.dispose(); }
});

test('SARIF preserves UTF-16 half-open ranges, fixes, related evidence, severity and unknown coverage', () => {
  const text = '# 中文😀\r\ntag @s add Wrong'; const start = text.indexOf('Wrong');
  const report: CheckResult = { exitCode: 2, locale: 'en', coverage: [], reports: [{ uri, version: 3, sourceText: text, context: { revision: 4, target: '1.21.4', dataIdentity: 'identity' }, hovers: [],
    findings: [{ range: { start, end: start + 5 }, code: 'N38', severity: 'information', message: 'Review', fix: { title: 'Rename', range: { start, end: start + 5 }, text: 'right' }, related: [{ uri, range: { start: 2, end: 6 }, message: '中文😀' }] }],
    coverage: [{ code: 'UNKNOWN_EFFECT', stage: 'effects', range: { start: 0, end: 0 }, affects: ['score'], reason: 'Not checked' }] }] };
  const sarif = sarifResult(report, root); const run = sarif.runs[0]!; const finding = run.results[0]!;
  assertSarif(sarif);
  assert.equal(run.columnKind, 'utf16CodeUnits'); assert.equal(finding.level, 'note');
  assert.deepEqual(finding.locations[0]!.physicalLocation.region, { startLine: 2, startColumn: 12, endLine: 2, endColumn: 17, charOffset: start, charLength: 5 });
  assert.equal(finding.locations[0]!.physicalLocation.artifactLocation.uri, 'data/demo/function/test/a.mcfunction');
  assert.equal(finding.relatedLocations?.[0]?.physicalLocation.region?.charLength, 4);
  assert.equal(finding.fixes?.[0]?.artifactChanges[0]?.replacements[0]?.insertedContent.text, 'right');
  assert.equal(run.properties.analysisComplete, false); assert.equal(run.invocations[0]?.toolExecutionNotifications[0]?.descriptor.id, 'UNKNOWN_EFFECT');
  report.reports[0]!.findings[0]!.severity = 'warning'; assert.equal(sarifResult(report, root).runs[0]!.results[0]!.level, 'warning');
});

test('real CLI JSON and SARIF agree on diagnostics, coverage and exit code; validate checks every bundled identity', async () => {
  const folder = await mkdtemp(path.join(tmpdir(), 'frank-sarif-'));
  const command = fileURLToPath(new URL('../frank.cjs', import.meta.url));
  const invoke = (args: string[]) => spawnSync(process.execPath, [command, ...args], { encoding: 'utf8' });
  try {
    await mkdir(path.join(folder, 'data/demo/function/test'), { recursive: true });
    await writeFile(path.join(folder, 'data/demo/function/test/a.mcfunction'), '# 中文😀\r\nscoreboard players set #a demo nope');
    const json = invoke(['check', folder, '--minecraft-version', '1.21.4', '--format', 'json']);
    const sarif = invoke(['check', folder, '--minecraft-version', '1.21.4', '--format', 'sarif']);
    assert.equal(sarif.status, json.status, sarif.stderr); assert.equal(sarif.status, 1);
    const source = JSON.parse(json.stdout) as CheckResult; const output = JSON.parse(sarif.stdout) as ReturnType<typeof sarifResult>;
    assertSarif(output);
    assert.deepEqual(output.runs[0]?.results.map(value => [value.ruleId, value.message.text]), source.reports.flatMap(report => report.findings.map(finding => [finding.code, finding.message])));
    const validated = invoke(['data', 'validate', '--data-dir', storePath]); assert.equal(validated.status, 0, validated.stderr);
    assert.equal(JSON.parse(validated.stdout).versions.length, 19);
    const missing = invoke(['data', 'validate', 'nonexistent', '--data-dir', storePath]); assert.equal(missing.status, 2); assert.equal(missing.stdout, '');
  } finally { await rm(folder, { recursive: true, force: true }); }
});

test('SARIF retains explicit proof failures and partial goals, including invalid proofs with no obligations', () => {
  const result: CheckResult = { reports: [], coverage: [], exitCode: 1, proofs: [{ uri, version: 1, contextRevision: 2, engine: 'test', elapsedMs: 0, paths: 0,
    status: 'invalid', reasons: ['Malformed contract'], assumptions: [], obligations: [] }] };
  const invalid = sarifResult(result, root); assertSarif(invalid);
  assert.equal(invalid.runs[0]?.results[0]?.ruleId, 'FRANK_CONTRACT');
  result.proofs![0]!.status = 'counterexample';
  result.proofs![0]!.obligations = [
    { tag: 'output', text: 'false', status: 'counterexample', range: { start: 0, end: 1 }, counterexample: { inputs: [{ name: 'x', type: 'int', value: '1' }], path: [] } },
    { tag: 'side_effect', text: 'unknown', status: 'unknown', range: { start: 2, end: 3 }, reason: 'Unsupported alias' },
  ];
  const mixed = sarifResult(result, root); assertSarif(mixed); assert(mixed.runs[0]?.results[0]?.message.text.includes('"x"'));
  assert.equal(mixed.runs[0]?.properties.analysisComplete, false); assert(mixed.runs[0]?.invocations[0]?.toolExecutionNotifications.some(item => item.message.text.includes('Unsupported alias')));
});
