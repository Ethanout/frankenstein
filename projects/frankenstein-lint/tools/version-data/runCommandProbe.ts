import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import path from 'node:path';
import { validateInputLock } from './official.js';
import { selectJava } from './process.js';
import { collectCommandProbe } from './collectProbe.js';

const root = process.cwd();
const { positionals, values } = parseArgs({ allowPositionals: true, options: {
  source: { type: 'string', default: '.local/version-data/release-candidate' }, extraction: { type: 'string' }, java: { type: 'string' },
  output: { type: 'string', default: '.local/m2/official' }, lock: { type: 'string', default: 'data/version-data/inputs.lock.json' },
} });
const version = positionals[0] ?? '26.3';
const lock = validateInputLock(JSON.parse(await readFile(values.lock!, 'utf8')));
const target = lock.targets.find(entry => entry.id === version); if (!target) { throw Error('版本不在输入锁中。'); }
let extraction = values.extraction;
if (!extraction) {
  const prior = JSON.parse(await readFile('data/version-data/m1-build-evidence.json', 'utf8'));
  extraction = prior.versions.find((entry: { id: string }) => entry.id === version)?.evidence;
}
if (!extraction) { throw Error('需要 --extraction 指定已提取的官方运行目录。'); }
const selected = values.java ?? positionals[1] ?? process.env['FRANK_JAVA' + target.javaMajor];
const java = await selectJava(target.javaMajor, selected ? { [target.javaMajor]: selected } : {});
process.stdout.write(JSON.stringify(await collectCommandProbe({ root, input: target, source: path.resolve(values.source!),
  extraction: path.resolve(extraction), java, output: path.resolve(values.output!, version), cache: path.join(root, '.local/version-data/downloads') })) + '\n');
