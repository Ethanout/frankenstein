import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { messageDefinitions, msg, renderMessage, type MessageDescriptor } from '../src/model/messages.js';
import { LanguageService } from '../src/service/languageService.js';
import { ownedBackend } from '../src/parser/backend.js';
import { grammar } from './fixtures/grammar.js';
import rules from '../src/data/rules.zh-cn.json' with { type: 'json' };
import english from '../src/data/rules.en.json' with { type: 'json' };
import { constraintMessage } from '../src/structure/constraints.js';

const parameters = (text: string) => [...new Set([...text.matchAll(/{([A-Za-z0-9_]+)}/g)].map(match => match[1]!))].sort();

test('all bilingual messages preserve their named parameters and render in both languages', () => {
  for (const [key, definition] of Object.entries(messageDefinitions)) {
    assert.deepEqual(parameters(definition.en), parameters(definition['zh-cn']), key);
    const descriptor = { key, args: Object.fromEntries(parameters(definition.en).map(name => [name, 'sample'])) };
    for (const locale of ['en', 'zh-cn'] as const) { assert(renderMessage(descriptor, locale).length, key); }
  }
  assert.throws(() => renderMessage({ key: 'missing', args: {} }, 'en'), /Unknown/);
  assert.throws(() => renderMessage(msg('data.required'), 'en'), /Missing/);
  const cycle: MessageDescriptor = msg('data.required'); cycle.args.field = cycle;
  assert.throws(() => renderMessage(cycle, 'en'), /budget/);
  assert.equal(renderMessage(msg('data.required', { field: msg('data.type', { type: 'integer' }) }), 'en'), 'Missing required field: Expected integer..');
});

test('parameter Hover and structure coverage switch language without changing source identity', () => {
  const root = 'file:///localized-edit'; const uri = root + '/data/demo/function/run.mcfunction';
  const service = new LanguageService(ownedBackend);
  service.updateDocuments([{ uri, text: 'give @s minecraft:stone', version: 1 }]);
  const hover = (locale: 'en' | 'zh-cn') => {
    service.setProjectContext({ [root]: { grammar, locale, enabled: true, forceStyle: false } });
    return service.getHover(uri, 6)!.entries[0]!;
  };
  try {
    const zh = hover('zh-cn'); const en = hover('en');
    assert.deepEqual(en.range, zh.range); assert.notEqual(en.text, zh.text);
    assert(en.text.includes('Entity selector')); assert(zh.text.includes('实体选择器'));
    const descriptor = constraintMessage('Numeric narrowing and DynamicOps coercion require semantic validation. Opaque Codec mapping or validation in com.example.Codec requires semantic validation.');
    assert(renderMessage(descriptor, 'zh-cn').includes('数值窄化'));
    assert(renderMessage(descriptor, 'zh-cn').includes('com.example.Codec'));
    assert(!/[一-鿿]/.test(renderMessage(descriptor, 'en')));
  } finally { service.dispose(); }
});

test('all rule descriptions and contributed package strings have bilingual entries', async () => {
  assert.deepEqual(Object.keys(english).sort(), Object.keys(rules).sort());
  const root = new URL('../../', import.meta.url);
  const read = async (name: string) => JSON.parse(await readFile(new URL(name, root), 'utf8'));
  const [manifest, en, zh] = await Promise.all([read('package.json'), read('package.nls.json'), read('package.nls.zh-cn.json')]);
  assert.deepEqual(Object.keys(en).sort(), Object.keys(zh).sort());
  for (const match of JSON.stringify(manifest).matchAll(/%([^%]+)%/g)) { assert(en[match[1]!] && zh[match[1]!], match[1]); }
});

test('language switches preserve diagnostic identity, coordinates, severity and descriptors', () => {
  const root = 'file:///localized'; const uri = root + '/data/demo/tags/function/all.json';
  const service = new LanguageService(ownedBackend);
  service.updateDocuments([{ uri, text: '{"values":false}', version: 1 }]);
  const analyze = (locale: 'en' | 'zh-cn') => {
    service.setProjectContext({ [root]: { grammar, locale, enabled: true, forceStyle: false } });
    return service.analyze().reports[0]!.findings.find(finding => finding.code === 'DATA_TYPE')!;
  };
  try {
    const zh = analyze('zh-cn'); const en = analyze('en'); const again = analyze('zh-cn');
    assert(zh && en); assert.notEqual(zh.message, en.message); assert.deepEqual(again, zh);
    const identity = ({ message: _message, ...finding }: typeof zh) => finding;
    assert.deepEqual(identity(zh), identity(en)); assert(en.message.startsWith('Expected'));
  } finally { service.dispose(); }
});

test('dialect diagnostics and analysis boundaries translate their full detail text', () => {
  const root = 'file:///localized-dialect'; const uri = root + '/case.bolt'; const service = new LanguageService(ownedBackend);
  service.updateDocuments([{ uri, text: 'for value in :\n    say hello', version: 1 }]);
  try {
    const analyze = (locale: 'en' | 'zh-cn') => { service.setProjectContext({ [root]: { grammar, locale, enabled: true, forceStyle: false } }); return service.analyze().reports[0]!; };
    const zh = analyze('zh-cn'); const en = analyze('en');
    const chinese = zh.findings.find(finding => finding.code === 'DIALECT_SYNTAX'); const english = en.findings.find(finding => finding.code === 'DIALECT_SYNTAX');
    assert(chinese && english);
    assert(chinese.message.includes('需要表达式')); assert(english.message.includes('Expected an expression'));
    assert.deepEqual(chinese.range, english.range); assert.deepEqual(chinese.messageData, english.messageData);
    assert(zh.coverage.some(gap => gap.reason.includes('源码顺序')));
  } finally { service.dispose(); }
});
