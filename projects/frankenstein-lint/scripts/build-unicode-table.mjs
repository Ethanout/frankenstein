import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const first = await readFile('.local/m2/unicode-names-21.json'); const second = await readFile('.local/m2/unicode-names-25.json');
const base = JSON.parse(first); const next = JSON.parse(second);
const names25 = Object.fromEntries(Object.entries(next.names).filter(([name, value]) => base.names[name] !== value));
const removed25 = Object.keys(base.names).filter(name => next.names[name] === undefined);
const result = { source: 'java.lang.Character.getName / codePointOf; Java21 and Java25',
  evidence: { java21: createHash('sha256').update(first).digest('hex'), java25: createHash('sha256').update(second).digest('hex') },
  names: base.names, names25, removed25, generated21: base.generated, generated25: next.generated };
await writeFile('src/data/unicode-names.json', JSON.stringify(result) + '\n');
process.stdout.write(JSON.stringify({ base: Object.keys(base.names).length, additional: Object.keys(names25).length, removed: removed25.length }) + '\n');
