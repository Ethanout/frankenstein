import { VersionGrammarLoader } from '../../src/hosts/node/versionGrammar.js';
import { VersionStore } from '../../src/hosts/node/versionStore.js';
import { fileURLToPath } from 'node:url';

const loader = new VersionGrammarLoader(new VersionStore(fileURLToPath(new URL('../../../data/version-data/m2-builtin', import.meta.url))));
export async function loadTarget(version: string) {
  const loaded = await loader.load(version);
  if (!loaded.grammar) { throw Error(loaded.reason); }
  return loaded.grammar;
}
const loaded = await loader.load('1.21.4');
if (!loaded.grammar) { throw Error(loaded.reason); }
export const grammar = loaded.grammar;
