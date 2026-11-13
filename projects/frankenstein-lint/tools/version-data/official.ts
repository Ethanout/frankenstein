import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { download, digest, type Download } from './download.js';

export interface OfficialInput {
  id: string; type: 'release' | 'snapshot'; metadata: Download; server: Download;
  mappings?: Download; javaMajor: number; features: string[];
}
export interface InputLock { formatVersion: 1; manifest: Download; targets: OfficialInput[] }
const manifestUrl = 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json';

export function validateInputLock(value: unknown): InputLock {
  const lock = value as InputLock;
  if (!lock || lock.formatVersion !== 1 || !Array.isArray(lock.targets) || lock.targets.length > 1000) { throw Error('未知或无效官方输入锁。'); }
  const ids = new Set<string>();
  const validDownload = (input: Download, metadata = false): boolean => {
    if (!input || !/^[a-f0-9]{40}$/.test(input.sha1 ?? '')) { return false; }
    const url = new URL(input.url);
    return url.protocol === 'https:' && (metadata ? url.hostname === 'piston-meta.mojang.com' : url.hostname === 'piston-data.mojang.com')
      && (metadata || Number.isInteger(input.size) && input.size! > 0 && input.size! <= 512 * 1024 * 1024);
  };
  for (const input of lock.targets) {
    if (!/^[0-9][0-9A-Za-z._-]{0,63}$/.test(input.id) || ids.has(input.id) || !['release','snapshot'].includes(input.type)
      || !Number.isInteger(input.javaMajor) || input.javaMajor < 21 || input.javaMajor > 100 || !Array.isArray(input.features)
      || !input.features.every(f => typeof f === 'string') || !validDownload(input.metadata, true) || !validDownload(input.server)
      || input.mappings && !validDownload(input.mappings)) { throw Error(`官方输入锁条目无效：${input?.id}`); }
    ids.add(input.id);
  }
  return lock;
}

export async function lockInputs(ids: string[], cache: string, output: string): Promise<InputLock> {
  const response = await fetch(manifestUrl, { signal: AbortSignal.timeout(30000) });
  if (!response.ok) { throw Error(`官方清单读取失败：${response.status}`); }
  const bytes = new Uint8Array(await response.arrayBuffer());
  const manifest = JSON.parse(new TextDecoder().decode(bytes));
  const targets: OfficialInput[] = [];
  for (const id of ids) {
    const version = manifest.versions.find((v: any) => v.id === id);
    if (!version) { throw Error(`官方清单没有精确版本：${id}`); }
    const file = path.join(cache, 'metadata', `${version.sha1}.json`);
    await download({ url: version.url, sha1: version.sha1 }, file);
    const metadata = JSON.parse(await readFile(file, 'utf8'));
    if (metadata.id !== id || !metadata.downloads?.server || !Number.isInteger(metadata.javaVersion?.majorVersion)) { throw Error(`官方元数据缺少服务器或 Java 版本：${id}`); }
    if (!['release', 'snapshot'].includes(version.type)) { throw Error(`不支持的官方发布类型：${version.type}`); }
    targets.push({ id, type: version.type, metadata: { url: version.url, sha1: version.sha1 }, server: metadata.downloads.server,
      mappings: metadata.downloads.server_mappings, javaMajor: metadata.javaVersion.majorVersion, features: ['vanilla'] });
  }
  const lock: InputLock = { formatVersion: 1, manifest: { url: manifestUrl, sha256: digest(bytes), size: bytes.length }, targets };
  await mkdir(path.dirname(output), { recursive: true }); await writeFile(output, JSON.stringify(lock, null, 2) + '\n');
  return validateInputLock(lock);
}
