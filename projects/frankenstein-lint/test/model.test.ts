import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LineIndex, SourceMap, mapLines } from '../src/model/source.js';
import { commandDefinitions } from '../src/model/commands.js';
import { validateCommandGraph } from '../src/version/commandTree.js';
import { LanguageService } from '../src/service/languageService.js';
import { ownedBackend } from '../src/parser/backend.js';
import { WorkerClient } from '../src/editor/workerClient.js';
import { fileURLToPath } from 'node:url';
import { grammar } from './fixtures/grammar.js';

test('UTF-16 offsets round-trip through CRLF, emoji and empty lines', () => {
  const index = new LineIndex('中文😀\r\n\r\nnext\n');
  for (const offset of [0, 1, 2, 3, 4, 6, 8, 9, 12, 13]) {
    assert.equal(index.offset(index.position(offset)), offset);
  }
  assert.deepEqual(index.position(6), { line: 1, character: 0 });
  assert.equal(index.offset({ line: 0, character: 100 }), 4);
});

test('source maps permit only exact unique edits; extracted prefixes preserve positions', () => {
  const document = { uri: 'file:///中文.frank', text: '#   x😀\r\n#   y', version: 1, language: 'frank' };
  const extracted = mapLines(document, [{ line: 0, column: 4, text: 'x😀' }, { line: 1, column: 4, text: 'y' }]);
  assert.equal(extracted.text, 'x😀\ny');
  assert.deepEqual(extracted.map.editable({ start: 1, end: 3 }), { uri: document.uri, range: { start: 5, end: 7 } });
  assert.equal(extracted.map.editable({ start: 0, end: 5 }), undefined);
  const range = { start: 0, end: 2 };
  const ambiguous = new SourceMap([{ generated: range, precision: 'exact', sources: [
    { uri: 'file:///a', range }, { uri: 'file:///b', range },
  ] }]);
  assert.equal(ambiguous.locations(range).length, 2);
  assert.equal(ambiguous.editable(range), undefined);
  assert.throws(() => new SourceMap([{ generated: range, precision: 'exact', sources: [{ uri: 'a', range: { start: 0, end: 1 } }] }]));
  assert.throws(() => mapLines(document, [{ line: 0, column: 0, text: 'wrong' }]));
});

test('owned graph preserves root and multi-segment redirect edges without expanding cycles', () => {
  const graph = validateCommandGraph({ type: 'root', children: {
    execute: { type: 'literal', redirect: [] },
    a: { type: 'literal', children: { b: { type: 'literal', executable: true, redirect: ['a', 'b'] } } },
  } });
  assert.equal(commandDefinitions(graph).length, 4);
  assert.equal(commandDefinitions(graph)[1]?.redirect, '[]');
  assert.throws(() => validateCommandGraph({ type: 'root', children: { bad: { type: 'literal', redirect: ['missing'] } } }));
});

test('shared service and real Worker agree, reject stale revisions and clear removed reports', async () => {
  const service = new LanguageService(ownedBackend);
  const worker = new WorkerClient(fileURLToPath(new URL('../worker.cjs', import.meta.url)));
  const uri = 'file:///workspace/data/demo/function/foo/a.mcfunction';
  const request = { id: 1, reset: true, files: [{ uri, version: 2, text: '# 中文😀\r\n  scoreboard players set #a demo nope' }], deleted: [],
    settings: { 'file:///workspace': { enabled: true, forceStyle: false, grammar } } };
  try {
    const direct = service.request(request);
    const remote = await worker.analyze(request);
    assert.deepEqual(remote.reports, direct.reports);
    const syntax = direct.reports[0]!.findings.find(f => f.code === 'MC_SYNTAX');
    assert(syntax); assert.equal(syntax.range.start, request.files[0]!.text.indexOf('nope'));
    // Official numeric failure points to the argument start; recovery retains the remaining text as an error node.
    assert.equal(syntax.range.end, syntax.range.start);
    assert(service.getDocument(uri)!.fragments[0]!.command?.syntax?.nodes.some(node => node.kind === 'error'
      && service.getDocument(uri)!.fragments[0]!.text.slice(node.range.start, node.range.end) === 'nope'));
    service.updateDocuments([{ uri, version: 1, text: 'say stale' }]);
    assert.equal(service.analyze().reports[0]?.version, 2);
    service.removeDocuments([uri]); assert.equal(service.getReport(uri), undefined);
    assert.deepEqual(service.analyze().reports, []);
  } finally { service.dispose(); await worker.dispose(); }
  assert.throws(() => service.analyze(), { messageData: { key: 'ui.stopped', args: {} } });
});
test('M5 shared service and Worker agree on possible violations, evidence and level overrides', async () => {
  const service = new LanguageService(ownedBackend);
  const worker = new WorkerClient(fileURLToPath(new URL('../worker.cjs', import.meta.url)));
  const root = 'file:///lifetime'; const base = root + '/data/demo/function/foo/';
  const request = { id: 1, reset: true, files: [{ uri: base + 'a.mcfunction', version: 1, text: 'scoreboard players set #a demo 1\nexecute if entity @s run function demo:foo/b\nscoreboard players get #a demo' },
    { uri: base + 'b.mcfunction', version: 1, text: '' }], deleted: [], settings: { [root]: { enabled: true, forceStyle: true, grammar } } };
  try {
    const direct = service.request(request); const remote = await worker.analyze(request); assert.deepEqual(remote.reports, direct.reports);
    const violation = direct.reports[0]!.findings.find(finding => finding.code === 'V7')!;
    assert.equal(violation.certainty, 'possible'); assert.equal(violation.severity, 'warning'); assert(violation.related?.length);
    const override = { id: 2, files: [], deleted: [], settings: request.settings, level: 0 as const, targetUri: base + 'a.mcfunction' };
    const low = service.request(override); assert.deepEqual((await worker.analyze(override)).reports, low.reports);
    assert.equal(low.reports[0]!.findings.find(finding => finding.code === 'V7')?.severity, 'information');
  } finally { service.dispose(); await worker.dispose(); }
});

