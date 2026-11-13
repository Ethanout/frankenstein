import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import type { Externals } from '@spyglassmc/core';

const unavailable = async (): Promise<never> => { throw new Error('命令数据加载不支持此操作。'); };

/** A private HTTP response cache under extension storage, consumed through Spyglass's public API. */
class SummaryCache implements Cache {
  constructor(private readonly root: URL) {}

  private location(request: RequestInfo | URL): URL {
    const url = request instanceof Request ? request.url : String(request);
    return new URL(`${createHash('sha256').update(url).digest('hex')}.json`, this.root);
  }

  async match(request: RequestInfo | URL): Promise<Response | undefined> {
    try {
      const entry = JSON.parse(await readFile(this.location(request), 'utf8'));
      if (typeof entry.body !== 'string' || !Array.isArray(entry.headers)) { return undefined; }
      return new Response(entry.body, { headers: entry.headers });
    } catch { return undefined; } // An unreadable or corrupt cache must not prevent a fresh download.
  }

  async put(request: RequestInfo | URL, response: Response): Promise<void> {
    if (!response.ok) { return; }
    const entry = { headers: [...response.headers], body: await response.text() };
    await mkdir(this.root, { recursive: true });
    await writeFile(this.location(request), JSON.stringify(entry), 'utf8');
  }

  add = unavailable;
  addAll = unavailable;
  delete = unavailable;
  keys = unavailable;
  matchAll = unavailable;
}

/** Expose only the operations the public summary loader needs. */
export function summaryExternals(cacheRoot: string): Externals {
  const cache = new SummaryCache(new URL(cacheRoot));
  return {
    archive: { decompressBall: unavailable },
    error: { createKind: (_kind, message) => new Error(message), isKind: () => false },
    fs: { chmod: unavailable, mkdir: unavailable, readdir: unavailable, readFile: unavailable, rm: unavailable,
      showFile: unavailable, stat: unavailable, unlink: unavailable, writeFile: unavailable },
    web: { getCache: async () => cache },
  };
}
