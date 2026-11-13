import { SourceMap, type SourceRange } from '../model/source.js';
import type { FileInput } from '../model/project.js';

const validRange = (range: SourceRange, length: number) => !!range && Number.isSafeInteger(range.start) && Number.isSafeInteger(range.end)
  && range.start >= 0 && range.end >= range.start && range.end <= length;

/** Revalidate serializable mappings at both host and service boundaries. */
export function generatedSourceMap(file: FileInput, sources: readonly Pick<FileInput, 'uri' | 'text'>[]): SourceMap | undefined {
  const segments = file.generated?.mappings;
  if (segments === undefined) { return undefined; }
  if (!Array.isArray(segments) || segments.length > 200000) { throw Error('Invalid generated source map.'); }
  const documents = new Map(sources.map(source => [source.uri, source.text]));
  for (const segment of segments) {
    if (!validRange(segment.generated, file.text.length) || !['exact', 'approximate', 'hole', 'generated'].includes(segment.precision)
      || !Array.isArray(segment.sources) || segment.sources.length > 100) { throw Error('Invalid generated mapping segment.'); }
    for (const location of segment.sources) {
      const text = documents.get(location.uri);
      if (text === undefined || !validRange(location.range, text.length)) { throw Error('Invalid generated source location.'); }
      if (segment.precision === 'exact' && file.text.slice(segment.generated.start, segment.generated.end) !== text.slice(location.range.start, location.range.end)) {
        throw Error('Exact generated mapping does not preserve source text.');
      }
    }
    if (segment.precision === 'exact' && segment.sources.length !== 1) { throw Error('Exact generated mapping must have one source.'); }
  }
  return new SourceMap(segments);
}
