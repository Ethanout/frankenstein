import type { ParsedFunction } from '../core/mcfunction.js';
import type { AnalysisReport } from '../model/reports.js';
import type { DocumentModel, SemanticEvent } from '../model/documents.js';
import { LineIndex, SourceMap, type SourceDocument } from '../model/source.js';
import type { FileInput } from '../model/project.js';
import type { EffectSite, FunctionFlow, FunctionSummary } from '../analysis/model.js';

/** A whole-file fragment preserves identity when no finer syntax model is implemented yet. */
export function documentModel(file: FileInput, report: AnalysisReport): DocumentModel {
  const language = file.syntax ?? (/\.([^.]+)$/.exec(file.uri)?.[1] ?? 'text');
  const source: SourceDocument = { ...file, language };
  return { source, fragments: [{ range: { start: 0, end: file.text.length }, text: file.text, map: SourceMap.identity(source).segments }],
    tags: [], references: [], coverage: report.coverage, program: { events: [] } };
}

export function functionModel(parsed: ParsedFunction, report: AnalysisReport, flow?: FunctionFlow, summary?: FunctionSummary): DocumentModel {
  const source = { ...parsed.file, language: parsed.file.syntax ?? 'mcfunction' };
  const index = new LineIndex(source.text);
  const model: DocumentModel = { source, fragments: [], tags: [], references: [], coverage: report.coverage, program: { events: [] } };
  if (flow) {
    const locations = (site: EffectSite) => parsed.fragments.get(site.line)?.map.locations(site.range) ?? [{ uri: source.uri, range: { start: 0, end: 0 } }];
    model.program.flow = { entry: flow.entry, revision: flow.revision, dependencies: flow.dependencies, nodes: flow.nodes.map(node => {
      const { site, action, ...rest } = node;
      if (!action) { return { ...rest, locations: locations(site) }; }
      const { site: actionSite, ...effect } = action;
      return { ...rest, locations: locations(site), action: { ...effect, locations: locations(actionSite) } };
    }) };
    model.program.summary = summary;
  }
  for (const section of parsed.doc.sections) { model.tags.push({ name: section.tag, range: index.lineRange(section.line) }); }
  for (const fragment of parsed.fragments.values()) {
    if (fragment.kind === 'command') { model.fragments.push({ range: fragment.range, text: fragment.text,
      map: fragment.map.segments, command: parsed.commands.get(fragment.line) }); }
  }
  for (const [line, facts] of parsed.facts) {
    const fragment = parsed.fragments.get(line)!;
    const range = fragment.range;
    const located = (token: { start: number; end: number }) => {
      const locations = fragment.map.locations(token);
      return { start: locations[0]?.range.start ?? range.start, end: locations.at(-1)?.range.end ?? range.end };
    };
    for (const reference of facts.references) { model.references.push({ type: reference.type, target: reference.token.value, range: located(reference.token) }); }
    for (const event of facts.events) {
      let converted: SemanticEvent;
      if (event.kind === 'unknown') { converted = { ...event, range }; }
      else if (event.kind === 'call') { converted = { kind: 'call', range: located(event.token), target: event.token.value, timing: event.deferred ? 'deferred' : 'immediate' }; }
      else {
        const { token, ...use } = event.use;
        converted = event.kind === 'score' ? { ...use, kind: 'score', range: located(token) } as SemanticEvent
          : { ...use, kind: 'storage', precision: event.use.path && !event.use.path.includes('$(') ? 'exact' : 'dynamic', range: located(token) } as SemanticEvent;
      }
      model.program.events.push(converted);
    }
    if (facts.returnValue) { model.program.events.push({ kind: 'return', range: located(facts.returnValue), value: facts.returnValue.value }); }
  }
  if (!model.fragments.length) { model.fragments = documentModel(parsed.file, report).fragments; }
  return model;
}
