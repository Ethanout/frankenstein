import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import path from 'node:path';
import assert from 'node:assert/strict';

const root = process.cwd();
const jdk = process.env.FRANK_JDK25 ?? '.local/jdk25/zulu25.38.109-ca-jdk25.0.5.0.3-win_x64';
const javap = path.resolve(jdk, 'bin', process.platform === 'win32' ? 'javap.exe' : 'javap');
const lock = JSON.parse(await readFile('data/version-data/inputs.lock.json', 'utf8'));
const extraction = JSON.parse(await readFile('data/version-data/m1-build-evidence.json', 'utf8'));
const sha = value => createHash('sha256').update(value).digest('hex');
const output = '.local/m5/bytecode'; await mkdir(output, { recursive: true });
const execute = args => new Promise((resolve, reject) => {
  const child = spawn(javap, args, { windowsHide: true }); let stdout = ''; let stderr = '';
  child.stdout.on('data', bytes => { stdout += bytes; }); child.stderr.on('data', bytes => { stderr += bytes; });
  const timeout = setTimeout(() => child.kill(), 60000);
  child.on('error', reject); child.on('close', code => { clearTimeout(timeout); code === 0 ? resolve(stdout) : reject(Error(stderr)); });
});
const results = [];
for (const target of lock.targets) {
  const mappingBytes = target.mappings ? await readFile('.local/version-data/downloads/' + target.mappings.sha1 + '.mappings.txt') : undefined;
  if (mappingBytes) { assert.equal(createHash('sha1').update(mappingBytes).digest('hex'), target.mappings.sha1); }
  const mappings = mappingBytes?.toString('utf8').split(/\r?\n/) ?? [];
  const name = logical => mappings.find(line => line.startsWith(logical + ' -> '))?.split(' -> ')[1]?.slice(0, -1) ?? logical;
  const method = (logical, signature) => {
    const start = mappings.findIndex(line => line.startsWith(logical + ' -> '));
    if (start < 0) { return signature.split('(')[0].split(' ').at(-1); }
    for (let index = start + 1; index < mappings.length && /^(?:\s|#)/.test(mappings[index]); index++) {
      if (mappings[index].includes(signature + ' -> ')) { return mappings[index].split(' -> ')[1]; }
    }
    throw Error('Missing mapped method: ' + logical + '.' + signature);
  };
  const field = (logical, signature) => {
    const start = mappings.findIndex(line => line.startsWith(logical + ' -> '));
    if (start < 0) { return signature.split(' ').at(-1); }
    for (let index = start + 1; index < mappings.length && /^(?:\s|#)/.test(mappings[index]); index++) {
      if (mappings[index].trim().startsWith(signature + ' -> ')) { return mappings[index].split(' -> ')[1]; }
    }
    throw Error('Missing mapped field: ' + logical + '.' + signature);
  };
  const run = extraction.versions.find(version => version.id === target.id)?.evidence;
  assert(run, target.id + ': missing extraction');
  const jar = path.join(root, run, 'versions', target.id, 'server-' + target.id + '.jar');
  const returnClass = name('net.minecraft.server.commands.ReturnCommand$ReturnFromCommandCustomModifier');
  const frameClass = name('net.minecraft.commands.execution.Frame');
  const discard = method('net.minecraft.commands.execution.Frame', 'void discard()');
  const bytecode = await execute(['-p', '-c', '-classpath', jar, returnClass]);
  const discardAt = bytecode.indexOf('Method ' + frameClass.replaceAll('.', '/') + '.' + discard + ':()V');
  const nextStageAt = bytecode.indexOf('ContextChain.nextStage:');
  assert(discardAt >= 0 && nextStageAt > discardAt, target.id + ': return-run discard order changed');
  await writeFile(path.join(output, target.id + '-return.txt'), bytecode);
  const callbacks = await execute(['-p', '-c', '-classpath', jar, name('net.minecraft.commands.CommandResultCallback')]);
  await writeFile(path.join(output, target.id + '-callbacks.txt'), callbacks);
  const functions = await execute(['-p', '-c', '-classpath', jar, name('net.minecraft.server.commands.FunctionCommand')]);
  const callFunction = await execute(['-p', '-c', '-classpath', jar, name('net.minecraft.commands.execution.tasks.CallFunction')]);
  const frameControl = method('net.minecraft.commands.execution.Frame', 'net.minecraft.commands.execution.Frame$FrameControl frameControl()');
  const ownFrameControl = method('net.minecraft.commands.execution.ExecutionContext', 'net.minecraft.commands.execution.Frame$FrameControl frameControlForDepth(int)');
  assert(callFunction.includes('Method ' + frameClass.replaceAll('.', '/') + '.' + frameControl + ':()')
    && callFunction.includes('.' + ownFrameControl + ':(I)') && callFunction.includes('ifeq'), target.id + ': function frame-control choice changed');
  const accumulator = name('net.minecraft.server.commands.FunctionCommand$1Accumulator').replaceAll('.', '/');
  const sum = field('net.minecraft.server.commands.FunctionCommand$1Accumulator', 'int sum');
  const anyResult = field('net.minecraft.server.commands.FunctionCommand$1Accumulator', 'boolean anyResult');
  assert(functions.includes(accumulator + '.' + sum + ':I') && functions.includes(accumulator + '.' + anyResult + ':Z'), target.id + ': tag result accumulator changed');
  await writeFile(path.join(output, target.id + '-functions.txt'), functions);
  await writeFile(path.join(output, target.id + '-call-function.txt'), callFunction);
  results.push({ version: target.id, officialServerSha1: target.server.sha1, mappingsSha1: target.mappings?.sha1,
    extractedServerSha256: sha(await readFile(jar)), returnRunBytecodeSha256: sha(bytecode), callbacksBytecodeSha256: sha(callbacks),
    functionQueueBytecodeSha256: sha(functions), functionCallBytecodeSha256: sha(callFunction),
    checked: { returnRunDiscardsFrameBeforeNestedContext: true, functionFrameControlChoice: true, tagResultAccumulator: true },
    execution: 'javap-only; no server, world, EULA acceptance or command execution' });
}
assert.equal(results.length, 19);
await mkdir('data/m5', { recursive: true });
await writeFile('data/m5/official-semantics.json', JSON.stringify({ formatVersion: 1, date: new Date().toISOString(),
  sourceLock: sha(await readFile('data/version-data/inputs.lock.json')), mode: 'official-classfile-inspection', results,
  limits: ['This is classfile behavior evidence, not an in-world execution test.', 'World-dependent guards and callback eligibility remain conservative branches.'] }, null, 2) + '\n');
console.log(JSON.stringify({ versions: results.length, returnRunDiscardOrder: 'verified', gameExecution: false }));
