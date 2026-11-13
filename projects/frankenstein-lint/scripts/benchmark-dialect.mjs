import { cpus, totalmem, platform, release } from 'node:os';
import { mkdir, writeFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { LanguageService } from '../dist/src/service/languageService.js';
import { ownedBackend } from '../dist/src/parser/backend.js';
import { VersionGrammarLoader } from '../dist/src/hosts/node/versionGrammar.js';
import { VersionStore } from '../dist/src/hosts/node/versionStore.js';
import { boltRevision } from '../dist/src/dialect/bolt.js';
import { pythonRevision } from '../dist/src/dialect/python.js';

const { grammar, dataIdentity } = await new VersionGrammarLoader(new VersionStore('data/version-data/m3-builtin')).load('26.3');
if (!grammar) { throw Error('The benchmark requires exact target data.'); }
const root = 'file:///dialect-benchmark'; let parsedCommands = 0;
const service = new LanguageService({ ...ownedBackend, parseCommand: (...args) => { parsedCommands++; return ownedBackend.parseCommand(...args); } });
const files = Array.from({ length: 10000 }, (_, i) => ({ uri: `${root}/src/${i % 10 ? `case_${i}.bolt` : `generator_${i}.py`}`, version: 1,
  text: i % 10 ? `for i in range(2):\n    scoreboard players set #value demo ${i}\n    give @s minecraft:stone\n`
    : `from beet import Function\nf = Function(["scoreboard players set #value demo ${i}", "give @s minecraft:stone"])\n` }));
try {
  const start = performance.now(); service.updateDocuments(files);
  service.setProjectContext({ [root]: { grammar, dataIdentity, forceStyle: false, enabled: true } });
  const initial = service.analyze(); const coldMs = performance.now() - start; const coldParsedCommands = parsedCommands;
  if (initial.reports.length !== files.length || coldParsedCommands < files.length) { throw Error('The benchmark skipped initial dialect command analysis.'); }
  const completions = []; const diagnostics = [];
  for (let i = 0; i < 40; i++) {
    const original = files[51]; const file = { ...original, version: i + 2, text: original.text + (i % 2 ? 'say one\n' : 'say two\n') };
    service.updateDocuments([file]);
    let start = performance.now(); const completion = service.getCompletions(file.uri, file.text.indexOf('minecraft:stone') + 13); completions.push(performance.now() - start);
    if (!completion?.items.length) { throw Error('The benchmark skipped completion.'); }
    start = performance.now(); const result = service.analyze({ targetUri: file.uri }); diagnostics.push(performance.now() - start);
    if (result.reports.length !== files.length || !result.reports.find(report => report.uri === file.uri)?.coverage.length) { throw Error('The benchmark skipped analysis.'); }
  }
  const p95 = values => [...values].sort((a, b) => a - b)[Math.ceil(values.length * .95) - 1];
  const report = { fixture: '10000-dialect-functions-v1', bolt: 9000, python: 1000, samples: completions.length,
    hardware: { cpu: cpus()[0].model, logicalCpus: cpus().length, memoryGiB: totalmem() / 2 ** 30, os: platform() + ' ' + release(), node: process.version },
    dataIdentity, parserRevision: ownedBackend.revision, boltRevision, pythonRevision, coldMs, coldParsedCommands, legacyFragmentCounter: initial.parsedLines,
    completionP95Ms: p95(completions), diagnosticP95Ms: p95(diagnostics), completions, diagnostics };
  await mkdir('.local/m4', { recursive: true }); await writeFile('.local/m4/performance.json', JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify({ ...report, completions: undefined, diagnostics: undefined }));
  if (report.completionP95Ms > 150 || report.diagnosticP95Ms > 500) { process.exitCode = 1; }
} finally { service.dispose(); }
