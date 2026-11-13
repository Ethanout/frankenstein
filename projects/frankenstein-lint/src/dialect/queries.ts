import type { DialectCommand } from './model.js';
import type { SourceRange } from '../model/source.js';

/** A dynamic argument can change every following argument boundary. */
export function staticCommandText(command: DialectCommand): string {
  return command.text.slice(0, command.holes[0]?.range.start ?? command.text.length);
}

export function dynamicCursor(command: DialectCommand, offset: number): boolean {
  return !!command.holes.length && offset >= command.holes[0]!.range.start;
}

/** Approximate and generated ranges can navigate, but cannot classify source tokens. */
export function exactLocations(command: DialectCommand, range: SourceRange) {
  return command.map.segments.flatMap(segment => {
    if (segment.precision !== 'exact') { return []; }
    const start = Math.max(range.start, segment.generated.start); const end = Math.min(range.end, segment.generated.end);
    if (start >= end) { return []; }
    return segment.sources.map(source => ({ uri: source.uri, range: { start: source.range.start + start - segment.generated.start,
      end: source.range.start + end - segment.generated.start } }));
  });
}
