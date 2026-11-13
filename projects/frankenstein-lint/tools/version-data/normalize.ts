import { readFile, writeFile } from 'node:fs/promises';
import { buildBundle, writeIndex } from './build.js';
import type { Extraction } from './extract.js';
import path from 'node:path';

/** Rebuild only from explicitly selected, fingerprinted extraction runs. */
export async function normalizeExtractions(files: string[], output: string) {
  const built = []; const provenance = [];
  const seen = new Set<string>();
  for (const file of files) {
    const extraction: Extraction = JSON.parse(await readFile(file, 'utf8'));
    if (seen.has(extraction.input.id)) { throw Error(`重复归一化目标：${extraction.input.id}`); } seen.add(extraction.input.id);
    built.push(await buildBundle(extraction, output));
    provenance.push({ id: extraction.input.id, directory: extraction.directory, reportCount: extraction.reports.length });
  }
  const index = await writeIndex(output, built);
  await writeFile(path.join(output, 'build-summary.json'), JSON.stringify({ index, provenance }, null, 2) + '\n');
  return built;
}
