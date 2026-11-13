import { cpus, totalmem, platform, release } from 'node:os';
import { writeFile, mkdir } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { LanguageService } from '../dist/src/service/languageService.js';
import { ownedBackend } from '../dist/src/parser/backend.js';
import { VersionGrammarLoader } from '../dist/src/hosts/node/versionGrammar.js';
import { VersionStore } from '../dist/src/hosts/node/versionStore.js';
const { grammar, dataIdentity } = await new VersionGrammarLoader(new VersionStore('data/version-data/m3-builtin')).load('26.3');
if (!grammar) { throw Error('benchmark requires exact target data'); }
const root = 'file:///benchmark'; const service = new LanguageService(ownedBackend);
const files = Array.from({ length: 10000 }, (_, i) => ({ uri: `${root}/data/demo/function/group_${Math.floor(i / 10)}/run_${i}.mcfunction`, version: 1,
  text: `scoreboard players set #value demo ${i}\nexecute if score #value demo matches 1.. run say 中文😀\ngive @s minecraft:stone` }));
const start = performance.now();
service.updateDocuments(files); service.setProjectContext({ [root]: { grammar, dataIdentity, forceStyle: false, enabled: true } });
const initial = service.analyze(); const cold = performance.now() - start; const coldProcess = performance.now();
const completions = []; const diagnostics = [];
for (let i = 0; i < 40; i++) {
  const file = { ...files[50], version: i + 2, text: files[50].text + (i % 2 ? '\nsay one' : '\nsay two') };
  service.updateDocuments([file]);
  let start = performance.now(); service.getCompletions(file.uri, file.text.indexOf('minecraft:stone') + 13); completions.push(performance.now() - start);
  start = performance.now(); const result = service.analyze({ targetUri: file.uri }); diagnostics.push(performance.now() - start);
  if (result.reports.length !== files.length) { throw Error('benchmark skipped project reports'); }
}
const p95 = values => [...values].sort((a, b) => a - b)[Math.ceil(values.length * .95) - 1];
const report = { fixture: '10000-functions-three-commands-v1', functions: files.length, samples: completions.length,
  hardware: { cpu: cpus()[0].model, logicalCpus: cpus().length, memoryGiB: totalmem() / 2 ** 30, os: platform() + ' ' + release(), node: process.version },
  dataIdentity, parserRevision: ownedBackend.revision, coldMs: cold, coldProcessMs: coldProcess, initiallyParsed: initial.parsedLines,
  completionP95Ms: p95(completions), diagnosticP95Ms: p95(diagnostics), completions, diagnostics };
await mkdir('.local/m3', { recursive: true });
await writeFile('.local/m3/performance.json', JSON.stringify(report, null, 2) + '\n');
process.stdout.write(JSON.stringify({ ...report, completions: undefined, diagnostics: undefined }) + '\n'); service.dispose();