test('unknown command effects retain explicit coverage between writes and reads', () => {
  const service = new LanguageService(ownedBackend);
  const uri = 'file:///workspace/data/demo/function/foo/a.mcfunction';
  const result = service.request({ id: 1, files: [{ uri, version: 1,
    text: 'scoreboard players set #a demo 1\nrandom reset *\nscoreboard players get #a demo' }], deleted: [],
    settings: { 'file:///workspace': { forceStyle: true, enabled: true, grammar } } });
  assert(result.reports[0]!.coverage.some(g => g.code === 'UNKNOWN_EFFECT'));
  assert(!result.reports[0]!.findings.some(f => f.code === 'V7'));
  service.dispose();
});

test('unknown private callee suppresses definite invalidation; later writes recover local evidence', () => {
  const service = new LanguageService(ownedBackend);
  const root = 'file:///workspace'; const base = root + '/data/demo/function/foo/';
  const response = service.request({ id: 1, files: [
    { uri: base + 'a.mcfunction', version: 1, text: 'scoreboard players set #a demo 1\nfunction demo:foo/__helper\nscoreboard players get #a demo\nscoreboard players set #a demo 2\nfunction demo:other/run\nscoreboard players get #a demo' },
    { uri: base + '__helper.mcfunction', version: 1, text: 'execute if score #a demo matches 1 run random reset *' },
  ], deleted: [], settings: { [root]: { enabled: true, forceStyle: true, grammar } } });
  const report = response.reports.find(r => r.uri === base + 'a.mcfunction')!;
  assert.equal(report.findings.filter(f => f.code === 'V7').length, 1);
  assert(report.coverage.some(g => g.code === 'UNKNOWN_EFFECT'));
  const model = service.getDocument(report.uri)!;
  assert.equal(model.program.events.filter(e => e.kind === 'call').length, 2);
  assert.equal(model.fragments[1]?.command?.captures.at(-1)?.text, 'demo:foo/__helper');
  service.dispose();
});

test('repeated execute function conditions call before following score reads', () => {
  const service = new LanguageService(ownedBackend); const uri = 'file:///workspace/data/demo/function/foo/a.mcfunction';
  const result = service.request({ id: 1, files: [{ uri, version: 1, text: 'scoreboard players set #a demo 1\nexecute if function demo:other/run if score #a demo matches 1 if function demo:another/run run say ok' }], deleted: [],
    settings: { 'file:///workspace': { enabled: true, forceStyle: true, grammar } } });
  assert(result.reports[0]!.findings.some(f => f.code === 'V7'));
  service.dispose();
});

test('delta request keeps project configuration in the service-owned complete snapshot', () => {
  const service = new LanguageService(ownedBackend); const root = 'file:///workspace';
  const uri = root + '/data/demo/function/foo/a.mcfunction';
  const settings = { [root]: { enabled: true, forceStyle: false, grammar } };
  service.request({ id: 1, reset: true, files: [{ uri: root + '/frank.txt', text: 'import frankenstein\nversion 1.0.0', version: -1 },
    { uri, text: 'tag @s add WrongTag', version: 1 }], deleted: [], settings });
  const result = service.request({ id: 2, files: [{ uri, text: 'tag @s add WrongTag', version: 2 }], deleted: [], settings });
  assert(result.reports.find(r => r.uri === uri)!.findings.some(f => f.code === 'N3'));
  assert(result.reports.some(r => r.uri === root + '/frank.txt'));
  service.dispose();
});

