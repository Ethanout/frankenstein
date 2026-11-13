import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { VersionStore } from '../../src/hosts/node/versionStore.js';
import { VersionGrammarLoader } from '../../src/hosts/node/versionGrammar.js';
import { resourceIdentity } from '../../src/project/resources.js';
import { canonicalType } from '../../src/project/resourceGraph.js';
import { parseDataDocument } from '../../src/structure/document.js';
import { validateStructure } from '../../src/structure/schema.js';
import type { DataIssue } from '../../src/structure/document.js';

/** Official generated defaults are regression cases, never a source of inferred required fields. */
export async function validateDefaultResources(source: string, derived: string, versions?: string[]) {
  const store = new VersionStore(source); const loader = new VersionGrammarLoader(new VersionStore(derived));
  const summary: { version: string; sourceIdentity: string; dataIdentity: string; checked: number; invalid: number; unchecked: number }[] = [];
  const failures: { version: string; filename: string; issues: DataIssue[] }[] = [];
  for (const version of versions ?? Object.keys((await store.index()).versions)) {
    const bundle = await store.load(version);
    const { grammar, reason, dataIdentity } = await loader.load(version); if (!grammar || !dataIdentity) { throw Error(reason); }
    let checked = 0; let invalid = 0; let unchecked = 0;
    for (const [filename, ref] of Object.entries(bundle.manifest.content)) {
      if (!filename.startsWith('data/') || !filename.endsWith('.json') || filename.includes('/datapacks/')) { continue; }
      const identity = resourceIdentity('file:///official/' + filename); if (!identity) { continue; }
      const schema = grammar.catalogs?.structures?.resources[canonicalType(identity.type)]?.schema;
      if (!schema) { throw Error('Missing exact resource description: ' + version + ' ' + identity.type); }
      const text = await readFile(path.join(source, 'objects', ref.sha256 + '.json'), 'utf8');
      const document = parseDataDocument(text); const result = validateStructure(document.root, schema);
      checked++; if (result.gaps.length) { unchecked++; }
      const issues = [...document.issues, ...result.issues];
      if (issues.length) { invalid++; failures.push({ version, filename, issues }); }
    }
    summary.push({ version, sourceIdentity: bundle.identity, dataIdentity, checked, invalid, unchecked });
  }
  return { mode: 'official-default-regression-not-completeness', summary, failures };
}
