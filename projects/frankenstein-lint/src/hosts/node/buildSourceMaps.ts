import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import type { FileInput } from '../../model/project.js';
import type { MappingSegment } from '../../model/source.js';
import { generatedSourceMap } from '../../project/generatedMappings.js';

const key = (filename: string) => process.platform === 'win32' ? path.resolve(filename).toLowerCase() : path.resolve(filename);

/** Compiler paths only resolve to saved inputs in this exact build snapshot. */
export function buildSourceMappings(raw: unknown, file: FileInput, sources: FileInput[]): MappingSegment[] {
  if (raw === undefined) { return []; }
  if (!Array.isArray(raw) || raw.length > 200000) { throw Error('Invalid compiler source mappings.'); }
  const inputs = new Map(sources.flatMap(source => { try { return [[key(fileURLToPath(source.uri)), source] as const]; } catch { return []; } }));
  const segments: MappingSegment[] = raw.map(segment => {
    if (!segment || !Array.isArray(segment.sources) || segment.sources.length > 100) { throw Error('Invalid compiler source mapping.'); }
    const locations = segment.sources.flatMap((origin: { path?: unknown; sha256?: unknown; range?: unknown }) => {
      if (!origin || typeof origin.path !== 'string' || typeof origin.sha256 !== 'string') { throw Error('Invalid compiler source identity.'); }
      const source = inputs.get(key(origin.path));
      if (!source) { return []; }
      if (createHash('sha256').update(source.text).digest('hex') !== origin.sha256) { throw Error('Build mapping source changed during compilation.'); }
      return [{ uri: source.uri, range: origin.range as MappingSegment['generated'] }];
    });
    return { generated: segment.generated, precision: locations.length ? segment.precision : 'generated', sources: locations };
  });
  generatedSourceMap({ ...file, generated: { identity: '', mappings: segments } }, sources);
  return segments;
}
