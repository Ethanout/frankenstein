import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { collectResourceCodecs } from '../dist/tools/version-data/resourceProbe.js';
import { buildM3Data } from '../dist/tools/version-data/m3Data.js';
import { validateDefaultResources } from '../dist/tools/version-data/validateResources.js';
import { canonical } from '../dist/tools/version-data/canonical.js';

const version = process.env.TARGET_VERSION;
const lock = JSON.parse(await readFile('data/version-data/inputs.lock.json', 'utf8'));
const input = lock.targets.find(target => target.id === version);
if (!input || !process.env.JAVA_HOME) { throw Error('TARGET_VERSION and JAVA_HOME must select a locked target and JDK.'); }
const summary = JSON.parse(await readFile('.local/editor-build-summary.json', 'utf8'));
const names = await readdir('.local/version-data/runs');
const matches = names.filter(name => name.startsWith(version + '-'));
if (matches.length !== 1) { throw Error('Expected one isolated exact-version extraction.'); }
const output = path.resolve('.local/m3-boundary'); const codecs = path.join(output, 'codecs');
await mkdir(codecs, { recursive: true });
const evidence = await collectResourceCodecs({ root: process.cwd(), input,
  extraction: path.resolve('.local/version-data/runs', matches[0]), output: path.join(output, 'probe'),
  java: path.join(process.env.JAVA_HOME, 'bin', process.platform === 'win32' ? 'java.exe' : 'java'), cache: path.resolve('.local/version-data/downloads') });
await writeFile(path.join(codecs, version + '.json'), canonical(evidence));
const archived = JSON.parse(await readFile('data/version-data/resource-codecs/' + version + '.json', 'utf8'));
if (canonical(evidence) !== canonical(archived)) { throw Error('Official Codec evidence changed; review and regenerate the exact-version fixtures.'); }
const derived = path.join(output, 'bundles');
await buildM3Data(process.cwd(), { source: path.join(summary.evidence, 'source'), editor: '.local/version-data/editor-bundles', destination: derived, versions: [version], codecs });
const result = await validateDefaultResources(path.join(summary.evidence, 'source'), derived, [version]);
await writeFile(path.join(output, 'default-validation.json'), JSON.stringify(result, null, 2) + '\n');
if (result.failures.length) { throw Error('Official default resource regression failed.'); }
console.log(JSON.stringify(result.summary));
