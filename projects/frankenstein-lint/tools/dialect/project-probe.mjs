import { cp, mkdtemp, readdir, readFile, rm, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildBeet } from '../../dist/src/hosts/node/beetBuild.js';
import assert from 'node:assert/strict';
import { SourceMap } from '../../dist/src/model/source.js';
import { createHash } from 'node:crypto';
import { LanguageService } from '../../dist/src/service/languageService.js';
import { ownedBackend } from '../../dist/src/parser/backend.js';
import { VersionGrammarLoader } from '../../dist/src/hosts/node/versionGrammar.js';
import { VersionStore } from '../../dist/src/hosts/node/versionStore.js';

const environments = process.argv.slice(2);
if (!environments.length) { throw Error('Supply controlled Python environments.'); }
const results = [];
const loaded = await new VersionGrammarLoader(new VersionStore(path.resolve('data/version-data/m3-builtin'))).load('1.21.11');
assert(loaded.grammar, loaded.reason);
for (const python of environments) {
  const root = await mkdtemp(path.join(tmpdir(), 'frank-m4-project-'));
  try {
    await cp('test/fixtures/dialect/project', root, { recursive: true });
    const mainPath = path.join(root, 'src/data/demo/function/main.mcfunction');
    await writeFile(mainPath, (await readFile(mainPath, 'utf8')).replace(/\r?\n/g, '\r\n'));
    const sources = [];
    async function visit(directory) {
      for (const item of await readdir(directory, { withFileTypes: true })) {
        const filename = path.join(directory, item.name);
        if (item.isDirectory()) { await visit(filename); }
        else { sources.push({ uri: pathToFileURL(filename).toString(), text: await readFile(filename, 'utf8'), version: 1 }); }
      }
    }
    await visit(root);
    const service = new LanguageService(ownedBackend);
    try {
      service.updateDocuments(sources.map(source => source.uri.endsWith('.mcfunction') ? { ...source, syntax: 'bolt' } : source));
      service.setProjectContext({ [pathToFileURL(root).toString()]: { grammar: loaded.grammar, enabled: true, forceStyle: false } });
      const staticResult = service.analyze();
      assert(!staticResult.reports.some(report => report.findings.some(finding => finding.code === 'DIALECT_SYNTAX')));
      assert(staticResult.reports.some(report => report.coverage.some(gap => gap.stage === 'effects')));
      await assert.rejects(readFile(path.join(root, 'executed.marker')), { code: 'ENOENT' });
    } finally { service.dispose(); }
    const request = { root, python: path.resolve(python), bridge: path.resolve('dist/beet-build.py'), trusted: true, allowProjectCode: true, target: '1.21.11', sources };
    const build = await buildBeet(request);
    const repeat = await buildBeet(request);
    const generatorPath = path.join(root, 'generator.py');
    const generatorText = await readFile(generatorPath, 'utf8');
    await writeFile(generatorPath, generatorText + '\n    raise RuntimeError("controlled M4 plugin failure")\n');
    await assert.rejects(buildBeet(request), /controlled M4 plugin failure|CompilationError|PluginError/);
    await writeFile(generatorPath, generatorText);
    const recovered = await buildBeet(request);
    assert(recovered.snapshot.files.some(file => file.uri.endsWith('/main.mcfunction')));
    const main = build.snapshot.files.find(file => file.uri.endsWith('/main.mcfunction'));
    const generated = build.snapshot.files.find(file => file.uri.endsWith('/python.mcfunction'));
    assert.equal(main?.text, 'execute as @s run say library\nsay 3\nsay 中文😀\n');
    assert.equal(generated?.text, 'say generated first\nsay generated second\nsay appended\n');
    const segments = main.generated.mappings;
    assert(segments.some(segment => segment.precision === 'exact' && segment.sources.some(source => source.uri.endsWith('/library.bolt'))));
    assert(segments.some(segment => new Set(segment.sources.map(source => source.uri)).size > 1));
    const unicode = segments.find(segment => main.text.slice(segment.generated.start, segment.generated.end).includes('中文😀'));
    assert.equal(unicode?.precision, 'exact');
    for (const segment of segments) {
      if (segment.precision === 'exact') {
        const source = sources.find(source => source.uri === segment.sources[0].uri);
        assert.equal(source.text.slice(segment.sources[0].range.start, segment.sources[0].range.end), main.text.slice(segment.generated.start, segment.generated.end));
      } else { assert.equal(new SourceMap(segments).editable(segment.generated), undefined); }
    }
    assert(generated.generated.mappings.some(segment => segment.precision === 'approximate' && segment.sources.some(source => source.uri.endsWith('/generator.py'))));
    assert(repeat.snapshot.files.some(file => file.generated?.mappings?.some(segment => segment.precision === 'exact')));
    results.push({ environment: build.environment, files: build.snapshot.files.map(file => ({ path: file.uri.split(build.snapshot.resourceRoot + '/')[1], text: file.text,
      mappings: file.generated?.mappings?.map(segment => ({ ...segment, sources: segment.sources.map(source => ({ ...source, uri: source.uri.replace(pathToFileURL(root).toString(), 'fixture:') })) })) })),
      pass: true, checks: ['static analysis does not execute project code', 'multi-file imports', 'declarative macros', 'nested execute lowering', 'Python custom container and wrapper', 'Python append', 'AST provenance', 'exact UTF-16 and CRLF', 'multi-source navigation', 'ambiguous edit refusal', 'cached rebuild provenance', 'plugin failure and recovery'],
      repeatMappedSegments: repeat.snapshot.files.reduce((sum, file) => sum + (file.generated?.mappings?.filter(segment => segment.sources.length).length ?? 0), 0) });
  } finally { await rm(root, { recursive: true, force: true, maxRetries: 8, retryDelay: 100 }); }
}
const directory = process.env.FRANK_DIALECT_EVIDENCE_DIR ?? 'data/dialect';
await mkdir(directory, { recursive: true });
const fingerprint = async filename => createHash('sha256').update(await readFile(filename)).digest('hex');
await writeFile(path.join(directory, 'project-evidence.json'), JSON.stringify({ formatVersion: 1,
  bridgeSha256: await fingerprint('scripts/beet-build.py'), sourceMapSha256: await fingerprint('scripts/beet-sourcemap.py'), results }, null, 2) + '\n');
console.log(JSON.stringify(results.map(result => ({ environment: result.environment, pass: result.pass, files: result.files.length, repeatMappedSegments: result.repeatMappedSegments, checks: result.checks })), null, 2));
