import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Analyzer } from './fixtures/services.js';
import { grammar } from './fixtures/grammar.js';
import type { AnalyzeRequest, CheckLevel, FileInput, FileReport } from '../src/core/model.js';

const root = 'file:///workspace';
const packRoot = root + '/pack';
const file = (path: string, text = ''): FileInput => ({ uri: `${packRoot}/${path}`, text, version: 1 });
const fn = (id: string, text = '') => file(`data/demo/function/${id}.mcfunction`, text);
const config = file('frank.txt', 'version 1.0.0\nimport frankenstein');
const request = (files: FileInput[], level: CheckLevel = 3): AnalyzeRequest => ({
  id: 1, files: [config, ...files], deleted: [], settings: { [root]: { enabled: true, forceStyle: false, level, grammar,
    resources: { complete: true, packs: [{ id: 'pack', root: packRoot, priority: 0, dependencies: [] }] } } },
});
const findings = (reports: FileReport[]) => reports.flatMap(report => report.findings.filter(finding => finding.code === 'N38'));
const simple = () => [fn('material/classify', 'function demo:material.properties/refresh'), fn('material.properties/refresh')];

test('N38 单方法引用建议中间过程，0–3 级按规范分级并附引用证据', () => {
  for (const [level, severity] of [[0, 'information'], [1, 'information'], [2, 'information'], [3, 'warning']] as const) {
    const result = new Analyzer().analyze(request(simple(), level));
    const issues = findings(result.reports);
    assert.equal(issues.length, 1);
    assert.equal(issues[0]!.severity, severity); assert.equal(issues[0]!.certainty, 'certain');
    assert.equal(issues[0]!.messageData?.key, 'rule.subclassProcess');
    assert.equal(issues[0]!.messageData?.args['1'], 'demo:material/classify');
    assert(issues[0]!.related?.[0]!.uri.endsWith('/material/classify.mcfunction'));
    assert.equal(issues[0]!.related?.[0]!.span.start, 9);
  }
});

test('N38 多个中间过程仍归属同一方法，子类内部递归不构成外部复用', () => {
  const files = [fn('material/classify'), fn('material/classify/first', 'function demo:material.properties/refresh'),
    fn('material/classify/second', 'function demo:material.properties/layer'),
    fn('material.properties/refresh', 'function demo:material.properties/layer'),
    fn('material.properties/layer', 'function demo:material.properties/refresh')];
  const issues = findings(new Analyzer().analyze(request(files)).reports);
  assert.equal(issues.length, 1); assert.equal(issues[0]!.messageData?.key, 'rule.subclassProcess');
});

test('N38 同类多个方法建议私有方法；多个类实际引用时不报告', () => {
  const files = [...simple(), fn('material/update', 'function demo:material.properties/refresh')];
  const issues = findings(new Analyzer().analyze(request(files)).reports);
  assert.equal(issues.length, 1); assert.equal(issues[0]!.messageData?.key, 'rule.subclassPrivate');
  assert.equal(issues[0]!.related?.length, 2);
  assert.equal(findings(new Analyzer().analyze(request([...files, fn('renderer/run', 'function demo:material.properties/refresh')])).reports).length, 0);
});

test('N38 不同命名空间的同名类分别计数，普通类和无外部调用的子类不报告', () => {
  const files = [...simple(), file('data/other/function/material/run.mcfunction', 'function demo:material.properties/refresh'),
    fn('standalone.child/unused'), fn('ordinary/run')];
  assert.equal(findings(new Analyzer().analyze(request(files)).reports).length, 0);
});

test('N38 函数封装标签、嵌套 execute 和 schedule 引用进入同一资源图', () => {
  const files = [fn('material/classify', 'execute as @s run function #demo:material.properties/run\nschedule function demo:material.properties/refresh 1t'),
    fn('material.properties/refresh'), file('data/demo/tags/function/material.properties/run.json', '{"values":["demo:material.properties/refresh"]}')];
  const issues = findings(new Analyzer().analyze(request(files)).reports);
  assert.equal(issues.length, 1); assert.equal(issues[0]!.messageData?.key, 'rule.subclassProcess');
});

