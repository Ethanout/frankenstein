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
const milestone = process.env.FRANK_ACCEPTANCE_MILESTONE ?? 'm3';
if (!/^m[234567]$/.test(milestone)) { throw Error('Invalid acceptance milestone.'); }
const samples = Number(process.env.FRANK_BENCH_SAMPLES ?? 40);
if (!Number.isInteger(samples) || samples < 1 || samples > 100) { throw Error('Invalid benchmark samples.'); }
const files = Array.from({ length: 10000 }, (_, i) => ({ uri: `${root}/data/demo/function/group_${Math.floor(i / 10)}/run_${i}.mcfunction`, version: 1,
  text: `scoreboard players set #value demo ${i}\nexecute if score #value demo matches 1.. run say 中文😀\ngive @s minecraft:stone` }));
const start = performance.now();
service.updateDocuments(files); service.setProjectContext({ [root]: { grammar, dataIdentity, forceStyle: false, enabled: true } });
const initial = service.analyze(); const cold = performance.now() - start; const coldProcess = performance.now();
process.stderr.write(`Cold analysis ${cold.toFixed(1)}ms\n`);
const completions = []; const diagnostics = []; const signatures = [];
for (let i = 0; i < samples; i++) {
  const file = { ...files[50], version: i + 2, text: files[50].text + (i % 2 ? '\nsay one' : '\nsay two') };
  service.updateDocuments([file]);
  let start = performance.now(); service.getCompletions(file.uri, file.text.indexOf('minecraft:stone') + 13); completions.push(performance.now() - start);
  start = performance.now(); const help = service.getSignatureHelp(file.uri, file.text.indexOf('minecraft:stone') + 13); signatures.push(performance.now() - start);
  if (!help?.signatures.length) { throw Error('benchmark skipped signature computation'); }
  start = performance.now(); const result = service.analyze({ targetUri: file.uri }); diagnostics.push(performance.now() - start);
  if (result.reports.length !== files.length) { throw Error('benchmark skipped project reports'); }
}
const p95 = values => [...values].sort((a, b) => a - b)[Math.ceil(values.length * .95) - 1];
const report = { fixture: '10000-functions-three-commands-v1', functions: files.length, samples: completions.length,
  hardware: { cpu: cpus()[0].model, logicalCpus: cpus().length, memoryGiB: totalmem() / 2 ** 30, os: platform() + ' ' + release(), node: process.version },
  dataIdentity, parserRevision: ownedBackend.revision, coldMs: cold, coldProcessMs: coldProcess, initiallyParsed: initial.parsedLines,
  completionP95Ms: p95(completions), signatureP95Ms: p95(signatures), diagnosticP95Ms: p95(diagnostics), completions, signatures, diagnostics };
await mkdir('.local/' + milestone, { recursive: true });
await writeFile('.local/' + milestone + '/performance.json', JSON.stringify(report, null, 2) + '\n');
process.stdout.write(JSON.stringify({ ...report, completions: undefined, signatures: undefined, diagnostics: undefined }) + '\n'); service.dispose();
