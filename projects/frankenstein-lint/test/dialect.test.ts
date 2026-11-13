import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { parseBolt } from '../src/dialect/bolt.js';
import { parseBeetPython } from '../src/dialect/python.js';
import { ownedBackend } from '../src/parser/backend.js';
import { LanguageService } from '../src/service/languageService.js';
import { VersionGrammarLoader } from '../src/hosts/node/versionGrammar.js';
import { VersionStore } from '../src/hosts/node/versionStore.js';
import evidence from '../data/dialect/upstream-evidence.json' with { type: 'json' };

const loaded = await new VersionGrammarLoader(new VersionStore(fileURLToPath(new URL('../../data/version-data/m3-builtin', import.meta.url)))).load('1.21.11');
if (!loaded.grammar) { throw Error(loaded.reason); }
const grammar = loaded.grammar;
const uri = 'file:///dialect/data/demo/module/example.bolt';
const file = (text: string) => ({ uri, text, version: 1 });

test('Bolt static frontend preserves loops, nested commands and symbols without executing source', () => {
  const text = '# 中文😀\r\ndef step(count):\r\n    for i in range(count):\r\n        say hello\r\nstep(3)\r\n';
  const parsed = parseBolt(file(text), grammar, ownedBackend);
  assert.deepEqual(parsed.findings, []);
  assert.equal(parsed.commands.filter(command => command.kind === 'command').length, 1); assert.equal(parsed.commands[0]!.text, 'say hello');
  assert(parsed.commands[0]!.conditional);
  const symbol = parsed.symbols.find(symbol => symbol.name === 'step')!;
  assert.equal(symbol.references.length, 1);
  assert.equal(text.slice(symbol.references[0]!.start, symbol.references[0]!.end), 'step');
  assert(parsed.coverage.some(gap => gap.stage === 'effects'));
});

test('Bolt execute blocks compose command prefixes and retain exact child edit locations', () => {
  const text = 'execute as @s:\n    say hello\nsay after';
  const parsed = parseBolt(file(text), grammar, ownedBackend);
  const command = parsed.commands.find(command => command.text === 'execute as @s run say hello')!;
  assert(command);
  const start = command.text.indexOf('hello');
  const source = command.map.editable({ start, end: start + 5 })!;
  assert.equal(text.slice(source.range.start, source.range.end), 'hello');
  assert.equal(parsed.commands.at(-1)!.text, 'say after');
});

test('Bolt editing services use the same static parse and publish original UTF-16 ranges', () => {
  const text = '# 中文😀\r\nfor i in range(3):\r\n    give @s minecraft:sto\r\nsay after';
  const service = new LanguageService(ownedBackend);
  service.updateDocuments([file(text)]); service.setProjectContext({ 'file:///dialect': { grammar, forceStyle: false, enabled: true } });
  const completion = service.getCompletions(uri, text.indexOf('minecraft:sto') + 'minecraft:sto'.length)!;
  assert(completion.items.some(item => item.text === 'minecraft:stone' && text.slice(item.range.start, item.range.end) === 'minecraft:sto'));
  assert(service.getSemanticTokens(uri)!.tokens.some(token => text.slice(token.range.start, token.range.end) === 'give'));
  service.analyze();
  assert(!service.getReport(uri)!.findings.some(finding => finding.messageData?.key === 'rule.boltUnchecked'));
  assert(service.getDocument(uri)!.program.events.every(event => event.kind === 'unknown'));
  service.dispose();
});

test('Python Function literal extraction decodes escapes, tracks aliases and avoids ordinary strings', () => {
  const text = 'from beet import Function as Fn\nmessage = "not a command"\nf = Fn(["say 中文😀", "say sec\\u006fnd\\nsay third"])\nf.append("say last")\n';
  const document = parseBeetPython({ ...file(text), uri: 'file:///dialect/generator.py' });
  assert.deepEqual(document.commands.map(command => command.text), ['say 中文😀', 'say second', 'say third', 'say last']);
  assert(document.commands[0]!.map.editable({ start: 4, end: 8 }));
  assert.equal(document.commands[1]!.map.editable({ start: 0, end: 10 }), undefined);
});

test('Python dynamic interpolation remains a real hole and user code stays unevaluated', () => {
  const text = 'from beet import Function\nf = Function([f"say {dangerous()}"])\n';
  const document = parseBeetPython({ ...file(text), uri: 'file:///dialect/generator.py' });
  assert.equal(document.commands.length, 1); assert(document.commands[0]!.holes.length);
  assert(document.commands[0]!.text.includes('dangerous()'));
});

test('unfinished Bolt expression does not consume a subsequent independent command', () => {
  const parsed = parseBolt(file('value = (1 +\nsay after\n'), grammar, ownedBackend);
  assert(parsed.findings.length); assert.equal(parsed.commands.filter(command => command.kind === 'command').at(-1)!.text, 'say after');
});

