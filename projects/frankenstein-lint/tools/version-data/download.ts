import { createHash, randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, rename, rm, readFile } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { Readable, Transform } from 'node:stream';
import path from 'node:path';

export const digest = (bytes: string | Uint8Array, algorithm = 'sha256'): string => createHash(algorithm).update(bytes).digest('hex');
export interface Download { url: string; sha1?: string; sha256?: string; size?: number }

/** Verify both cached and downloaded bytes; incomplete responses never become cache entries. */
export async function download(input: Download, filename: string, signal?: AbortSignal): Promise<{ sha256: string; size: number }> {
  const verify = (bytes: Uint8Array) => {
    if (input.size !== undefined && bytes.length !== input.size) { throw Error(`下载大小不符：${input.url}`); }
    if (input.sha1 && digest(bytes, 'sha1') !== input.sha1) { throw Error(`官方 SHA-1 不符：${input.url}`); }
    if (input.sha256 && digest(bytes) !== input.sha256) { throw Error(`SHA-256 不符：${input.url}`); }
    return { sha256: digest(bytes), size: bytes.length };
  };
  try { return verify(await readFile(filename)); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') { throw error; } }
  await mkdir(path.dirname(filename), { recursive: true });
  const temporary = `${filename}.${randomUUID()}.part`;
  try {
    const response = await fetch(input.url, { signal: AbortSignal.any([signal ?? new AbortController().signal, AbortSignal.timeout(600000)]) });
    if (!response.ok || !response.body) { throw Error(`下载失败：HTTP ${response.status} ${input.url}`); }
    let received = 0;
    const guard = new Transform({ transform(chunk: Buffer, _encoding, done) {
      received += chunk.length;
      if (received > (input.size ?? 512 * 1024 * 1024)) { done(Error('下载响应超过声明大小或 512 MiB 限制。')); }
      else { done(null, chunk); }
    } });
    await pipeline(Readable.fromWeb(response.body as any), guard, createWriteStream(temporary));
    const result = verify(await readFile(temporary));
    await rename(temporary, filename); return result;
  } finally { await rm(temporary, { force: true }); }
}
