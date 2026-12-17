import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Analyzer } from './fixtures/services.js';
import { grammar, loadTarget } from './fixtures/grammar.js';
import type { FileInput } from '../src/core/model.js';
import { parseFunction } from '../src/core/mcfunction.js';
import { ownedBackend } from '../src/parser/backend.js';
import { functionFlow } from '../src/analysis/flow.js';
import { ProjectResourceGraph } from '../src/project/resourceGraph.js';
import { LifetimeAnalyzer } from '../src/analysis/lifetimes.js';
import { parseFrankConfig } from '../src/project/config.js';
import { LanguageService } from '../src/service/languageService.js';
import targets from '../data/version-data/targets.json' with { type: 'json' };
import { validateEffects } from '../src/version/effects.js';

const root = 'file:///flow';
const fn = (id: string, text = ''): FileInput => ({ uri: `${root}/data/demo/function/${id}.mcfunction`, text, version: 1 });
const data = (path: string, value: unknown): FileInput => ({ uri: `${root}/data/demo/${path}.json`, text: JSON.stringify(value), version: 1 });
const config: FileInput = { uri: `${root}/frank.txt`, text: 'version 1.0.0\nimport frankenstein\nlevel 3\ntemp_tag re(demo\\.tmp_.*)', version: 1 };
const run = (files: FileInput[], target = grammar, analyzer = new Analyzer()) => analyzer.analyze({ id: 1, files: [config, ...files], deleted: [], reset: true,
  settings: { [root]: { enabled: true, forceStyle: false, grammar: target, resources: { packs: [{ id: 'pack', root, priority: 0, dependencies: [] }], complete: true } } } });
const findings = (files: FileInput[], target = grammar) => run(files, target).reports.flatMap(report => report.findings.map(finding => ({ ...finding, uri: report.uri })));
const v7 = (files: FileInput[]) => findings(files).filter(finding => finding.code === 'V7');

