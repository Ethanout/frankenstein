import { LineIndex, SourceMap, type MappingSegment, type SourceRange } from '../model/source.js';
import type { FileInput } from '../model/project.js';
import { trimFunctionStart, trimFunctionEnd } from './lexical.js';

export interface LogicalCommand {
  line: number;
  endLine: number;
  range: SourceRange;
  text: string;
  map: SourceMap;
  kind: 'command' | 'comment' | 'blank';
  unfinishedContinuation: boolean;
}

/** Function loading trims each physical line and concatenates explicit continuations without inserting spaces.
 * Final-line trailing spaces stay available to editor queries; function analysis trims them before parsing. */
export function commandFragments(file: FileInput): LogicalCommand[] {
  const index = new LineIndex(file.text);
  const fragments: LogicalCommand[] = [];
  for (let line = 0; line < index.starts.length; line++) {
    const firstLine = line;
    const segments: MappingSegment[] = [];
    let text = '';
    let continued = false;
    do {
      const range = index.lineRange(line);
      const raw = file.text.slice(range.start, range.end);
      const left = trimFunctionStart(raw); const trimmed = trimFunctionEnd(left);
      const sourceStart = range.start + raw.length - left.length;
      continued = trimmed.endsWith('\\');
      const content = continued ? trimmed.slice(0, -1) : left;
      const start = text.length;
      text += content;
      segments.push({ generated: { start, end: text.length }, precision: 'exact',
        sources: [{ uri: file.uri, range: { start: sourceStart, end: sourceStart + content.length } }] });
      if (!continued || line + 1 === index.starts.length) { break; }
      line++;
    } while (true);
    fragments.push({ line: firstLine, endLine: line, range: { start: index.lineRange(firstLine).start, end: index.lineRange(line).end },
      text, map: new SourceMap(segments), kind: !text ? 'blank' : text.startsWith('#') ? 'comment' : 'command', unfinishedContinuation: continued });
  }
  return fragments;
}

/** Removed indentation and continuation characters do not have an unambiguous logical cursor. */
export function fragmentOffset(fragment: Pick<LogicalCommand, 'map'>, offset: number): number | undefined {
  const matches = fragment.map.segments.filter(segment => segment.precision === 'exact').flatMap(segment => segment.sources.flatMap(source =>
    source.range.start <= offset && offset <= source.range.end
      ? [segment.generated.start + offset - source.range.start] : []));
  const unique = [...new Set(matches)];
  return unique.length === 1 ? unique[0] : undefined;
}
