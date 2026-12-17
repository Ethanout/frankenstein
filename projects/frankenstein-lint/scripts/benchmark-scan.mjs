import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';
import { NodeProjectHost } from '../dist/src/hosts/node/project.js';
import { defaultExclude, projectInclude } from '../dist/src/project/loader.js';
import { loadScanPolicy } from '../dist/src/project/scanPolicy.js';

// Read-only traversal benchmark. --frankenstein simulates the style setting without editing the project.
const args = process.argv.slice(2);
if (!args[0]) { throw Error('Usage: node scripts/benchmark-scan.mjs PROJECT [--frankenstein]'); }
const root = pathToFileURL(path.resolve(args[0])).toString();
const maxFiles = 20000;
const host = new NodeProjectHost(async () => ({ enabled: true, forceStyle: args.includes('--frankenstein') }));
const baselineStart = performance.now();
const baseline = await host.enumerate(root, projectInclude, defaultExclude, maxFiles + 1);
const baselineMs = performance.now() - baselineStart;
const start = performance.now();
const policy = await loadScanPolicy(host, [root], defaultExclude, maxFiles);
const bootstrapMs = performance.now() - start;
const files = await host.enumerate(root, projectInclude, defaultExclude, maxFiles + 1, (uri, directory) => policy.excludes(uri, directory));
const byDirectory = {};
for (const uri of files) {
  const directory = decodeURIComponent(uri.slice(root.length + 1)).split('/')[0];
  byDirectory[directory] = (byDirectory[directory] ?? 0) + 1;
}
console.log(JSON.stringify({ root, mode: args.includes('--frankenstein') ? 'frankenstein' : 'fromConfig', maxFiles,
  hardware: { cpu: os.cpus()[0]?.model, logicalCpus: os.cpus().length, memoryGiB: Math.round(os.totalmem() / 2 ** 30) },
  baseline: { files: baseline.length, capped: baseline.length > maxFiles, ms: baselineMs },
  policy: { files: files.length, capped: files.length > maxFiles, bootstrapMs, totalMs: performance.now() - start, byDirectory },
  scope: 'File discovery only; excludes resource reads, parsing, diagnostics and Beet output discovery.' }, null, 2));