test('CFG makes skipped writes possible and literal score guards prune unreachable reads', () => {
  const results = v7([fn('foo/a', `scoreboard players set #a demo 1
function demo:foo/b
execute if entity @s run scoreboard players set #a demo 2
scoreboard players get #a demo
scoreboard players set flag demo 0
execute if score flag demo matches 1 run scoreboard players get #a demo`), fn('foo/b')]);
  assert.deepEqual(results.map(finding => [finding.line, finding.certainty, finding.severity]), [[3, 'possible', 'warning']]);
});
test('return run discards the function frame even when its nested chain has no result', () => {
  const results = v7([fn('foo/a', 'scoreboard players set #a demo 1\nfunction demo:foo/b\nreturn 1\nscoreboard players get #a demo'), fn('foo/b'),
    fn('foo/c', 'scoreboard players set #a demo 1\nfunction demo:foo/b\nreturn run execute if entity @s run say ok\nscoreboard players get #a demo'),
    fn('foo/d', 'scoreboard players set #a demo 1\nfunction demo:foo/b\nexecute if entity @s run return 1\nscoreboard players get #a demo')]);
  assert.deepEqual(results.map(finding => [finding.uri.endsWith('d.mcfunction'), finding.line]), [[true, 3]]);
});
test('execute store writes after nested call and does not pre-initialize the callee input', () => {
  const results = findings([fn('foo/a', `scoreboard players set #a demo 1
execute store result score #a demo run function demo:foo/b
scoreboard players get #a demo`), fn('foo/b', 'return run scoreboard players get #a demo')]);
  assert(results.some(finding => finding.code === 'V4' && finding.line === 1 && finding.related?.some(location => location.uri.endsWith('b.mcfunction'))));
  assert(!results.some(finding => finding.code === 'V7'));
});
test('function fallthrough does not invoke store callbacks or inherit a nested command result', () => {
  const results = findings([fn('foo/a', 'scoreboard players set #a demo 1\nexecute store result score #a demo run function demo:foo/b\nscoreboard players get #a demo'),
    fn('foo/b', 'execute store result score foo.x demo run function demo:foo/c'), fn('foo/c', 'return 7')]);
  assert(results.some(finding => finding.code === 'V7' && finding.line === 2 && finding.certainty === 'certain'));
});
test('ordinary function tags sum return callbacks and return-run tags stop at the first explicit return', () => {
  for (const [call, expected] of [['function', 5], ['return run function', 2]] as const) {
    const source = fn('foo/a', `execute store result score #result demo run function demo:foo/runner\nexecute unless score #result demo matches ${expected} run function demo:foo/b\nscoreboard players get #result demo`);
    const body = call === 'function' ? 'execute store result score foo.result demo run function #demo:foo/members\nreturn run scoreboard players get foo.result demo' : call + ' #demo:foo/members';
    const results = findings([source, fn('foo/runner', body),
      fn('foo/__first', 'return 2'), fn('foo/__second', 'return 3'), fn('foo/b'),
      data('tags/function/foo/members', { values: ['demo:foo/__first', 'demo:foo/__second'] })]);
    assert(!results.some(finding => finding.code === 'V7'), call + ': ' + JSON.stringify(results));
  }
});
test('data-only ordinary effects use shared flow transfers; missing terminal reviews remain unknown', () => {
  const tree = { ...grammar.tree, childOrder: [...grammar.tree.childOrder ?? Object.keys(grammar.tree.children), 'fixture_set'], children: { ...grammar.tree.children, fixture_set: { type: 'literal' as const, children: {
    target: { type: 'argument' as const, parser: 'minecraft:score_holder', properties: { amount: 'single' }, children: {
      objective: { type: 'argument' as const, parser: 'minecraft:objective', children: {
        score: { type: 'argument' as const, parser: 'brigadier:integer', executable: true },
      } },
    } },
  } } } };
  const effects = validateEffects({ schemaVersion: 2, reviewedNoTemporaryEffects: [], rules: [
    { path: 'fixture_set/target/objective', kind: 'score', name: '..', value: 'score', write: true, writeMode: 'set', terminal: 'fixture_set/target/objective/score' },
  ] });
  const source = [fn('foo/a', 'scoreboard players set #a demo 1\nfunction demo:foo/b\nfixture_set #a demo 2\nscoreboard players get #a demo'), fn('foo/b')];
  const known = findings(source, { ...grammar, tree, effects, effectRevision: 'fixture-1' });
  assert(!known.some(finding => finding.code === 'V7' || finding.code === 'MC_SYNTAX' || finding.coverage?.stage === 'syntax' || finding.coverage?.reasonData?.key === 'flow.commandEffects'), JSON.stringify(known));
  const unreviewed = findings(source, { ...grammar, tree, effects: { ...effects, rules: effects.rules.map(({ terminal, ...rule }) => rule) }, effectRevision: 'fixture-2' });
  assert(unreviewed.some(finding => finding.coverage?.reasonData?.key === 'flow.commandEffects'));
  const incomplete = findings(source, { ...grammar, tree, effects: { ...effects, rules: effects.rules.map(rule => ({ ...rule, value: 'missing' })) }, effectRevision: 'fixture-3' });
  assert(incomplete.some(finding => finding.coverage?.reasonData?.key === 'flow.commandEffects'));
});
test('nested calls cannot consume borrowed input before an ordinary callee defines it', () => {
  const results = findings([fn('foo/a', 'scoreboard players set #a demo 1\nfunction demo:foo/b'), fn('foo/b', 'function demo:foo/b/step'), fn('foo/b/step', 'scoreboard players get #a demo')]);
  assert(results.some(finding => finding.code === 'V4'));
  assert(!findings([fn('foo/a', 'scoreboard players set #a demo 1\nfunction demo:foo/b'), fn('foo/b', 'scoreboard players set #a demo 2\nscoreboard players get #a demo')]).some(finding => finding.code === 'V4'));
});
test('conditionally reached callee reads retain possible input violation severity', () => {
  const results = findings([fn('foo/a', 'scoreboard players set #a demo 1\nfunction demo:foo/b'),
    fn('foo/b', 'execute if entity @s run scoreboard players get #a demo')]);
  const issue = results.find(finding => finding.code === 'V4');
  assert(issue); assert.equal(issue.certainty, 'possible'); assert.equal(issue.severity, 'warning');
});
test('storage temporary inputs use informational evidence rather than the score-only V4 rule', () => {
  const results = findings([fn('foo/a', 'data modify storage demo:temp foo set value 1\nfunction demo:foo/b'), fn('foo/b', 'data get storage demo:temp foo')]);
  assert(results.some(finding => finding.code === 'LIFETIME_INPUT' && finding.severity === 'information'));
  assert(!results.some(finding => finding.code === 'V4'));
});
test('private modification needs restoration and ins stack saves preserve symbolic identity', () => {
  const unsafe = findings([fn('foo/a', 'scoreboard players set #a demo 1\nfunction demo:foo/__other\nscoreboard players get #a demo'), fn('foo/__other', 'scoreboard players set #a demo 2')]);
  assert(unsafe.some(finding => finding.code === 'LIFETIME_PRIVATE'));
  const safe = findings([fn('foo/a', 'scoreboard players set #a demo 1\nfunction demo:foo/__other\nscoreboard players get #a demo'), fn('foo/__other', `data modify storage demo:ins foo append value {}
execute store result storage demo:ins foo[-1].a int 1 run scoreboard players get #a demo
scoreboard players set #a demo 2
function demo:bar/b
execute store result score #a demo run data get storage demo:ins foo[-1].a
data remove storage demo:ins foo[-1]`), fn('bar/b')]);
  assert(!safe.some(finding => ['V4', 'V7', 'LIFETIME_PRIVATE', 'LIFETIME_STACK'].includes(finding.code)), JSON.stringify(safe));
});
test('storage child restoration does not cure sibling or parent reads', () => {
  const results = v7([fn('foo/a', `data modify storage demo:temp foo set value {a:1,b:2}
function demo:foo/b
data modify storage demo:temp foo.a set value 3
data get storage demo:temp foo.a
data get storage demo:temp foo.b
data get storage demo:temp foo`), fn('foo/b')]);
  assert.deepEqual(results.map(finding => finding.line), [4, 5]);
});
test('unknown filter and negative-index aliases report coverage without inventing restoration', () => {
  const results = findings([fn('foo/a', `data modify storage demo:temp foo set value [{a:1}]
function demo:foo/b
data modify storage demo:temp foo[{a:1}].a set value 2
data get storage demo:temp foo[0].a`), fn('foo/b')]);
  assert(results.some(finding => finding.coverage?.stage === 'effects'));
  assert(results.some(finding => finding.code === 'V7' && finding.certainty === 'possible'));
});
test('failed storage copies retain the old destination and unknown inputs do not prove restoration', () => {
  const prefix = 'data modify storage demo:temp foo set value 1\nfunction demo:foo/b\n';
  const missing = findings([fn('foo/a', 'data remove storage demo:io missing\n' + prefix
    + 'data modify storage demo:temp foo set from storage demo:io missing\ndata get storage demo:temp foo'), fn('foo/b')]);
  assert(missing.some(finding => finding.code === 'V7' && finding.line === 4 && finding.certainty === 'certain'));
  const unknown = findings([fn('foo/a', prefix
    + 'data modify storage demo:temp foo set from storage demo:io external\ndata get storage demo:temp foo'), fn('foo/b')]);
  assert(unknown.some(finding => finding.code === 'V7' && finding.line === 3 && finding.certainty === 'possible'));
  const valid = findings([fn('foo/a', prefix + 'data modify storage demo:io source set value 2\n'
    + 'data modify storage demo:temp foo set from storage demo:io source\ndata get storage demo:temp foo'), fn('foo/b')]);
  assert(!valid.some(finding => finding.code === 'V7'));
});
test('list removal and insertion cannot assign old lifetime facts to shifted or new elements', () => {
  for (const mutation of ['data remove storage demo:temp foo[0]', 'data modify storage demo:temp foo append value 3',
    'data modify storage demo:temp foo prepend value 3', 'data modify storage demo:temp foo insert 0 value 3']) {
    const results = findings([fn('foo/a', 'data modify storage demo:temp foo set value [1,2]\nfunction demo:foo/b\n'
      + mutation + '\ndata get storage demo:temp foo[0]'), fn('foo/b')]);
    assert(results.some(finding => finding.coverage?.reasonData?.key === 'flow.storageMutation'), mutation);
    assert(!results.some(finding => finding.code === 'V7' && finding.line === 3 && finding.certainty === 'certain'), mutation);
  }
});
test('function tags preserve declared execution order, replacement and missing/cyclic boundaries', () => {
  const files = [fn('foo/a', 'function #demo:foo/tag\nscoreboard players get #a demo'), fn('foo/__read', 'scoreboard players get #a demo'), fn('foo/__write', 'scoreboard players set #a demo 1'),
    data('tags/function/foo/tag', { values: ['demo:foo/__write', 'demo:foo/__read'] })];
  assert(!findings(files).some(finding => finding.code === 'V7'));
  const graph = new ProjectResourceGraph(files, grammar, ownedBackend);
  assert.deepEqual(graph.expandTag('function', 'demo:foo/tag', files[0]!.uri).ids, ['demo:foo/__write', 'demo:foo/__read']);
  const cyclic = findings([fn('foo/a', 'function #demo:foo/tag'), data('tags/function/foo/tag', { values: ['#demo:foo/tag'] })]);
  assert(cyclic.some(finding => finding.coverage?.reasonData?.key === 'flow.tagCycle'));
});
test('temporary tags allow owner intermediate cleanup, reject another private method and see early return', () => {
  const safe = findings([fn('foo/a', 'tag @s add demo.init\nfunction demo:foo/a/step'), fn('foo/a/step', 'tag @s remove demo.init')]);
  assert(!safe.some(finding => finding.code.startsWith('LIFETIME_TAG')), JSON.stringify(safe));
  const unsafe = findings([fn('foo/a', 'tag @s add demo.init\nfunction demo:foo/__cleanup'), fn('foo/__cleanup', 'tag @s remove demo.init')]);
  assert(unsafe.some(finding => finding.code === 'LIFETIME_TAG_SCOPE'));
  assert(unsafe.some(finding => finding.code === 'LIFETIME_TAG_LEAK'));
  const early = findings([fn('foo/a', 'tag @s add demo.init\nreturn 1\ntag @s remove demo.init')]);
  assert(early.some(finding => finding.code === 'LIFETIME_TAG_LEAK'));
  assert(!early.some(finding => finding.code === 'V20'));
});
test('spawned passenger tags are traced; filtered or cross-dimension removal cannot prove cleanup', () => {
  const summon = 'summon pig ~ ~ ~ {Tags:[demo.init],Passengers:[{id:"minecraft:pig",Tags:[demo.tmp_rider]}]}';
  const safe = findings([fn('foo/a', summon + '\ntag @e[tag=demo.init] remove demo.init\ntag @e[tag=demo.tmp_rider] remove demo.tmp_rider')]);
  assert(!safe.some(finding => finding.code === 'LIFETIME_TAG_LEAK'), JSON.stringify(safe));
  const unsafe = findings([fn('foo/a', summon + '\nexecute in minecraft:the_nether run tag @e remove demo.init\ntag @e[tag=demo.tmp_rider,limit=1] remove demo.tmp_rider')]);
  assert.equal(unsafe.filter(finding => finding.code === 'LIFETIME_TAG_LEAK').length, 2);
});
test('recursive components terminate with effect coverage and independent later writes recover', () => {
  const results = findings([fn('foo/a', 'function demo:foo/b\nscoreboard players set #a demo 1\nscoreboard players get #a demo'), fn('foo/b', 'function demo:foo/a')]);
  assert(results.some(finding => finding.coverage?.reasonData?.key === 'flow.recursion'));
  assert(!results.some(finding => finding.code === 'V7'));
});
test('provider reads see stale storage without becoming calls or invalidating ##', async () => {
  const target = await loadTarget('26.3');
  const results = findings([fn('foo/a', `data modify storage demo:temp foo set value 1
function demo:foo/b
scoreboard players set ##a demo 1
compute default integer demo:foo/value
scoreboard players get ##a demo`), fn('foo/b'), data('context_int_provider/foo/value', { type: 'minecraft:storage', storage: 'demo:temp', path: 'foo' })], target);
  assert.deepEqual(results.filter(finding => finding.code === 'V7').map(finding => finding.line), [3]);
});
test('provider fallback reads are possible evidence and world callbacks never count as no-ops', async () => {
  const target = await loadTarget('26.3');
  const results = findings([fn('foo/a', 'data modify storage demo:temp foo set value 1\nfunction demo:foo/b\ncompute default integer demo:foo/value'), fn('foo/b'),
    data('context_int_provider/foo/value', { type: 'minecraft:storage', storage: 'demo:io', path: 'external',
      fallback: { type: 'minecraft:storage', storage: 'demo:temp', path: 'foo' } })], target);
  assert(results.some(finding => finding.code === 'V7' && finding.certainty === 'possible'));
  assert(!results.some(finding => finding.code === 'V7' && finding.certainty === 'certain'));
  assert(findings([fn('foo/a', 'gamemode survival @s')]).some(finding => finding.coverage?.reasonData?.key === 'flow.worldCallbacks'));
});
test('schedule checks only read-before-write input and never executes the callee immediately', () => {
  const safe = findings([fn('foo/a', 'scoreboard players set #a demo 1\nschedule function demo:foo/b 1t\nscoreboard players get #a demo'), fn('foo/b', 'scoreboard players set #a demo 2\nscoreboard players get #a demo')]);
  assert(!safe.some(finding => ['V7', 'LIFETIME_TICK'].includes(finding.code)));
  assert(findings([fn('foo/a', 'scoreboard players set #a demo 1\nschedule function demo:foo/b 1t'), fn('foo/b', 'scoreboard players get #a demo')]).some(finding => finding.code === 'LIFETIME_TICK'));
});
test('call summaries exclude commands after unconditional returns', () => {
  const results = findings([fn('foo/a', 'scoreboard players set #a demo 1\nschedule function demo:foo/b 1t'),
    fn('foo/b', 'return 1\nscoreboard players get #a demo\nfunction demo:foo/b')]);
  assert(!results.some(finding => finding.code === 'LIFETIME_TICK' || finding.coverage?.reasonData?.key === 'flow.recursion'));
  const service = new LanguageService(ownedBackend);
  service.setProjectContext({ [root]: { enabled: true, forceStyle: true, grammar } });
  service.updateDocuments([fn('foo/b', 'return 1\nscoreboard players get #a demo\nfunction demo:foo/b')]); service.analyze();
  const summary = service.getDocument(fn('foo/b').uri)!.program.summary!;
  assert.equal(summary.recursive, false); assert.deepEqual(summary.reads, []); assert.deepEqual(summary.calls, []);
  service.dispose();
});
test('incremental flow caches invalidate reverse callers, tag files and version context', () => {
  const source = [fn('foo/a', 'scoreboard players set #a demo 1\nfunction demo:foo/a/step\nscoreboard players get #a demo'), fn('foo/a/step')];
  const parsed = source.map(file => ({ parsed: parseFunction(file, undefined, grammar, ownedBackend).value, config: parseFrankConfig(config.text, false).value }));
  const graph = new ProjectResourceGraph(source, grammar, ownedBackend); const analyzer = new LifetimeAnalyzer();
  assert.equal(analyzer.analyze(parsed, () => graph, 'v1').analyzedFunctions, 2);
  assert.equal(analyzer.analyze(parsed, () => graph, 'v1').analyzedFunctions, 0);
  parsed[1]!.parsed = parseFunction({ ...source[1]!, text: 'say changed' }, undefined, grammar, ownedBackend).value;
  assert.equal(analyzer.analyze(parsed, () => graph, 'v1').analyzedFunctions, 2);
  assert.equal(analyzer.analyze(parsed, () => graph, 'v2').analyzedFunctions, 2);
  assert(functionFlow(parsed[0]!.parsed).nodes.some(node => node.action?.kind === 'call'));
});
test('editing function tags invalidates summaries and caller reports without changing the caller source', () => {
  const service = new LanguageService(ownedBackend); const tagPath = 'tags/function/foo/members';
  const caller = fn('foo/a', 'scoreboard players set #a demo 1\nfunction #demo:foo/members\nscoreboard players get #a demo');
  try {
    service.setProjectContext({ [root]: { grammar, forceStyle: true, enabled: true } });
    service.updateDocuments([caller, fn('foo/__safe'), fn('foo/b'), data(tagPath, { values: ['demo:foo/__safe'] })]);
    const issues = () => service.analyze().reports.find(report => report.uri === caller.uri)!.findings;
    assert(!issues().some(finding => finding.code === 'V7'));
    service.updateDocuments([{ ...data(tagPath, { values: ['demo:foo/b'] }), version: 2 }]);
    assert(issues().some(finding => finding.code === 'V7'));
    service.updateDocuments([{ ...data(tagPath, { values: ['demo:foo/__safe'] }), version: 3 }]);
    assert(!issues().some(finding => finding.code === 'V7'));
    service.removeDocuments([data(tagPath, {}).uri]);
    const removed = service.analyze().reports.find(report => report.uri === caller.uri)!;
    assert(removed.coverage.some(gap => gap.reasonData?.key === 'flow.missingCall'));
  } finally { service.dispose(); }
});

