import { readdir, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runProcess } from './process.js';

export async function runCodecProbe(directory: string, java: string, source = fileURLToPath(new URL('../../../tools/version-data/CodecProbe.java', import.meta.url))): Promise<unknown[]> {
  const jars: string[] = []; const pending = [path.join(directory, 'libraries'), path.join(directory, 'versions')];
  while (pending.length) {
    const parent = pending.pop()!;
    for (const entry of await readdir(parent, { withFileTypes: true })) {
      const filename = path.join(parent, entry.name);
      if (entry.isDirectory()) { pending.push(filename); } else if (entry.name.endsWith('.jar')) { jars.push(filename); }
    }
  }
  const output = path.join(directory, 'codec-probe'); await mkdir(output, { recursive: true });
  const classpath = jars.sort().join(path.delimiter);
  await runProcess(path.join(path.dirname(java), process.platform === 'win32' ? 'javac.exe' : 'javac'), ['-encoding','UTF-8','-cp',classpath,'-d',output,source], { log: path.join(output, 'compile.log') });
  const resultFile = path.join(output, 'results.json');
  await runProcess(java, ['-cp', output + path.delimiter + classpath, 'CodecProbe', resultFile], { cwd: directory, log: path.join(output, 'probe.log') });
  const results = JSON.parse(await readFile(resultFile, 'utf8'));
  await writeFile(path.join(output, 'invocation.json'), JSON.stringify({ kind: 'dedicated-codec-probe', source: 'tools/version-data/CodecProbe.java', types: ['minecraft:custom_data','loot_table','density_function'] }, null, 2));
  return results;
}
