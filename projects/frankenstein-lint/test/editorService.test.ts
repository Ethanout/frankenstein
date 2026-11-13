import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LanguageService } from '../src/service/languageService.js';
import { ownedBackend } from '../src/parser/backend.js';
import { VersionGrammarLoader } from '../src/hosts/node/versionGrammar.js';
import { VersionStore } from '../src/hosts/node/versionStore.js';
import { fileURLToPath } from 'node:url';
import { SourceMap } from '../src/model/source.js';

const root = 'file:///editor';
const uri = root + '/data/demo/function/test/run.mcfunction';
const loaded = await new VersionGrammarLoader(new VersionStore(fileURLToPath(new URL('../../data/version-data/m2-builtin', import.meta.url)))).load('1.21.4');
if (!loaded.grammar) { throw Error(loaded.reason); }
const grammar = loaded.grammar;
const settings = { [root]: { grammar, forceStyle: true, enabled: true, dataIdentity: 'test-catalog' } };

test('editor and analysis share relative fragment parses; source edits remain exact across CRLF and emoji', () => {
  const calls: string[] = [];
  const service = new LanguageService({ ...ownedBackend, parseCommand(text, grammar, checkpoint) {
    calls.push(text); return ownedBackend.parseCommand(text, grammar, checkpoint);
  } });
  const text = '# 中文😀\r\nexecute run \\\r\n  say hello😀\r\nsay after';
  service.update({ kind: 'update', id: 1, sessionId: 'a', contextRevision: 7, files: [{ uri, text, version: 1 }], deleted: [], settings });
  assert.equal(service.getSemanticTokens(uri)!.tokens.filter(t => t.kind === 'keyword').length, 4);
  const before = calls.length;
  service.analyze();
  assert.equal(calls.length, before, 'analysis must reuse parses populated by highlighting');
  const model = service.getDocument(uri)!;
  assert.equal(model.fragments[0]!.text, 'execute run say hello😀');
  const mapping = new SourceMap(model.fragments[0]!.map);
  assert.deepEqual(mapping.locations({ start: 12, end: 15 }).map(l => text.slice(l.range.start, l.range.end)), ['say']);
  const hover = service.getHover(uri, text.indexOf('hello'))!;
  assert(hover.entries.some(entry => text.slice(entry.range.start, entry.range.end) === 'hello😀'));
  const completions = service.getCompletions(uri, text.indexOf('say hello') + 2)!;
  assert(completions.items.some(item => item.text === 'say' && text.slice(item.range.start, item.range.end) === 'say'));
  assert.equal(completions.contextRevision, 7); assert.equal(completions.version, 1);
  service.dispose();
});

test('queries do not restore stale contexts, analyze other files, or parse after cancellation', () => {
  let count = 0;
  const service = new LanguageService({ ...ownedBackend, parseCommand(...args) { count++; return ownedBackend.parseCommand(...args); } });
  const text = 'give @s minecraft:sto';
  service.update({ kind: 'update', id: 1, sessionId: 'a', contextRevision: 1, settings,
    files: [{ uri, text, version: 2 }, { uri: root + '/other.mcfunction', text: 'say untouched', version: 1 }], deleted: [] });
  const request = { kind: 'completion' as const, id: 2, sessionId: 'a', uri, version: 2, contextRevision: 1, offset: text.length };
  const result = service.query(request).result;
  assert(result && 'items' in result && result.items.some(item => item.text === 'minecraft:stone'));
  assert.equal(service.getReport(root + '/other.mcfunction'), undefined);
  const current = count;
  const cancellation = new SharedArrayBuffer(4); Atomics.store(new Int32Array(cancellation), 0, 1);
  assert(service.query({ ...request, id: 3, cancellation }).stale);
  assert.equal(count, current);
  service.update({ kind: 'update', id: 4, sessionId: 'a', contextRevision: 2,
    settings: { [root]: { ...settings[root], grammar: undefined } }, files: [], deleted: [] });
  assert(service.query(request).stale);
  service.update({ kind: 'update', id: 5, sessionId: 'a', contextRevision: 1, settings, files: [], deleted: [] });
  assert.equal(service.getCompletions(uri, text.length)?.items.length, 0);
  assert.equal(count, current);
  service.dispose();
});

test('one broken logical command does not absorb subsequent independent commands', () => {
  const service = new LanguageService(ownedBackend);
  const text = 'data modify storage demo:temp path set value {unclosed: [\r\nscoreboard players set #a demo 1';
  service.updateDocuments([{ uri, text, version: 1 }]); service.setProjectContext(settings);
  const result = service.analyze();
  assert(result.reports[0]!.findings.some(f => f.code === 'MC_SYNTAX'));
  assert(service.getDocument(uri)!.program.events.some(event => event.kind === 'score' && event.name === '#a'));
  service.dispose();
});

test('unchanged query synchronization retains reports; reordered updates cannot delete current documents', () => {
  const service = new LanguageService(ownedBackend);
  const file = { uri, text: '  scoreboard players set #a demo nope  ', version: 3 };
  service.update({ kind: 'update', id: 10, sessionId: 'a', contextRevision: 1, files: [file], deleted: [], settings });
  service.analyze();
  const report = service.getReport(uri);
  assert(report?.findings.some(finding => finding.code === 'MC_SYNTAX' && finding.range.start > 2));
  service.update({ kind: 'update', id: 12, sessionId: 'a', contextRevision: 1, files: [file], deleted: [] });
  assert.equal(service.getReport(uri), report);
  service.update({ kind: 'update', id: 11, sessionId: 'a', contextRevision: 1, files: [], deleted: [uri] });
  assert.equal(service.getReport(uri), report);
  const outdated = service.request({ id: 9, sessionId: 'a', contextRevision: 1, reset: true, files: [], deleted: [uri], settings });
  assert(outdated.stale);
  assert.equal(service.getReport(uri), report);
  service.updateDocuments([{ ...file, text: '  scoreboard players set #a demo 1  ', version: 4 }]);
  service.analyze();
  assert(!service.getReport(uri)!.findings.some(finding => finding.code === 'MC_SYNTAX'));
  assert(service.getDocument(uri)!.program.events.some(event => event.kind === 'score' && event.name === '#a'));
  service.dispose();
});