test('execute store captures one immutable result before multiple callbacks mutate that location', () => {
  const results = findings([fn('foo/a', `scoreboard players set #a demo 7
execute store success score #a demo store result score #b demo run scoreboard players get #a demo
execute unless score #b demo matches 7 run function demo:foo/b
scoreboard players get #b demo`), fn('foo/b')]);
  assert(!results.some(finding => finding.code === 'V7'), JSON.stringify(results));
});
test('callee io outputs and explicit return results can be consumed after the call', () => {
  const results = findings([fn('foo/a', `execute store result score #a demo run function demo:foo/b
execute unless score #a demo matches 7 run function demo:foo/c
scoreboard players get #a demo
data modify storage demo:temp foo set from storage demo:io foo
data get storage demo:temp foo`), fn('foo/b', 'data modify storage demo:io foo set value 1\nreturn 7'), fn('foo/c')]);
  assert(!results.some(finding => finding.code === 'V7'), JSON.stringify(results));
});
test('score wildcard reset and objective deletion retain removed witnesses without claiming V19', () => {
  for (const command of ['scoreboard players reset #a', 'scoreboard objectives remove demo']) {
    const results = findings([fn('foo/a', `scoreboard players set #a demo 7\n${command}\nscoreboard players get #a demo`)]);
    assert(results.some(finding => finding.code === 'LIFETIME_REMOVED'), JSON.stringify(results));
    assert(!results.some(finding => finding.code === 'V19' || finding.code === 'V7'));
  }
});
test('## expires after empty tag invocation and inherited private calls preserve ordinary #', () => {
  assert.equal(v7([fn('foo/a', 'scoreboard players set ##a demo 1\nfunction #demo:foo/empty\nscoreboard players get ##a demo'), data('tags/function/foo/empty', { values: [] })]).length, 1);
  assert.equal(v7([fn('foo.child/a', 'scoreboard players set #a demo 1\nfunction demo:foo/__other\nscoreboard players get #a demo'), fn('foo/__other')]).length, 0);
});
test('score text components contribute reads in tellraw, title and bossbar commands', () => {
  const component = '{"score":{"name":"#a","objective":"demo"}}';
  for (const command of [`tellraw @a ${component}`, `title @a title ${component}`, `bossbar add demo:foo ${component}`]) {
    assert.equal(v7([fn('foo/a', `scoreboard players set #a demo 1\nfunction demo:foo/b\n${command}`), fn('foo/b')]).length, 1, command);
  }
});
test('copy and swap preserve independent saved values instead of reviving expired sources', () => {
  const results = findings([fn('foo/a', `scoreboard players set #a demo 1
scoreboard players operation foo.saved demo = #a demo
function demo:foo/b
scoreboard players operation #a demo >< foo.saved demo
scoreboard players get #a demo`), fn('foo/b')]);
  assert.deepEqual(results.filter(finding => finding.code === 'V7').map(finding => finding.line), [3]);
});
test('automatic resource callbacks share the owning automatic-method boundary', () => {
  const safe = findings([fn('foo/__reward__', 'tag @s add demo.init\nfunction demo:foo/__reward__/cleanup'), fn('foo/__reward__/cleanup', 'tag @s remove demo.init'),
    data('advancement/foo/reward', { criteria: { done: { trigger: 'minecraft:impossible' } }, rewards: { function: 'demo:foo/__reward__' } })]);
  assert(!safe.some(finding => finding.code.startsWith('LIFETIME_TAG')));
  const unsafe = findings([fn('foo/__reward__', 'tag @s add demo.init\nfunction demo:foo/__other__'), fn('foo/__other__', 'tag @s remove demo.init')]);
  assert(unsafe.some(finding => finding.code === 'LIFETIME_TAG_SCOPE'));
});
test('reaching the state budget reports RESOURCE_LIMIT and later files still analyze', () => {
  const source = Array.from({ length: 2050 }, (_, index) => `scoreboard players set #v${index} demo ${index}`).join('\n');
  const results = findings([fn('foo/a', source), fn('foo/b', 'scoreboard players set #x demo 1\nfunction demo:foo/c\nscoreboard players get #x demo'), fn('foo/c')]);
  assert(results.some(finding => finding.coverage?.code === 'RESOURCE_LIMIT'));
  assert(results.some(finding => finding.uri.endsWith('b.mcfunction') && finding.code === 'V7'));
});
test('ProgramIR exposes original UTF-16 segment locations and cross-file call evidence', () => {
  const a = fn('foo/a', '# 中文😀\r\nscoreboard players set #a demo 1\r\nfunction demo:foo/b\r\nscoreboard players \\\r\n get #a demo');
  const service = new LanguageService(ownedBackend);
  service.setProjectContext({ [root]: { grammar, enabled: true, forceStyle: true } }); service.updateDocuments([a, fn('foo/b')]);
  const reports = service.analyze().reports; const report = reports.find(value => value.uri === a.uri)!;
  const read = report.findings.find(finding => finding.code === 'V7')!;
  assert.equal(a.text.slice(read.range.start, read.range.end), '#a');
  assert(read.related?.some(location => a.text.slice(location.range.start, location.range.end) === 'demo:foo/b'));
  const program = service.getDocument(a.uri)!.program;
  assert(program.flow && program.summary);
  assert(program.flow.nodes.some(node => node.locations.some(location => location.range.start >= a.text.indexOf('function'))));
  assert(program.flow.nodes.every(node => node.locations.every(location => location.range.start >= 0 && location.range.end <= a.text.length)));
  service.dispose();
});
test('all 19 exact targets retain the same basic lifetime, conditional and tag semantics', async context => {
  for (const version of targets) {
    await context.test(version, async () => {
      const target = await loadTarget(version);
      const results = findings([fn('foo/a', 'scoreboard players set #a demo 1\nfunction demo:foo/b\nscoreboard players get #a demo\ntag @s add demo.init\ntag @s remove demo.init'), fn('foo/b')], target);
      assert.equal(results.filter(finding => finding.code === 'V7').length, 1);
      assert(!results.some(finding => finding.code === 'MC_SYNTAX' || finding.code.startsWith('LIFETIME_TAG')));
    });
  }
});
test('advancement reward is an optional immediate call, while a reward-free advancement preserves state', () => {
  const source = fn('foo/a', 'scoreboard players set #a demo 1\nadvancement grant @s only demo:foo/reward\nscoreboard players get #a demo');
  const resource = (reward: boolean) => data('advancement/foo/reward', { criteria: { done: { trigger: 'minecraft:impossible' } }, ...(reward ? { rewards: { function: 'demo:foo/__reward__' } } : {}) });
  const unsafe = findings([source, resource(true), fn('foo/__reward__')]);
  assert(unsafe.some(finding => finding.code === 'V7' && finding.certainty === 'possible'), JSON.stringify(unsafe));
  assert(!findings([source, resource(false)]).some(finding => finding.code === 'V7'));
});
test('return run carries a callee result into the caller execute store snapshot', () => {
  const results = findings([fn('foo/a', `execute store result score #a demo run function demo:foo/b
execute unless score #a demo matches 9 run function demo:foo/c
scoreboard players get #a demo`), fn('foo/b', 'scoreboard players set foo.value demo 9\nreturn run scoreboard players get foo.value demo'), fn('foo/c')]);
  assert(!results.some(finding => finding.code === 'V7'), JSON.stringify(results));
});
test('nested ins frames preserve the outer saved value across another private save and pop', () => {
  const results = findings([fn('foo/a', 'scoreboard players set #a demo 1\nfunction demo:foo/__outer\nscoreboard players get #a demo'),
    fn('foo/__outer', `data modify storage demo:ins foo append value {}
execute store result storage demo:ins foo[-1].a int 1 run scoreboard players get #a demo
scoreboard players set #a demo 2
function demo:foo/__inner
execute store result score #a demo run data get storage demo:ins foo[-1].a
data remove storage demo:ins foo[-1]`),
    fn('foo/__inner', `data modify storage demo:ins foo append value {}
execute store result storage demo:ins foo[-1].a int 1 run scoreboard players get #a demo
scoreboard players set #a demo 3
execute store result score #a demo run data get storage demo:ins foo[-1].a
data remove storage demo:ins foo[-1]`)]);
  assert(!results.some(finding => ['LIFETIME_PRIVATE', 'V7', 'LIFETIME_STACK'].includes(finding.code)), JSON.stringify(results));
});
