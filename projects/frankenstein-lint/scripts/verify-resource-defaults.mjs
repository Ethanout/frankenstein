import { parseArgs } from 'node:util';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { validateDefaultResources } from '../dist/tools/version-data/validateResources.js';

const { values } = parseArgs({ options: {
  source: { type: 'string', default: '.local/version-data/release-candidate' },
  derived: { type: 'string', default: 'data/version-data/m3-builtin' },
  output: { type: 'string', default: '.local/m3/default-validation.json' },
  version: { type: 'string', multiple: true },
} });
const result = await validateDefaultResources(values.source, values.derived, values.version);
await mkdir(path.dirname(values.output), { recursive: true });
await writeFile(values.output, JSON.stringify(result, null, 2) + '\n');
for (const item of result.summary) { console.log(JSON.stringify(item)); }
if (result.failures.length) { process.exitCode = 1; }
