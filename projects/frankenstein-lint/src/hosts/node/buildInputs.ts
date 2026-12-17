import { createHash } from 'node:crypto';
import { lstat, readdir } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { Minimatch } from 'minimatch';

export interface BuildInputScope {
  exclude?: string;
  generated(uri: string): boolean;
  ignored?(uri: string, isDirectory?: boolean): boolean;
  maxFiles: number;
}

/** Detects additions, removals and edits to local inputs, including non-text assets. */
export async function captureBuildInputs(root: string, scope: BuildInputScope): Promise<string> {
  const hash = createHash('sha256'); const pending = [root]; let count = 0; let visited = 0;
  const excluded = scope.exclude && new Minimatch(scope.exclude, { dot: true });
  while (pending.length) {
    const parent = pending.pop()!;
    const entries = (await readdir(parent, { withFileTypes: true })).sort((left, right) => left.name.localeCompare(right.name, 'en'));
    for (const entry of entries) {
      if (++visited > scope.maxFiles * 8 + 1024) { throw Error('Build input traversal exceeds the snapshot budget.'); }
      const filename = path.join(parent, entry.name);
      const relative = path.relative(root, filename).split(path.sep).join('/');
      const uri = pathToFileURL(filename).toString();
      if (scope.ignored?.(uri, entry.isDirectory()) || scope.generated(uri) || excluded
        && (excluded.match(relative) || entry.isDirectory() && excluded.match(relative + '/'))) { continue; }
      if (entry.isDirectory()) { hash.update(JSON.stringify([relative, 'directory'])); pending.push(filename); continue; }
      if (++count > scope.maxFiles) { throw Error('Build input count exceeds the snapshot budget.'); }
      const stat = await lstat(filename, { bigint: true });
      hash.update(JSON.stringify([relative, stat.size.toString(), stat.mtimeNs.toString(), stat.ctimeNs.toString(), stat.ino.toString(), stat.mode.toString()]));
    }
  }
  return hash.digest('hex');
}
