import type { FileInput } from '../model/project.js';
import { mapLines, SourceMap, type MappingSegment } from '../model/source.js';
import { commandFragments, type LogicalCommand } from '../parser/fragments.js';
import type { FrankLine } from './logical.js';

/** Compose comment extraction with the ordinary function loader's continuation map. */
export function usageFragments(file: FileInput, lines: FrankLine[]): LogicalCommand[] {
  if (!lines.length) { return []; }
  const mapped = mapLines({ ...file, language: 'mcfunction' }, lines);
  return commandFragments({ ...file, text: mapped.text }).map(fragment => {
    const segments: MappingSegment[] = [];
    for (const inner of fragment.map.segments) {
      for (const source of inner.sources) {
        for (const outer of mapped.map.segments) {
          const start = Math.max(source.range.start, outer.generated.start); const end = Math.min(source.range.end, outer.generated.end);
          if (start > end || start === end && source.range.start !== source.range.end) { continue; }
          segments.push({ generated: { start: inner.generated.start + start - source.range.start, end: inner.generated.start + end - source.range.start }, precision: 'exact', sources: outer.sources.map(location => ({ uri: location.uri, range: { start: location.range.start + start - outer.generated.start, end: location.range.start + end - outer.generated.start } })) });
        }
      }
    }
    const map = new SourceMap(segments); const locations = map.locations({ start: 0, end: fragment.text.length });
    return { ...fragment, map, range: { start: locations[0]?.range.start ?? 0, end: locations.at(-1)?.range.end ?? 0 } };
  });
}
