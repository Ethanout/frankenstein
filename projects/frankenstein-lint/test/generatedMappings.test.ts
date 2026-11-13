import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generatedSourceMap } from '../src/project/generatedMappings.js';
import type { FileInput } from '../src/model/project.js';
import { LanguageService } from '../src/service/languageService.js';
import { ownedBackend } from '../src/parser/backend.js';
import { buildSourceMappings } from '../src/hosts/node/buildSourceMaps.js';

const a = { uri: 'file:///mapping/a.bolt', version: 1, text: '# 中文😀\r\nsay hello' };
const b = { uri: 'file:///mapping/b.py', version: 1, text: 'Function(lines)' };
const start = a.text.indexOf('say');
const generated: FileInput = { uri: 'frank-generated://mapped/data/demo/function/output.mcfunction', text: 'say hello\nsay dynamic', version: 0,
  generated: { identity: 'mapped', mappings: [
    { generated: { start: 0, end: 9 }, precision: 'exact', sources: [{ uri: a.uri, range: { start, end: a.text.length } }] },
    { generated: { start: 10, end: 21 }, precision: 'approximate', sources: [{ uri: a.uri, range: { start, end: a.text.length } }, { uri: b.uri, range: { start: 0, end: b.text.length } }] },
  ] } };

test('generated maps preserve exact Unicode locations and refuse edits through multi-source provenance', () => {
  const map = generatedSourceMap(generated, [a, b])!;
  assert.deepEqual(map.editable({ start: 4, end: 9 }), { uri: a.uri, range: { start: start + 4, end: a.text.length } });
  assert.equal(map.locations({ start: 14, end: 21 }).length, 2);
  assert.equal(map.editable({ start: 14, end: 21 }), undefined);
  assert.equal(map.editable({ start: 8, end: 12 }), undefined);
});

test('generated source identity, malformed ranges and forged exact mappings fail before publication', () => {
  const service = new LanguageService(ownedBackend);
  try {
    service.updateDocuments([a, b]);
    service.setProjectContext({ 'file:///mapping': { enabled: true, forceStyle: false } });
    const snapshot = { identity: 'mapped', projectRoot: 'file:///mapping', resourceRoot: 'frank-generated://mapped', sources: [a, b], files: [generated] };
    service.updateGenerated(snapshot);
    assert.equal(service.getDefinitions(generated.uri, 14)?.locations.length, 2);
    const forged = structuredClone(snapshot); forged.files[0]!.text = 'bad hello\nsay dynamic';
    assert.throws(() => service.updateGenerated(forged), /location/);
    assert.equal(service.getDefinitions(generated.uri, 14)?.locations.length, 2);
    service.updateDocuments([{ ...b, text: 'changed', version: 2 }]);
    assert.equal(service.getDefinitions(generated.uri, 14), undefined);
    assert.throws(() => service.updateGenerated(snapshot), /stale/);
  } finally { service.dispose(); }
  assert.throws(() => buildSourceMappings([{ generated: { start: 0, end: NaN }, precision: 'exact', sources: [] }], generated, [a, b]));
});
