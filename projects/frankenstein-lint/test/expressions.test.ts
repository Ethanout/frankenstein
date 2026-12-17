import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseFrank } from '../src/frank/parser.js';
import { functionDoc } from '../src/frank/documents.js';
import { ownedBackend } from '../src/parser/backend.js';
import { rational, minecraftOperation } from '../src/frank/numbers.js';
import type { EvaluationContext } from '../src/frank/evaluate.js';
import { LanguageService } from '../src/service/languageService.js';
import { grammar, loadTarget } from './fixtures/grammar.js';
import { Z3ProofBackend } from '../src/hosts/node/proofBackend.js';
import type { FileInput } from '../src/core/model.js';
import type { ProofBackend } from '../src/proof/model.js';
import targets from '../data/version-data/targets.json' with { type: 'json' };

const parse = (text: string, context: EvaluationContext = {}, explicit = true) => parseFrank(text.split('\n').map((text, line) => ({ text, line, column: 0 })), explicit, ownedBackend, context);
test('E4 exact decimals, unlimited integers, floor division and rational modulo', () => {
  const result = parse('0.1 + 0.2 == 0.3\n-7 // 3 == -3\n-7 % 3 == 2\n7 % -3 == -2\n1 / 3 + 2 / 3 == 1\nint x = 9999999999999999999999999999\nx + 1 == 10000000000000000000000000000');
  assert.deepEqual(result.findings, []); assert.equal(result.condition, 'true'); assert.equal(result.expressions.filter(row => row.condition === 'true').length, 6);
});
test('E5 game integer operations match the official floor/overflow evidence for every exact target', async () => {
  for (const version of targets) {
    const result = parse('minecraft_int x = 2147483647\nx + 1 == -2147483648\nminecraft_int y = -7\ny / 3 == -3\ny % 3 == 2', { grammar: await loadTarget(version) });
    assert.equal(result.condition, 'true', version); assert.deepEqual(result.findings, []);
  }
  assert.equal(minecraftOperation('/', -2147483648n, -1n), -2147483648n);
  assert.equal(parse('minecraft_int x = 1\nx / 0 == 0').condition, 'unknown');
});
test('E9 all three-valued combinations; a decisive condition still checks static errors', () => {
  for (const [text, expected] of [['false and score(@s demo.x)>0', 'false'], ['true or score(@s demo.x)>0', 'true'], ['not (score(@s demo.x)>0)', 'unknown'], ['true and score(@s demo.x)>0', 'unknown'], ['false or score(@s demo.x)>0', 'unknown']] as const) { assert.equal(parse(text).condition, expected); }
  assert.equal(parse('true or missing > 0').condition, 'error');
  assert.equal(parse('false and (not 1)').condition, 'error');
  assert.equal(parse('false and ("a" + 1 > 2)').condition, 'error');
});
test('E3 chained comparisons compare adjacent values and aggregate separate conditions', () => {
  assert.equal(parse('0 < 1 < 2').condition, 'true'); assert.equal(parse('0 < 2 < 1').condition, 'false');
  assert.equal(parse('true\nfalse\nscore(@s demo.x)>0').condition, 'false');
  assert.equal(parse('not 1 < 2').condition, 'false');
  assert.equal(parse('"text"').condition, 'error');
});
test('D10 name values remain bound to their definition phase even when tags are reordered', () => {
  let reads = 0;
  const text = '#> demo:a/b\n# @input\n# minecraft_int old = score(x demo)\n# @output\n# score(x demo) == old + 1\n# @limitation\n# old == 5';
  const result = parseFrank([{ text: 'minecraft_int old = score(x demo)', line: 1, column: 0, tag: 'input' }, { text: 'score(x demo) == old + 1', line: 3, column: 0, tag: 'output' }, { text: 'old == 5', line: 5, column: 0, tag: 'limitation' }], true, ownedBackend,
    { grammar, read: (_location, phase) => { reads++; return { type: 'minecraft_int', number: rational(phase === 'before' ? 5n : 6n), reasons: [] }; } });
  assert.equal(result.condition, 'true'); assert.equal(reads, 2);
  assert.deepEqual(functionDoc(text.split('\n'), undefined, false, ownedBackend, grammar).frank?.expressions.map(row => row.tag), ['input', 'output', 'limitation']);
});
test('E6 exact NBT tag validation and unknown mixed conversions', () => {
  const context: EvaluationContext = { read: () => ({ type: 'minecraft_int', tag: 'int', number: rational(1n), reasons: [] }) };
  assert(parse('minecraft_byte x = storage(demo:io x)', context).findings.some(row => row.messageData?.key === 'm6.nbtTag'));
  assert.deepEqual(parse('minecraft_int x = storage(demo:io x)', context).findings, []);
  const mixed = parse('minecraft_int x = 1\nint y = 2\nx + y == 3'); assert.equal(mixed.condition, 'unknown'); assert(mixed.coverage.some(gap => gap.reasonData?.key === 'm6.mixed'));
  assert.equal(parse('any x = "a"\nx + 1 > 0').condition, 'error');
  assert.equal(parse('complex x = py(1j)\nx < 1').condition, 'error');
  assert.equal(parse('complex x = py(1j)\nx // 2 == 0').condition, 'error');
});
test('E1 recovery preserves later statements after unclosed expressions and reports prose independently', () => {
  const result = parse('score(@s demo\nscore(@s)\nfalse', {}, false);
  assert.equal(result.expressions.length, 3); assert.equal(result.expressions[0]?.condition, 'prose'); assert.equal(result.expressions[1]?.validity, 'invalid'); assert.equal(result.expressions[2]?.condition, 'false');
  assert.equal(parse('# comment\n说明\ntrue', {}, false).prose, 1);
});
test('versioned location validation reuses original selector and path grammars', () => {
  assert(parse('score(@e[bad=1] demo)', { grammar }).findings.some(row => row.messageData?.key === 'm6.location'));
  assert.deepEqual(parse('storage(demo:io players[{Tags:["x#y"]}]."key")', { grammar }).findings, []);
});