test('document models retain non-function identities and map parsed logical continuation commands', () => {
  const service = new LanguageService(ownedBackend); const root = 'file:///workspace';
  const command = 'say 中文\\\r\n  继续😀';
  const files = ['readme.md', 'notes.frank', 'plugin.py', 'data/demo/loot_table/a.json'].map(name => ({ uri: root + '/' + name, text: name.endsWith('.json') ? '{}' : '', version: 1 }));
  files.push({ uri: root + '/a.mcfunction', text: command + '\r\nsay done', version: 1 });
  service.request({ id: 1, files, deleted: [], settings: { [root]: { enabled: true, forceStyle: false, grammar } } });
  for (const file of files) { assert.equal(service.getDocument(file.uri)?.source.text, file.text); }
  const model = service.getDocument(root + '/a.mcfunction')!;
  assert.equal(model.fragments.length, 2); assert.equal(model.fragments[0]!.text, 'say 中文继续😀');
  assert(!model.coverage.some(g => g.code === 'CONTINUATION'));
  assert.equal(model.fragments[0]!.command?.complete, true);
  assert.equal(model.fragments[0]!.map.length, 2);
  service.setProjectContext({ [root]: { enabled: false, forceStyle: false, grammar } });
  assert.equal(service.getDocument(files[0]!.uri), undefined);
  const disabled = service.analyze().reports;
  assert(disabled.every(r => r.findings.length === 0 && r.coverage.length === 1 && r.coverage[0]!.code === 'DISABLED'));
  service.dispose();
});

test('real Markdown extraction relocates CRLF Chinese fixes after inserted repeated lines', () => {
  const service = new LanguageService(ownedBackend); const root = 'file:///workspace'; const uri = root + '/中文.md';
  const block = '  ```frank\r\n  #> demo:foo/run\r\n  # 中文😀\r\n  # @usage /say hello\r\n  ```';
  const settings = { [root]: { enabled: true, forceStyle: true, grammar } };
  for (const [i, prefix] of ['', '重复😀\r\n重复😀\r\n'].entries()) {
    const text = prefix + block;
    const result = service.request({ id: i, files: [{ uri, text, version: i + 1 }], deleted: [], settings });
    const finding = result.reports[0]!.findings.find(f => f.code === 'D6')!;
    assert(finding?.fix); assert.equal(text.slice(finding.fix.range.start, finding.fix.range.end), '/');
    assert.equal(finding.fix.range.start, text.indexOf('/say'));
    const fixed = text.slice(0, finding.fix.range.start) + finding.fix.text + text.slice(finding.fix.range.end);
    assert(fixed.includes('# @usage say hello')); assert(fixed.includes('中文😀'));
  }
  service.dispose();
});

test('cross-file diagnostics preserve related evidence in the same document snapshot', () => {
  const service = new LanguageService(ownedBackend); const root = 'file:///workspace';
  const target = root + '/data/demo/function/foo/old.mcfunction';
  const text = '#> demo:foo/old\r\n# @deprecated 中文😀说明\r\nsay old';
  const response = service.request({ id: 1, files: [{ uri: target, version: 1, text },
    { uri: root + '/data/demo/function/foo/run.mcfunction', version: 1, text: 'function demo:foo/old' }], deleted: [],
    settings: { [root]: { enabled: true, forceStyle: true, level: 3, grammar } } });
  const related = response.reports.flatMap(r => r.findings).find(f => f.code === 'C13')!.related![0]!;
  assert.equal(related.uri, target); assert.equal(text.slice(related.range.start, related.range.end), '# @deprecated 中文😀说明');
  service.dispose();
});

test('old session requests cannot delete new documents or restore older project contexts', () => {
  const service = new LanguageService(ownedBackend); const root = 'file:///workspace'; const uri = root + '/a.mcfunction';
  const settings = { [root]: { enabled: true, forceStyle: false, grammar } };
  service.request({ id: 2, sessionId: 'current', contextRevision: 3, files: [{ uri, version: 2, text: 'say current' }], deleted: [], settings });
  const stale = service.request({ id: 1, sessionId: 'current', contextRevision: 2, reset: true, files: [], deleted: [uri], settings: {} });
  assert(stale.stale); assert.equal(service.getDocument(uri)?.source.text, 'say current');
  assert.equal(service.getReport(uri)?.context.target, grammar.version);
  assert(service.request({ id: 3, sessionId: 'current', contextRevision: 1, reset: true, files: [], deleted: [], settings: {} }).stale);
  assert.throws(() => service.request({ id: 4, sessionId: 'other', files: [], deleted: [], settings }), { messageData: { key: 'project.session', args: {} } });
  service.dispose();
});
