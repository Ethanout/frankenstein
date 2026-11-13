import type { FileInput } from '../model/project.js';
import { LineIndex, SourceMap, type MappingSegment } from '../model/source.js';
import { dialectGap, dialectText } from './messages.js';
import type { DialectDocument, StringValue } from './model.js';
import { pythonCommandSources } from './pythonSyntax.js';

export const pythonRevision = 'owned-beet-python-5';

function commandLines(file: FileInput, value: StringValue, fallback: { start: number; end: number }): DialectDocument['commands'] {
  const index = new LineIndex(file.text); const lines = new LineIndex(value.text); const commands: DialectDocument['commands'] = [];
  for (let line = 0; line < lines.starts.length; line++) {
    const range = lines.lineRange(line); const text = value.text.slice(range.start, range.end); const segments: MappingSegment[] = [];
    for (const segment of value.segments) {
      const start = Math.max(range.start, segment.generated.start); const end = Math.min(range.end, segment.generated.end);
      if (start > end || start === end && range.start !== range.end) { continue; }
      segments.push({ generated: { start: start - range.start, end: end - range.start }, precision: segment.precision,
        sources: segment.sources.map(location => segment.precision !== 'exact' ? location : { uri: location.uri, range: {
          start: location.range.start + start - segment.generated.start, end: location.range.start + end - segment.generated.start } }) });
    }
    const locations = segments.flatMap(segment => segment.sources); const from = locations[0]?.range.start ?? fallback.start; const to = locations.at(-1)?.range.end ?? fallback.end;
    commands.push({ line: index.position(from).line, endLine: index.position(to).line, range: { start: from, end: to }, text, map: new SourceMap(segments),
      kind: !text.trim() ? 'blank' : text.trimStart().startsWith('#') ? 'comment' : 'command', unfinishedContinuation: false, conditional: true,
      holes: segments.filter(segment => segment.precision === 'hole').map(segment => ({ range: segment.generated,
        source: segment.sources[0]?.range ?? { start: from, end: to }, reason: dialectText('dialect.pythonHole') }))
        .concat(value.dynamic && !value.segments.some(segment => segment.precision === 'hole') ? [{ range: { start: 0, end: text.length },
          source: { start: from, end: to }, reason: dialectText('dialect.incompletePythonString') }] : []) });
  }
  return commands;
}

/** Recognizes statically bound Beet containers without importing or executing project modules. */
export function parseBeetPython(file: FileInput, checkpoint?: () => void): DialectDocument {
  const document: DialectDocument = { revision: pythonRevision, language: 'python', commands: [], symbols: [], tokens: [], findings: [], coverage: [] };
  if (file.text.length > 2 * 1024 * 1024) { document.coverage.push({ ...dialectGap({ start: 0, end: 0 }, dialectText('dialect.sourceBudget')), code: 'RESOURCE_LIMIT' }); return document; }
  const extracted = pythonCommandSources(file, checkpoint);
  for (const command of extracted.commands) { for (const value of command.values) { document.commands.push(...commandLines(file, value, command)); } }
  for (const gap of extracted.gaps) { document.coverage.push(dialectGap(gap, gap.detail)); }
  if (extracted.recognized) {
    document.coverage.push(dialectGap({ start: 0, end: 0 }, dialectText('dialect.pythonExtraction'), 'project'));
    document.coverage.push(dialectGap({ start: 0, end: 0 }, dialectText('dialect.pythonEffects'), 'effects'));
  }
  return document;
}
