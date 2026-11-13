import { rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(fileURLToPath(new URL('../dist', import.meta.url)));
// tsc does not remove outputs of moved sources. Preserve root-level bundles and local VSIX files.
for (const name of ['src', 'test', 'tools', 'data']) {
  const generated = path.resolve(root, name);
  if (path.dirname(generated) !== root) { throw Error('生成目录不在dist内。'); }
  await rm(generated, { recursive: true, force: true });
}
