import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { mkdir, writeFile } from 'node:fs/promises';
import { VersionGrammarLoader } from '../dist/src/hosts/node/versionGrammar.js';
import { VersionStore } from '../dist/src/hosts/node/versionStore.js';
import { LanguageService } from '../dist/src/service/languageService.js';
import { ownedBackend } from '../dist/src/parser/backend.js';

const { grammar, reason } = await new VersionGrammarLoader(new VersionStore('data/version-data/m3-builtin')).load('26.3');
assert(grammar, reason);
const root = 'file:///maintenance'; const uri = root + '/data/demo/maintenance/new.json';
const target = root + '/data/demo/function/target.mcfunction';
const amended = structuredClone(grammar);
amended.catalogs.structures.resources.maintenance = { format: 'json', coverage: 'complete', references: ['function'], constraints: [],
  schema: { kind: 'object', fields: { target: { kind: 'string', reference: 'function' }, enabled: { kind: 'boolean' } }, required: ['target'] } };
amended.catalogs.structures.resources.opaque = { format: 'json', coverage: 'partial', references: [], constraints: ['External semantic predicate is not represented.'],
  schema: { kind: 'object', gap: 'External semantic predicate is not represented.', open: true } };
const service = new LanguageService(ownedBackend); const start = performance.now();
try {
  service.setProjectContext({ [root]: { grammar: amended, enabled: true, forceStyle: false,
    resources: { complete: true, packs: [{ id: 'main', root, priority: 0, dependencies: [] }] } } });
  service.updateDocuments([{ uri, text: '{"target":"demo:target"}', version: 1 }, { uri: target, text: '', version: 1 }]);
  assert(service.getCompletions(uri, 1).items.some(item => item.label === 'enabled'));
  assert.equal(service.getDefinitions(uri, 15).locations[0]?.uri, target);
  assert(service.getHover(uri, 4).entries.some(item => item.text.includes('target')));
  service.updateDocuments([{ uri, text: '{}', version: 2 }]);
  assert(service.analyze().reports.find(report => report.uri === uri).findings.some(finding => finding.code === 'DATA_REQUIRED'));
  const opaque = root + '/data/demo/opaque/new.json';
  service.updateDocuments([{ uri: opaque, text: '{}', version: 1 }]);
  assert(service.analyze().reports.find(report => report.uri === opaque).coverage.some(gap => gap.code === 'SCHEMA_UNCHECKED'));
  assert.equal(service.renameResource(target, 0, 'demo:renamed').complete, false);
  const report = { fixture: 'new-data-only-resource-and-opaque-constraint-v1', target: grammar.version,
    dataIdentity: grammar.dataIdentity, parserRevision: ownedBackend.revision, modifiedEngineFiles: 0,
    checks: ['field-completion', 'field-hover', 'reference-navigation', 'required-field', 'explicit-constraint-gap', 'unsafe-rename-refusal'], elapsedMs: performance.now() - start };
  await mkdir('.local/m3', { recursive: true }); await writeFile('.local/m3/maintenance.json', JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report));
} finally { service.dispose(); }
