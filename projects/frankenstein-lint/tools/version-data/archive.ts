import { gzipSync, gunzipSync } from 'node:zlib';
import { readFile, mkdir, writeFile, mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import { VersionStore, importVersionStore, boundedRead } from '../../src/hosts/node/versionStore.js';

const allowed = /^(?:index\.json|manifests\/[a-f0-9]{64}\.json|objects\/[a-f0-9]{64}\.json)$/;
function header(name: string, size: number): Buffer {
  const result = Buffer.alloc(512);
  result.write(name, 0, 100, 'utf8');
  for (const [offset, length, value] of [[100,8,420],[108,8,0],[116,8,0],[124,12,size],[136,12,0]]) { result.write(value!.toString(8).padStart(length! - 1, '0') + '\0', offset!, length!, 'ascii'); }
  result.fill(32, 148, 156); result[156] = 48; result.write('ustar\0', 257, 6); result.write('00', 263, 2);
  result.write([...result].reduce((sum, byte) => sum + byte, 0).toString(8).padStart(6, '0') + '\0 ', 148, 8);
  return result;
}
export async function packStore(directory: string, filename: string): Promise<void> {
  const store = new VersionStore(directory); const index = await store.index(); const names = new Set(['index.json']);
  for (const id of Object.keys(index.versions)) {
    const bundle = await store.load(id); names.add(`manifests/${bundle.identity}.json`);
    for (const ref of Object.values(bundle.manifest.content)) { names.add(`objects/${ref.sha256}.json`); }
  }
  const pieces: Buffer[] = [];
  for (const name of [...names].sort()) { const data = await readFile(path.join(directory, name)); pieces.push(header(name, data.length), data, Buffer.alloc((512 - data.length % 512) % 512)); }
  pieces.push(Buffer.alloc(1024)); await writeFile(filename, gzipSync(Buffer.concat(pieces), { level: 9 }));
}
export async function importArchive(filename: string, destination: string): Promise<void> {
  const bytes = await boundedRead(filename, 256 * 1024 * 1024);
  const tar = gunzipSync(bytes, { maxOutputLength: 512 * 1024 * 1024 });
  await mkdir(path.dirname(destination), { recursive: true });
  const staging = await mkdtemp(path.join(path.dirname(destination), '.frank-unpack-')); const names = new Set<string>();
  try {
    let offset = 0; let terminated = false;
    while (offset + 512 <= tar.length) {
      const block = tar.subarray(offset, offset + 512);
      if (block.every(byte => byte === 0)) {
        if (tar.length - offset < 1024 || tar.length % 512 || !tar.subarray(offset).every(byte => byte === 0)) { throw Error('tar 结束标记无效。'); }
        terminated = true; break;
      }
      const name = block.subarray(0, 100).toString('utf8').replace(/\0.*$/s, '');
      const sizeText = block.subarray(124, 136).toString('ascii').replace(/\0.*$/s, '').trim();
      if (!allowed.test(name) || names.has(name) || names.size >= 30000 || !/^[0-7]+$/.test(sizeText) || block[156] !== 48) { throw Error(`压缩包条目无效或重复：${name}`); }
      const expected = parseInt(block.subarray(148, 156).toString('ascii').replace(/\0.*$/s, '').trim(), 8);
      const checksum = [...block].reduce((sum, byte, i) => sum + (i >= 148 && i < 156 ? 32 : byte), 0);
      if (expected !== checksum) { throw Error('tar header 校验和不符。'); }
      const size = parseInt(sizeText, 8); if (size > 64 * 1024 * 1024 || offset + 512 + size > tar.length) { throw Error('tar 条目大小无效。'); }
      names.add(name); const output = path.join(staging, name); await mkdir(path.dirname(output), { recursive: true });
      await writeFile(output, tar.subarray(offset + 512, offset + 512 + size)); offset += 512 + Math.ceil(size / 512) * 512;
    }
    if (!terminated) { throw Error('tar 缺少结束标记或已截断。'); }
    if (!names.has('index.json')) { throw Error('压缩包没有 index.json。'); }
    await importVersionStore(staging, destination);
  } finally { await rm(staging, { recursive: true, force: true }); }
}
