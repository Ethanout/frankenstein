import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadTarget } from './fixtures/grammar.js';
import { LanguageService } from '../src/service/languageService.js';
import { ownedBackend } from '../src/parser/backend.js';

test('Bolt and Beet Python acquire a new command and registry entry from data alone', async () => {
  const base = await loadTarget('26.3'); const tree = structuredClone(base.tree);
  tree.children.sample = { type: 'literal', children: { item: { type: 'argument', parser: 'minecraft:item_stack', executable: true } } };
  tree.childOrder?.push('sample');
  const catalogs = { ...base.catalogs!, registries: { ...base.catalogs!.registries, 'minecraft:item': [...base.catalogs!.registries['minecraft:item']!, 'demo:widget'] } };
  const grammar = { ...base, tree, catalogs, revision: base.revision + '-dialect-maintenance', dataIdentity: 'exercise:dialect-item' };
  const root = 'file:///dialect-maintenance'; const service = new LanguageService(ownedBackend);
  const files = [
    { uri: root + '/example.bolt', version: 1, text: 'for i in range(2):\n    sample demo:widget' },
    { uri: root + '/generator.py', version: 1, text: 'from beet import Function\nf = Function("sample demo:widget")' },
  ];
  try {
    service.updateDocuments(files); service.setProjectContext({ [root]: { grammar, enabled: true, forceStyle: false } });
    for (const file of files) {
      const at = file.text.indexOf('demo:widget');
      assert(service.getCompletions(file.uri, at + 11)?.items.some(item => item.text === 'demo:widget'));
      assert(service.getHover(file.uri, at + 1)?.entries.some(entry => entry.text.includes('minecraft:item_stack')));
      assert(service.getSemanticTokens(file.uri)?.tokens.some(token => file.text.slice(token.range.start, token.range.end) === 'sample'));
    }
    const reports = service.analyze().reports;
    assert(reports.every(report => !report.findings.some(finding => finding.code === 'MC_SYNTAX')));
    assert(reports.every(report => report.coverage.some(gap => gap.stage === 'effects')));
    const unknown = structuredClone(tree); unknown.children.sample!.children!.item!.parser = 'demo:unknown_parser';
    service.setProjectContext({ [root]: { grammar: { ...grammar, tree: unknown, revision: 'dialect-unknown-parser' }, enabled: true, forceStyle: false } });
    assert(service.analyze().reports.every(report => report.coverage.some(gap => gap.code === 'UNSUPPORTED_PARSER' && gap.stage === 'syntax')));
  } finally { service.dispose(); }
});
