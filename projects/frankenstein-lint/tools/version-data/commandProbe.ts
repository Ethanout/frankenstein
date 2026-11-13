import { readFile, writeFile, readdir, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { runProcess } from './process.js';
import { download } from './download.js';
import type { Download } from './download.js';

interface Symbols { classes: Record<string, string>; methods: Record<string, string>; fields: Record<string, string> }
export function mappingSymbols(text: string): Symbols {
  const result: Symbols = { classes: {}, methods: {}, fields: {} }; let current = '';
  for (const line of text.split(/\r?\n/)) {
    const cls = /^(\S+) -> (\S+):$/.exec(line);
    if (cls) { result.classes[cls[1]!] = cls[2]!; current = cls[2]!; continue; }
    const member = /^\s+(?:\d+:\d+:)?\S+ ([^ ]+) -> (\S+)$/.exec(line);
    if (!member || !current) { continue; }
    const method = /^([^(:]+)\(([^)]*)\)/.exec(member[1]!);
    if (method) { result.methods[`${current}:${method[1]}:${method[2] ? method[2].split(',').length : 0}`] = member[2]!; }
    else { result.fields[`${current}:${member[1]}`] = member[2]!; }
  }
  return result;
}
export async function runCommandProbe(options: { directory: string; output: string; java: string; cases: string[]; argumentCases?: Record<string, string[]>; mappings?: Download; cache: string; sourceRoot?: string }): Promise<unknown> {
  await mkdir(options.output, { recursive: true });
  let symbols: Symbols = { classes: {}, methods: {}, fields: {} };
  if (options.mappings) {
    const filename = path.join(options.cache, `${options.mappings.sha1}.mappings.txt`);
    await download(options.mappings, filename);
    symbols = mappingSymbols(await readFile(filename, 'utf8'));
  }
  const jars: string[] = []; const pending = ['libraries', 'versions'].map(name => path.join(options.directory, name));
  while (pending.length) {
    const directory = pending.pop()!;
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const filename = path.join(directory, entry.name);
      if (entry.isDirectory()) { pending.push(filename); } else if (entry.name.endsWith('.jar')) { jars.push(filename); }
    }
  }
  const source = path.join(options.sourceRoot ?? path.resolve('tools/version-data'), 'ReflectiveCommandProbe.java');
  const graphs = path.join(options.sourceRoot ?? path.resolve('tools/version-data'), 'BrigadierGraphProbe.java');
  const symbolsFile = path.join(options.output, 'symbols.json'); const input = path.join(options.output, 'input.json');
  const output = path.join(options.output, 'result.json'); const classpath = jars.sort().join(path.delimiter);
  await writeFile(symbolsFile, JSON.stringify(symbols)); await writeFile(input, JSON.stringify({ commands: options.cases, arguments: options.argumentCases ?? {} }));
  await runProcess(path.join(path.dirname(options.java), process.platform === 'win32' ? 'javac.exe' : 'javac'),
    ['-encoding', 'UTF-8', '-cp', classpath, '-d', options.output, source, graphs], { log: path.join(options.output, 'compile.log') });
  await runProcess(options.java, ['-cp', options.output + path.delimiter + classpath, 'dev.frankenstein.probe.ReflectiveCommandProbe', symbolsFile, input, output],
    { cwd: options.directory, log: path.join(options.output, 'probe.log') });
  return JSON.parse(await readFile(output, 'utf8'));
}