test('Bolt partial roots and trailing whitespace retain command completions', () => {
  for (const [text, expected] of [['giv', 'give'], ['give ', '@s'], ['    ', 'give']]) {
    const service = new LanguageService(ownedBackend);
    try {
      service.updateDocuments([file(text!)]); service.setProjectContext({ 'file:///dialect': { grammar, forceStyle: false, enabled: true } });
      assert(service.getCompletions(uri, text!.length)?.items.some(item => item.text === expected), `${text}: ${expected}`);
    } finally { service.dispose(); }
  }
});

test('Python interpolation checks its static prefix but never classifies or edits the dynamic suffix', () => {
  const text = 'from beet import Function\nf = Function(f"give @s {item} 999")';
  const py = { ...file(text), uri: 'file:///dialect/generator.py' }; const service = new LanguageService(ownedBackend);
  try {
    service.updateDocuments([py]); service.setProjectContext({ 'file:///dialect': { grammar, forceStyle: false, enabled: true } });
    const document = parseBeetPython(py); const hole = document.commands[0]!.holes[0]!;
    assert.equal(document.commands[0]!.text.slice(0, hole.range.start), 'give @s ');
    assert.equal(text.slice(hole.source.start, hole.source.end), '{item}');
    const tokens = service.getSemanticTokens(py.uri)!.tokens;
    assert(tokens.some(token => text.slice(token.range.start, token.range.end) === 'give'));
    assert(!tokens.some(token => text.slice(token.range.start, token.range.end) === '999'));
    assert.equal(service.getCompletions(py.uri, text.indexOf('999') + 2)?.items.length, 0);
    service.analyze();
    assert(service.getReport(py.uri)?.coverage.some(gap => gap.code === 'DYNAMIC_MACRO'));
  } finally { service.dispose(); }
});

test('Beet Python extraction respects function-local shadowing, aliases and literal constants', () => {
  const text = [
    'from beet import Function as Fn', 'import beet as b', 'HELLO = "say " + "hello"',
    'f = Fn([HELLO])', 'alias = f', 'alias.lines.append("say alias")',
    'def shadow(Fn):', '    f = Fn("not a command")',
    'def local():', '    Fn("also not a command")', '    Fn = custom',
    'def generate():', '    f = b.Function("say local")', '    f.lines.extend(["say more"])',
    'Fn = custom', 'Fn("not Beet")', 'message = "ordinary string"',
  ].join('\n');
  const document = parseBeetPython({ ...file(text), uri: 'file:///dialect/generator.py' });
  assert.deepEqual(document.commands.map(command => command.text), ['say hello', 'say alias', 'say local', 'say more']);
});

test('conditional imports and constructors never leak their identity into later Python statements', () => {
  const text = 'if enabled:\n    from beet import Function\n    f = Function("say branch")\nf = Function("unknown constructor")';
  assert.deepEqual(parseBeetPython({ ...file(text), uri: 'file:///dialect/generator.py' }).commands.map(command => command.text), ['say branch']);
});

test('bolt-expressions source alternatives use command argument definitions and preserve runtime holes', () => {
  const text = 'score = None\nscoreboard players set var score 1';
  const service = new LanguageService(ownedBackend);
  try {
    service.updateDocuments([{ ...file(text), dialectExtensions: ['bolt-expressions'] }]); service.setProjectContext({ 'file:///dialect': { grammar, enabled: true, forceStyle: false } });
    service.analyze();
    const report = service.getReport(uri)!;
    assert(!report.findings.some(finding => finding.code === 'MC_SYNTAX'), JSON.stringify(report.findings));
    assert(report.coverage.some(gap => gap.code === 'DYNAMIC_MACRO'));
    assert(service.getSemanticTokens(uri)!.tokens.some(token => text.slice(token.range.start, token.range.end) === 'var'));
    assert.equal(service.getCompletions(uri, text.length)?.complete, false);
  } finally { service.dispose(); }
});

test('owned frontend matches accepted historical upstream fixtures and preserves all interpolation ranges', () => {
  assert.equal(evidence.results.length, 3);
  for (const environment of evidence.results) {
    for (const fixture of environment.cases) {
      assert(fixture.pass, `${environment.packages.bolt}: ${fixture.id}`);
      const parsed = parseBolt(file(fixture.source), grammar, ownedBackend);
      if (fixture.rejected) { assert(parsed.findings.length, fixture.id); continue; }
      assert.deepEqual(parsed.findings, [], fixture.id);
      for (const interpolation of fixture.interpolations ?? []) {
        assert(parsed.commands.some(command => command.holes.some(hole => hole.source.start === interpolation.start && hole.source.end === interpolation.end)),
          `${fixture.id}: ${JSON.stringify(interpolation)}`);
      }
    }
  }
});

test('Python constant reuse is navigable but cannot authorize a replacement at another use site', () => {
  const text = 'from beet import Function\nline = "give @s minecraft:sto"\nf = Function(line)\ng = Function(line)';
  const document = parseBeetPython({ ...file(text), uri: 'file:///dialect/generator.py' });
  assert.equal(document.commands.length, 2);
  assert(document.commands.every(command => !command.map.editable({ start: 8, end: 21 })));
});

