import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const project = fileURLToPath(new URL('../', import.meta.url));
const run = path.resolve(project, process.argv[2]);
const java = path.resolve(project, process.argv[3]);
const output = path.join(project, '.local/m2/official-26.3');
await mkdir(output, { recursive: true });
const jars = [];
const pending = ['libraries', 'versions'].map(name => path.join(run, name));
while (pending.length) {
  const directory = pending.pop();
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const filename = path.join(directory, entry.name);
    if (entry.isDirectory()) { pending.push(filename); }
    else if (entry.name.endsWith('.jar')) { jars.push(filename); }
  }
}
async function execute(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: run, windowsHide: true });
    let text = '';
    child.stdout.on('data', bytes => { text = (text + bytes).slice(-65536); });
    child.stderr.on('data', bytes => { text = (text + bytes).slice(-65536); });
    const timer = setTimeout(() => child.kill(), 120000);
    child.on('error', reject);
    child.on('close', code => { clearTimeout(timer); code === 0 ? resolve(text) : reject(Error(text)); });
  });
}
const classpath = jars.sort().join(path.delimiter);
const compile = await execute(path.join(path.dirname(java), 'javac' + (process.platform === 'win32' ? '.exe' : '')),
  ['-encoding', 'UTF-8', '-cp', classpath, '-d', output, path.join(project, 'tools/version-data/CommandProbe.java')]);
await writeFile(path.join(output, 'compile.log'), compile);
const cases = ['say hello', 'scoreboard players set #a demo 1', 'scoreboard players set #a demo nope',
  'execute as @s run say hi', 'give @s minecraft:stick[minecraft:custom_data={demo:{x:1}}]',
  'compute default integer demo:foo/count', 'tp @s ~ ~ ~', 'tp @s ~ ^ ~', 'execute run', 'say'];
const input = path.join(output, 'input.json'); const result = path.join(output, 'result.json');
await writeFile(input, JSON.stringify(cases));
const log = await execute(java, ['-cp', output + path.delimiter + classpath, 'CommandProbe', input, result]);
await writeFile(path.join(output, 'probe.log'), log);
process.stdout.write(await readFile(result, 'utf8'));