const root = 'file:///m6';
const fn = (id: string, text: string): FileInput => ({ uri: `${root}/data/demo/function/${id}.mcfunction`, text, version: 1 });
const setup = (files: FileInput[], backend: ProofBackend = new Z3ProofBackend(), target = grammar) => {
  const service = new LanguageService(ownedBackend, backend); service.updateDocuments(files); service.setProjectContext({ [root]: { enabled: true, forceStyle: false, grammar: target, resources: { complete: true, packs: [{ id: 'pack', root, priority: 0, dependencies: [] }] } } }); return service;
};
const contract = (output: string, body: string, limitation = '') => `#> demo:math/inc\n# @input\n# minecraft_int x = score(math.x demo)\n${limitation ? '# @limitation\n# ' + limitation + '\n' : ''}# @output\n# ${output}\n${body}`;
test('WASM proves symbolic score updates and immutable input snapshots without game state', async () => {
  const file = fn('math/inc', contract('score(math.x demo) == x + 1', 'scoreboard players add math.x demo 1'));
  const service = setup([file]);
  try { const proof = await service.prove(file.uri, { timeoutMs: 10000 }); assert.equal(proof?.status, 'proved', JSON.stringify(proof)); assert.equal(proof?.obligations[0]?.status, 'proved'); assert(proof.assumptions.some(item => item.includes('Partial correctness'))); }
  finally { service.dispose(); }
});
test('WASM returns realizable signed counterexample inputs and original UTF-16 path locations', async () => {
  const file = fn('math/inc', contract('score(math.x demo) == x + 1', 'scoreboard players add math.x demo 2'));
  const service = setup([file]);
  try { const proof = await service.prove(file.uri, { timeoutMs: 10000 }); assert.equal(proof?.status, 'counterexample', JSON.stringify(proof)); assert(proof.obligations[0]?.counterexample?.inputs.length); assert(proof.obligations[0]?.counterexample?.path.some(location => file.text.slice(location.range.start, location.range.end).includes('math.x'))); }
  finally { service.dispose(); }
});
test('WASM rejects contradictory preconditions before claiming a proof', async () => {
  const file = fn('math/inc', contract('score(math.x demo) == x + 1', '', 'x < 0 and x > 0'));
  const service = setup([file]); try { assert.equal((await service.prove(file.uri, { timeoutMs: 10000 }))?.status, 'inconsistent'); } finally { service.dispose(); }
});
test('finite score guards, immediate calls and return prune unreachable commands', async () => {
  const file = fn('math/inc', contract('score(math.x demo) == x + 1', 'function demo:math/__inc\nreturn 1\nscoreboard players set math.x demo 99'));
  const service = setup([file, fn('math/__inc', 'execute if score math.x demo matches ..2147483646 run scoreboard players add math.x demo 1')]);
  try { const proof = await service.prove(file.uri, { timeoutMs: 10000 }); assert.equal(proof?.status, 'counterexample', JSON.stringify(proof)); }
  finally { service.dispose(); }
});
test('failure exits are reported unreachable; unknown effects retain independent provable goals', async () => {
  for (const [body, status] of [['return fail', 'unreachable'], ['function demo:missing\nscoreboard players set math.x demo 1', 'proved']] as const) {
    const file = fn('math/inc', contract('score(math.x demo) == 1', body)); const service = setup([file]);
    try { const proof = await service.prove(file.uri, { timeoutMs: 10000 }); assert.equal(proof?.status, status, JSON.stringify(proof)); } finally { service.dispose(); }
  }
});
test('unknown, timeout, cancellation and stale results do not block ordinary editing', async () => {
  const file = fn('math/inc', contract('score(math.x demo) == x', 'function demo:missing')); const service = setup([file]);
  try {
    assert.equal((await service.prove(file.uri, { timeoutMs: 10000 }))?.status, 'unknown');
    assert((await service.prove(file.uri, { timeoutMs: 1 }))?.reasons.includes('timeout'));
    const abort = new AbortController(); const proof = service.prove(file.uri, { timeoutMs: 10000 }, abort.signal); abort.abort(); assert((await proof)?.reasons.includes('cancelled'));
    const stale = service.prove(file.uri, { timeoutMs: 10000 }); service.updateDocuments([{ ...file, version: 2, text: file.text + '\n# changed' }]); assert.equal(await stale, undefined);
    assert(service.getCompletions(file.uri, file.text.length));
  } finally { service.dispose(); }
});
test('header edits keep comment prefixes, visible names, custom tags, usage and CRLF UTF-16 ranges', () => {
  const text = '#> demo:math/inc\r\n# 说明😀\r\n# @input\r\n# minecraft_int old = score(math.x demo)\r\n# @output\r\n# ol\r\n# @usage\r\n# give @s minecraft:sto\r\n# @custom\r\n# 保留绿色正文\r\n\r\n# 普通注释 @input\r\nsay hello';
  const file = fn('math/inc', text); const service = setup([file]);
  try {
    const name = service.getCompletions(file.uri, text.indexOf('# ol') + 4)?.items.find(item => item.label === 'old'); assert(name); assert.equal(text.slice(name.range.start, name.range.end), 'ol');
    const item = service.getCompletions(file.uri, text.indexOf('minecraft:sto') + 'minecraft:sto'.length)?.items.find(item => item.label === 'minecraft:stone'); assert(item); assert.equal(text.slice(item.range.start, item.range.end), 'minecraft:sto');
    const tokens = service.getSemanticTokens(file.uri)!.tokens; assert(tokens.some(token => token.kind === 'docTag' && text.slice(token.range.start, token.range.end) === '@custom'));
    assert(tokens.filter(token => token.kind !== 'comment').every(token => !text.slice(token.range.start, token.range.end).includes('普通注释')));
    assert(tokens.some(token => token.kind === 'comment' && text.slice(token.range.start, token.range.end).includes('说明😀')));
    for (let i = 1; i < tokens.length; i++) { assert(tokens[i - 1]!.range.end <= tokens[i]!.range.start, JSON.stringify(tokens)); }
  } finally { service.dispose(); }
});
test('proof preserves division domains through named definitions and rejects malformed contracts', async () => {
  for (const [text, status] of [
    ['#> demo:math/inc\n# @output\n# real q = 1 / 0\n# q == q\n', 'unknown'],
    ['#> demo:math/inc\n# @output\n# score(math.x demo) >\n# true\n', 'invalid'],
    ['#> demo:math/inc\n# @input\n# score(math.x demo) >\n# @output\n# true\n', 'invalid'],
  ] as const) {
    const file = fn('math/inc', text); const service = setup([file]);
    try { assert.equal((await service.prove(file.uri, { timeoutMs: 10000 }))?.status, status); } finally { service.dispose(); }
  }
});
test('function fallthrough cannot reuse the last nested return value as its result', async () => {
  const file = fn('math/inc', contract('score(math.x demo) == 7', 'execute store result score math.x demo run function demo:math/__outer'));
  const service = setup([file, fn('math/__outer', 'function demo:math/__inner'), fn('math/__inner', 'return 7')]);
  try { assert.equal((await service.prove(file.uri, { timeoutMs: 10000 }))?.status, 'unknown'); } finally { service.dispose(); }
});
test('changed executors, repeated forks and late-read storage aliases cannot produce deterministic facts', async () => {
  for (const [output, body] of [
    ['score(@s demo) == 7', 'execute as @e run scoreboard players set @s demo 7'],
    ['score(math.x demo) == x + 1', 'execute as @e run scoreboard players add math.x demo 1'],
    ['storage(demo:io root.child) == 1', 'data modify storage demo:io root set value {child:2}'],
  ]) {
    const file = fn('math/inc', contract(output!, body!)); const service = setup([file]);
    try { assert.equal((await service.prove(file.uri, { timeoutMs: 10000 }))?.status, 'unknown'); } finally { service.dispose(); }
  }
});
test('multiline header data-call completion maps only the current exact source segment at EOF', () => {
  const text = '#> demo:math/inc\r\n# @input\r\n# score(\r\n#   @'; const file = fn('math/inc', text); const service = setup([file]);
  try {
    const completions = service.getCompletions(file.uri, text.length)!;
    const self = completions.items.find(item => item.label === '@s'); assert(self, JSON.stringify(completions));
    assert.equal(text.slice(self.range.start, self.range.end), '@');
  } finally { service.dispose(); }
});
test('header selectors retain expression context and usage continuations reuse source-mapped commands', () => {
  const text = '#> demo:math/inc\r\n# @input\r\n# score(\r\n#   @s\r\n#   demo\r\n# )\r\n# @usage\r\n# give @s \\\r\n#   minecraft:sto';
  const document = functionDoc(text.split('\r\n'), undefined, false, ownedBackend, grammar);
  assert(document.frank?.entries.length); assert(!document.sections.some(section => section.tag === 's'));
  const file = fn('math/inc', text); const service = setup([file]);
  try { const item = service.getCompletions(file.uri, text.length)?.items.find(item => item.label === 'minecraft:stone'); assert(item); assert.equal(text.slice(item.range.start, item.range.end), 'minecraft:sto'); } finally { service.dispose(); }
});
test('integer arithmetic without a target remains unchecked; every exact target supports symbolic updates', async () => {
  assert.equal(parse('minecraft_int x = 1\nx + 1 == 2').condition, 'unknown');
  for (const version of targets) {
    const file = fn('math/inc', contract('score(math.x demo) == x + 1', 'scoreboard players add math.x demo 1'));
    const service = setup([file], new Z3ProofBackend(), await loadTarget(version));
    try { assert.equal((await service.prove(file.uri, { timeoutMs: 10000 }))?.status, 'proved', version); } finally { service.dispose(); }
  }
});
test('proof maintenance: an existing named data effect enters the same symbolic engine', async () => {
  const { validateEffects } = await import('../src/version/effects.js');
  const target = structuredClone(grammar); const original = target.tree.children!.scoreboard!.children!.players!.children!.set!;
  target.tree.children!.customset = structuredClone(original); target.tree.childOrder = [...target.tree.childOrder ?? [], 'customset'];
  target.effects = validateEffects({ schemaVersion: 2, reviewedNoTemporaryEffects: [], rules: [
    { path: 'customset/targets/objective', kind: 'score', name: '..', value: 'score', write: true, writeMode: 'set', terminal: 'customset/targets/objective/score' },
  ] }); target.effectRevision = 'm6-fixture-1'; target.revision += '-m6-fixture';
  for (const [reviewed, status] of [[true, 'proved'], [false, 'unknown']] as const) {
    const version = structuredClone(target); if (!reviewed) { version.effects!.rules = version.effects!.rules.map(({ terminal, ...rule }) => rule); version.effectRevision += '-missing'; }
    const file = fn('math/inc', contract('score(math.x demo) == 7', 'customset math.x demo 7')); const service = setup([file], new Z3ProofBackend(), version);
    try { assert.equal((await service.prove(file.uri, { timeoutMs: 10000 }))?.status, status); } finally { service.dispose(); }
  }
});