test('Python mutable aliases become unknown after mutation or escape to user code', () => {
  for (const mutate of ['alias.append("not a command")', 'mutate(alias)', 'alias[0] = "not a command"']) {
    const text = 'from beet import Function\nlines = ["say stale"]\nalias = lines\n' + mutate + '\nf = Function(lines)';
    const document = parseBeetPython({ ...file(text), uri: 'file:///dialect/generator.py' });
    assert.equal(document.commands.length, 0, mutate);
    assert(document.coverage.some(gap => gap.stage === 'syntax'), mutate);
  }
});

test('opaque Python calls invalidate captured mutable constants; nested Function constructors remain inspectable', () => {
  const text = 'from beet import Function\nlines = ["say stale"]\nmutate_globals()\nf = Function(lines)\ng = wrap(Function("say nested"))';
  const document = parseBeetPython({ ...file(text), uri: 'file:///dialect/generator.py' });
  assert.deepEqual(document.commands.map(command => command.text), ['say nested']);
  assert(document.coverage.some(gap => gap.stage === 'syntax'));
});

test('Function append and prepend are supported while list extend requires the lines member', () => {
  const text = 'from beet import Function\nf = Function("say first")\nf.append("say next")\nf.prepend("say before")\nf.lines.extend(["say more"])\nf.extend(["say invalid"])';
  assert.deepEqual(parseBeetPython({ ...file(text), uri: 'file:///dialect/generator.py' }).commands.map(command => command.text), ['say first', 'say next', 'say before', 'say more']);
});

test('declarative Bolt macro arguments reuse the command parser and imported macro calls remain explicit boundaries', () => {
  const text = 'macro count amount=brigadier:integer{"min":0}:\n    say amount\ncount 3\ncount -1\nfrom demo:library import external\nexternal 3';
  const service = new LanguageService(ownedBackend);
  try {
    service.updateDocuments([file(text)]); service.setProjectContext({ 'file:///dialect': { grammar, enabled: true, forceStyle: false } });
    service.analyze(); const report = service.getReport(uri)!;
    assert(report.findings.some(finding => finding.code === 'MC_SYNTAX' && finding.range.start >= text.indexOf('count -1')));
    assert(!report.findings.some(finding => finding.code === 'DIALECT_SYNTAX'));
    assert(report.coverage.some(gap => gap.stage === 'project'));
    assert(service.getSemanticTokens(uri)?.tokens.some(token => text.slice(token.range.start, token.range.end) === 'count'));
  } finally { service.dispose(); }
});

test('deep Python constant expressions stop at the analysis budget without a stack overflow', () => {
  const text = 'from beet import Function\nf = Function(' + '('.repeat(300) + '"say hello"' + ')'.repeat(300) + ')';
  const document = parseBeetPython({ ...file(text), uri: 'file:///dialect/generator.py' });
  assert(document.coverage.some(gap => gap.reason.includes('budget')));
});

test('a missing target leaves Bolt command syntax unchecked instead of diagnosing it as Python', () => {
  const text = 'give @s minecraft:stone\nvalue = 1 + 2'; const service = new LanguageService(ownedBackend);
  try {
    service.updateDocuments([file(text)]); service.setProjectContext({ 'file:///dialect': { enabled: true, forceStyle: false } }); service.analyze();
    assert(!service.getReport(uri)?.findings.some(finding => finding.code === 'DIALECT_SYNTAX'));
    assert(service.getReport(uri)?.coverage.some(gap => gap.code === 'NO_VERSION'));
  } finally { service.dispose(); }
});

test('Python formatted strings decode literal braces without inventing a dynamic value', () => {
  const text = 'from beet import Function\nf = Function(f\'say {{"text":"hello"}}\')\ng = Function(f"")';
  const document = parseBeetPython({ ...file(text), uri: 'file:///dialect/generator.py' });
  assert.equal(document.commands[0]?.text, 'say {"text":"hello"}');
  assert.equal(document.commands[0]?.holes.length, 0);
  assert(document.commands.at(-1)?.map.editable({ start: 0, end: 0 }));
});

test('a known Bolt name inside a vanilla message or resource path is not a whole-argument interpolation', () => {
  const parsed = parseBolt(file('value = "dynamic"\nsay hello value\nfunction demo:folder/value'), grammar, ownedBackend);
  assert(parsed.commands.every(command => command.holes.length === 0));
});

test('execute block headers retain parameter completions and Hover without treating the body as missing source', () => {
  const text = 'execute as @s:\n    say hello'; const service = new LanguageService(ownedBackend);
  try {
    service.updateDocuments([file(text)]); service.setProjectContext({ 'file:///dialect': { grammar, enabled: true, forceStyle: false } });
    assert(service.getCompletions(uri, text.indexOf('@s') + 1)?.items.some(item => item.text === '@s'));
    assert(service.getHover(uri, text.indexOf('@s'))?.entries.length);
    service.analyze(); assert(!service.getReport(uri)?.findings.some(finding => finding.code === 'MC_SYNTAX'));
    const tokens = service.getSemanticTokens(uri)!.tokens.map(token => `${token.range.start}:${token.range.end}`);
    assert.equal(new Set(tokens).size, tokens.length);
  } finally { service.dispose(); }
});
