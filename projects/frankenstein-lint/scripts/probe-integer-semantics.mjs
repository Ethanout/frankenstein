import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import path from 'node:path';
import assert from 'node:assert/strict';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const project = process.cwd(); const output = path.resolve('.local/m6/integer'); await mkdir(output, { recursive: true });
const jdk = path.resolve(process.env.FRANK_JDK25 ?? '.local/jdk25/zulu25.38.109-ca-jdk25.0.5.0.3-win_x64', 'bin');
const execute = (program, args) => new Promise((resolve, reject) => {
  const child = spawn(path.join(jdk, program + (process.platform === 'win32' ? '.exe' : '')), args, { cwd: output, windowsHide: true }); let stdout = ''; let stderr = '';
  child.stdout.on('data', bytes => stdout += bytes); child.stderr.on('data', bytes => stderr += bytes);
  const timer = setTimeout(() => child.kill(), 60000); child.on('error', reject);
  child.on('close', code => { clearTimeout(timer); code === 0 ? resolve(stdout) : reject(Error(stdout.slice(-3000) + stderr.slice(-3000))); });
});
await execute('javac', ['-encoding', 'UTF-8', '-d', output, path.resolve('tools/version-data/IntegerSemanticsProbe.java')]);
const lock = JSON.parse(await readFile('data/version-data/inputs.lock.json', 'utf8'));
const builds = JSON.parse(await readFile('data/version-data/m1-build-evidence.json', 'utf8'));
function floor(a, b) { const q = a / b; return a % b && (a < 0n) !== (b < 0n) ? q - 1n : q; }
const expected = (op, a, b) => {
  if (['/=', '%='].includes(op) && !b) return 'failure';
  const result = op === '+=' ? a + b : op === '-=' ? a - b : op === '*=' ? a * b : op === '/=' ? floor(a, b)
    : op === '%=' ? a - floor(a, b) * b : op === '<' ? a < b ? a : b : op === '>' ? a > b ? a : b : b;
  return String(BigInt.asIntN(32, result));
};
const results = [];
for (const target of lock.targets) {
  const mappingBytes = target.mappings && await readFile('.local/version-data/downloads/' + target.mappings.sha1 + '.mappings.txt');
  if (mappingBytes) assert.equal(createHash('sha1').update(mappingBytes).digest('hex'), target.mappings.sha1);
  const owner = mappingBytes?.toString('utf8').split(/\r?\n/).find(line => line.startsWith('net.minecraft.commands.arguments.OperationArgument -> '))?.split(' -> ')[1].slice(0, -1) ?? 'net.minecraft.commands.arguments.OperationArgument';
  const run = path.resolve(builds.versions.find(version => version.id === target.id).evidence); const jars = [];
  const pending = ['libraries', 'versions'].map(name => path.join(run, name));
  while (pending.length) { const directory = pending.pop(); for (const entry of await readdir(directory, { withFileTypes: true })) { const filename = path.join(directory, entry.name); if (entry.isDirectory()) pending.push(filename); else if (entry.name.endsWith('.jar')) jars.push(filename); } }
  const text = await execute('java', ['-cp', [output, ...jars.sort()].join(path.delimiter), 'frankprobe.IntegerSemanticsProbe', owner]);
  const rows = text.split(/\r?\n/).filter(line => line.startsWith('FRANK_RESULT\t'));
  assert.equal(rows.length, 8 * 12 * 12, target.id);
  for (const line of rows) { const [, op, a, b, result] = line.split('\t'); assert.equal(result, expected(op, BigInt(a), BigInt(b)), target.id + ': ' + line); }
  await writeFile(path.join(output, target.id + '.txt'), text);
  const jar = path.join(run, 'versions', target.id, 'server-' + target.id + '.jar');
  results.push({ version: target.id, cases: rows.length, result: 'matched', serverSha1: target.server.sha1, mappingsSha1: target.mappings?.sha1,
    extractedServerSha256: sha(await readFile(jar)), outputSha256: sha(text) });
  console.log(target.id + ': ' + rows.length + ' pure arithmetic cases matched');
}
await mkdir('data/m6', { recursive: true });
const evidence = { formatVersion: 1, mode: 'official-pure-arithmetic-invocation', date: new Date().toISOString(), probeSha256: sha(await readFile(path.join(project, 'tools/version-data/IntegerSemanticsProbe.java'))),
  sourceLockSha256: sha(await readFile('data/version-data/inputs.lock.json')), results, limits: ['No server/world or command execution.', 'Finite boundary corpus plus official arithmetic function invocation; not whole-world equivalence.'] };
await writeFile('data/m6/integer-semantics.json', JSON.stringify(evidence, null, 2) + '\n');
await writeFile('src/data/integer-semantics.json', JSON.stringify({ formatVersion: 1, evidenceSha256: sha(JSON.stringify(evidence)), versions: results.map(result => result.version), division: 'floor', modulo: 'floor-identity', bits: 32 }, null, 2) + '\n');