test('N38 不同包的同名类不合并；同优先级覆盖歧义不产生确定性错误', () => {
  const otherCaller = { uri: `${root}/other/data/demo/function/material/run.mcfunction`, text: 'function demo:material.properties/refresh', version: 1 };
  const input = request([...simple(), otherCaller]);
  input.settings[root]!.resources!.packs.push({ id: 'other', root: `${root}/other`, priority: 0, dependencies: ['pack'] });
  assert.equal(findings(new Analyzer().analyze(input).reports).length, 0);
  const duplicate = { uri: `${root}/other/data/demo/function/material.properties/refresh.mcfunction`, text: '', version: 1 };
  const ambiguous = request([...simple(), duplicate]);
  ambiguous.settings[root]!.resources!.packs[0]!.dependencies.push('other');
  ambiguous.settings[root]!.resources!.packs.push({ id: 'other', root: `${root}/other`, priority: 0, dependencies: [] });
  const result = new Analyzer().analyze(ambiguous);
  assert.equal(findings(result.reports).length, 0);
  assert(result.reports.some(report => report.coverage?.some(gap => gap.reasonData?.key === 'rule.subclassUnchecked')));
});

test('N38 其他资源的引用也能证明多个类复用，不局限于函数调用', () => {
  const files = [...simple(), fn('material.properties/__unlock__'),
    file('data/demo/advancement/rewards/unlock.json', '{"criteria":{"trigger":{"trigger":"minecraft:impossible"}},"rewards":{"function":"demo:material.properties/__unlock__"}}')];
  assert.equal(findings(new Analyzer().analyze(request(files)).reports).length, 0);
});

test('N38 缺依赖、宏、Bolt、Python、错误语法和未知结构不能证明引用集合完整', () => {
  const additions = [fn('other/run', '$function $(target)'), fn('other/run', 'function'),
    { ...fn('other/run'), syntax: 'bolt' as const }, file('plugin.py', ''),
    file('data/demo/custom/example.json', '{}'), file('data/demo/tags/function/example.json', '{')];
  for (const addition of additions) {
    const result = new Analyzer().analyze(request([...simple(), addition]));
    assert.equal(findings(result.reports).length, 0, addition.uri + ': ' + addition.text);
    assert(result.reports.some(report => report.coverage?.some(gap => gap.reasonData?.key === 'rule.subclassUnchecked')));
  }
  for (const incomplete of [false, true]) {
    const input = request(simple()); const resources = input.settings[root]!.resources!;
    if (incomplete) { resources.missingDependencies = ['unavailable']; } else { resources.complete = false; }
    assert.equal(findings(new Analyzer().analyze(input).reports).length, 0);
  }
});

test('N38 根自动分发入口不冒充类；未启用项目规范不检查', () => {
  const files = [...simple(), fn('__tick__', 'function demo:material.properties/refresh')];
  assert.equal(findings(new Analyzer().analyze(request(files)).reports).length, 0);
  const input = request(simple()); input.files = simple();
  assert.equal(findings(new Analyzer().analyze(input).reports).length, 0);
});

test('N38 新增、删除、修改引用及切换完整性后清除旧结论', () => {
  const analyzer = new Analyzer(); const other = fn('renderer/run', 'function demo:material.properties/refresh');
  assert.equal(findings(analyzer.analyze(request(simple())).reports).length, 1);
  assert.equal(findings(analyzer.analyze(request([other])).reports).length, 0);
  assert.equal(findings(analyzer.analyze({ ...request([]), deleted: [other.uri] }).reports).length, 1);
  const incomplete = request([]); incomplete.settings[root]!.resources!.complete = false;
  assert.equal(findings(analyzer.analyze(incomplete).reports).length, 0);
  assert.equal(findings(analyzer.analyze(request([])).reports).length, 1);
  const updated = { ...simple()[0]!, text: 'say done', version: 2 };
  assert.equal(findings(analyzer.analyze(request([updated])).reports).length, 0);
});
