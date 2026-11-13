import type { Finding, HoverInfo, Span } from '../core/model.js';
import { LineIndex, mapLines, type SourceMap, type SourceRange } from '../model/source.js';
import type { ParserBackend } from '../model/backend.js';
import { parseFrank, type FrankLine, type FrankResult } from './parser.js';

/** Parse extracted text in local coordinates; source maps alone restore source positions. */
export function parseMappedFrank(source: string[], lines: FrankLine[], explicit: boolean, backend: ParserBackend): FrankResult {
  const document = { uri: 'frank:document', text: source.join('\n'), version: 0, language: 'frank' };
  const extracted = mapLines(document, lines);
  const result = parseFrank(extracted.text.split('\n').map((text, line) => ({ text, line, column: 0 })), explicit, backend);
  const mappedCoverage = mapResult({ findings: [], hovers: result.coverage.map(c => ({ ...c, text: c.reason })) }, extracted.text, document.text, extracted.map).hovers;
  return { ...result, coverage: result.coverage.map((c, i) => ({ ...c, ...mappedCoverage[i] })), ...mapResult(result, extracted.text, document.text, extracted.map) };
}

export function mapResult(result: { findings: Finding[]; hovers: HoverInfo[] }, generated: string, source: string, map: SourceMap): { findings: Finding[]; hovers: HoverInfo[] } {
  const generatedIndex = new LineIndex(generated); const sourceIndex = new LineIndex(source);
  const range = (span: Span): SourceRange => ({ start: generatedIndex.offset({ line: span.line, character: span.start }),
    end: generatedIndex.offset({ line: span.endLine ?? span.line, character: span.end }) });
  const span = (range: SourceRange): Span => {
    const start = sourceIndex.position(range.start); const end = sourceIndex.position(range.end);
    return { line: start.line, start: start.character, endLine: end.line, end: end.character };
  };
  const mapped = (value: Span): Span => {
    const positions = map.locations(range(value));
    return positions.length ? span({ start: Math.min(...positions.map(p => p.range.start)), end: Math.max(...positions.map(p => p.range.end)) }) : span({ start: 0, end: 0 });
  };
  return { findings: result.findings.map(f => {
    const edit = f.fix && map.editable(range(f.fix.span));
    return { ...f, ...mapped(f), fix: edit && f.fix ? { ...f.fix, span: span(edit.range) } : undefined };
  }), hovers: result.hovers.map(h => ({ ...h, ...mapped(h) })) };
}
