import { mkdir, mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { download, digest } from './download.js';
import { runProcess, selectJava } from './process.js';
import type { OfficialInput } from './official.js';

export const recipe = { id: 'bundled-server-data-main', version: 2,
  main: 'net.minecraft.data.Main', args: ['--reports', '--server'] };
export interface Extraction { input: OfficialInput; directory: string; serverSha256: string; reports: { path: string; sha256: string; size: number }[] }
export async function jsonFiles(root: string): Promise<string[]> {
  const result: string[] = []; const pending = [''];
  while (pending.length) {
    const relative = pending.pop()!;
    for (const entry of await readdir(path.join(root, relative), { withFileTypes: true })) {
      const name = path.posix.join(relative, entry.name);
      if (entry.isDirectory()) { pending.push(name); }
      else if (entry.isFile() && name.endsWith('.json')) { result.push(name); }
    }
  }
  return result.sort();
}

export async function extract(input: OfficialInput, cache: string, javaPaths: Record<number, string>, signal?: AbortSignal): Promise<Extraction> {
  const java = await selectJava(input.javaMajor, javaPaths);
  const metadataFile = path.resolve(cache, 'metadata', `${input.metadata.sha1}.json`);
  await download(input.metadata, metadataFile, signal);
  const metadata = JSON.parse(await readFile(metadataFile, 'utf8'));
  if (metadata.id !== input.id || metadata.javaVersion?.majorVersion !== input.javaMajor || metadata.downloads?.server?.sha1 !== input.server.sha1
    || metadata.downloads?.server?.url !== input.server.url || metadata.downloads?.server?.size !== input.server.size) { throw Error(`官方锁与元数据不符：${input.id}`); }
  const jar = path.resolve(cache, 'downloads', `${input.server.sha1}.jar`);
  const server = await download(input.server, jar, signal);
  const workRoot = path.resolve(cache, 'runs'); await mkdir(workRoot, { recursive: true });
  const directory = await mkdtemp(path.join(workRoot, `${input.id}-`));
  const output = path.join(directory, 'generated');
  const args = [`-DbundlerMainClass=${recipe.main}`, '-jar', jar, ...recipe.args, '--output', output];
  await writeFile(path.join(directory, 'invocation.json'), JSON.stringify({ javaMajor: input.javaMajor, recipe, args }, null, 2));
  await runProcess(java, args, { cwd: directory, log: path.join(directory, 'extract.log'), signal });
  const reports: Extraction['reports'] = [];
  for (const relative of await jsonFiles(output)) {
    const bytes = await readFile(path.join(output, relative)); JSON.parse(bytes.toString('utf8'));
    reports.push({ path: relative, sha256: digest(bytes), size: bytes.length });
  }
  if (!reports.some(r => r.path === 'reports/commands.json')) { throw Error(`提取未生成命令报告：${input.id} ${directory}`); }
  const result = { input, directory, serverSha256: server.sha256, reports };
  await writeFile(path.join(directory, 'extraction.json'), JSON.stringify(result, null, 2) + '\n');
  return result;
}
