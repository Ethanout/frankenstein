import { readFile, writeFile, readdir, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { mappingSymbols } from './commandProbe.js';
import { download } from './download.js';
import { runProcess } from './process.js';
import type { OfficialInput } from './official.js';
import { sha256 } from '../../src/version/validate.js';
import { compactSchema } from './compactSchema.js';
import type { FieldSchema } from '../../src/structure/schema.js';

/** Maintainer-only metadata extraction; ordinary editing never requires Java or game artifacts. */
export async function collectResourceCodecs(options: { root: string; input: OfficialInput; extraction: string; java: string; output: string; cache: string }): Promise<unknown> {
  const { root, input, extraction, java, output } = options;
  await mkdir(output, { recursive: true });
  let symbols = { classes: {}, methods: {}, fields: {} };
  if (input.mappings) {
    const filename = path.join(options.cache, input.mappings.sha1 + '.mappings.txt');
    await download(input.mappings, filename); symbols = mappingSymbols(await readFile(filename, 'utf8'));
  }
  const jars: string[] = []; const pending = ['libraries', 'versions'].map(name => path.join(extraction, name));
  while (pending.length) {
    const directory = pending.pop()!;
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const filename = path.join(directory, entry.name);
      if (entry.isDirectory()) { pending.push(filename); } else if (entry.name.endsWith('.jar')) { jars.push(filename); }
    }
  }
  const source = path.join(root, 'tools/version-data/ResourceCodecProbe.java');
  const probeSha256 = sha256(await readFile(source));
  const symbolsFile = path.join(output, 'symbols.json'); const resultFile = path.join(output, 'result.json');
  await writeFile(symbolsFile, JSON.stringify(symbols));
  const classpath = jars.sort().join(path.delimiter);
  await runProcess(path.join(path.dirname(java), process.platform === 'win32' ? 'javac.exe' : 'javac'),
    ['-encoding', 'UTF-8', '-cp', classpath, '-d', output, source], { log: path.join(output, 'compile.log') });
  await runProcess(java, ['-Xss8m', '-cp', output + path.delimiter + classpath, 'dev.frankenstein.probe.ResourceCodecProbe', symbolsFile, resultFile],
    { cwd: extraction, log: path.join(output, 'probe.log') });
  const result = JSON.parse(await readFile(resultFile, 'utf8'));
  const { definitions, ...metadata } = result;
  const resources = Object.fromEntries(Object.entries(result.resources as Record<string, FieldSchema>).map(([name, schema]) => [name, compactSchema({ ...schema, definitions })]));
  if (sha256(await readFile(source)) !== probeSha256) { throw Error('Codec probe source changed during extraction; no evidence was published.'); }
  const evidence = { ...metadata, resources, componentValues: compactSchema({ ...result.componentValues, definitions }), target: input.id, source: { serverSha1: input.server.sha1, mappingsSha1: input.mappings?.sha1, probeSha256 } };
  await writeFile(path.join(output, 'evidence.json'), JSON.stringify(evidence, null, 2) + '\n');
  return evidence;
}
