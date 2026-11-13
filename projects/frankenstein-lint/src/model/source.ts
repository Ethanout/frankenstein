/** All public source coordinates are half-open UTF-16 offsets. */
export interface SourceRange { start: number; end: number }
export interface SourceLocation { uri: string; range: SourceRange }
export interface SourceDocument { uri: string; text: string; version: number; language: string }
export interface Position { line: number; character: number }

export class LineIndex {
  readonly starts = [0];
  private readonly ends: number[] = [];
  constructor(readonly text: string) {
    for (let i = 0; i < text.length; i++) {
      if (text[i] === '\r' || text[i] === '\n') {
        this.ends.push(i);
        if (text[i] === '\r' && text[i + 1] === '\n') { i++; }
        this.starts.push(i + 1);
      }
    }
    this.ends.push(text.length);
  }
  offset(position: Position): number {
    const line = Math.max(0, Math.min(this.starts.length - 1, position.line));
    return Math.min(this.ends[line]!, this.starts[line]! + Math.max(0, position.character));
  }
  position(offset: number): Position {
    const value = Math.max(0, Math.min(this.text.length, offset));
    let low = 0; let high = this.starts.length;
    while (low + 1 < high) {
      const middle = (low + high) >>> 1;
      if (this.starts[middle]! <= value) { low = middle; } else { high = middle; }
    }
    return { line: low, character: Math.min(value, this.ends[low]!) - this.starts[low]! };
  }
  lineRange(line: number): SourceRange {
    if (line < 0 || line >= this.starts.length) { throw new RangeError(`Line ${line} is outside document.`); }
    return { start: this.starts[line]!, end: this.ends[line]! };
  }
}

export interface MappingSegment {
  generated: SourceRange;
  sources: SourceLocation[];
  precision: 'exact' | 'approximate' | 'hole' | 'generated';
}

/** Non-exact mappings are useful for navigation, but never authorize a text edit. */
export class SourceMap {
  readonly segments: readonly MappingSegment[];
  constructor(segments: readonly MappingSegment[]) {
    let end = 0;
    for (const segment of segments) {
      if (segment.generated.start < end || segment.generated.end < segment.generated.start) {
        throw new Error('Source map segments overlap or are reversed.');
      }
      end = segment.generated.end;
      for (const source of segment.sources) {
        if (source.range.start < 0 || source.range.end < source.range.start) { throw new Error('Invalid source range.'); }
        if (segment.precision === 'exact' && source.range.end - source.range.start !== segment.generated.end - segment.generated.start) {
          throw new Error('Exact mapping must preserve UTF-16 length.');
        }
      }
    }
    this.segments = structuredClone(segments);
  }
  static identity(document: SourceDocument): SourceMap {
    const range = { start: 0, end: document.text.length };
    return new SourceMap([{ generated: range, sources: [{ uri: document.uri, range }], precision: 'exact' }]);
  }
  locations(range: SourceRange): SourceLocation[] {
    return this.segments.flatMap(segment => {
      const start = Math.max(range.start, segment.generated.start);
      const end = Math.min(range.end, segment.generated.end);
      if (start > end || (start === end && range.start !== range.end)) { return []; }
      return segment.sources.map(source => segment.precision !== 'exact' ? source : ({ uri: source.uri, range: {
        start: source.range.start + start - segment.generated.start,
        end: source.range.start + end - segment.generated.start,
      } }));
    });
  }
  editable(range: SourceRange): SourceLocation | undefined {
    if (range.start < 0 || range.end < range.start) { return undefined; }
    const matches = this.segments.filter(s => s.generated.start <= range.start && s.generated.end >= range.end);
    if (matches.length !== 1 || matches[0]!.precision !== 'exact' || matches[0]!.sources.length !== 1) { return undefined; }
    const segment = matches[0]!; const source = segment.sources[0]!;
    return { uri: source.uri, range: { start: source.range.start + range.start - segment.generated.start,
      end: source.range.start + range.end - segment.generated.start } };
  }
}

/** Extract already selected lines, preserving exact positions after prefix removal. */
export function mapLines(document: SourceDocument, lines: { line: number; column: number; text: string }[]): { text: string; map: SourceMap } {
  const index = new LineIndex(document.text);
  const segments: MappingSegment[] = [];
  let text = '';
  for (const [i, line] of lines.entries()) {
    if (i) { text += '\n'; }
    const start = text.length;
    text += line.text;
    const source = index.offset({ line: line.line, character: line.column });
    if (document.text.slice(source, source + line.text.length) !== line.text) { throw new Error('Extracted line does not match source.'); }
    segments.push({ generated: { start, end: text.length }, precision: 'exact',
      sources: [{ uri: document.uri, range: { start: source, end: source + line.text.length } }] });
  }
  return { text, map: new SourceMap(segments) };
}
