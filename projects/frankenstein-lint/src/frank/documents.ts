import { type Finding, type HoverInfo, type Identity, span } from '../core/model.js';
import { type FrankLine, type FrankResult, type ExpressionReport } from './parser.js';
import { extractHeader, headerExpressionLines, documentTags, type DocSection } from './header.js';
import type { CommandGrammar } from '../model/commands.js';
import { parseMappedFrank, mapResult } from './mapped.js';
import { mapLines, LineIndex, type SourceRange } from '../model/source.js';
import { usageFragments } from './usage.js';
import type { ParserBackend } from '../model/backend.js';
import { msg, type MessageDescriptor } from '../model/messages.js';
import { messageFields, messageText, hoverFields } from '../model/text.js';

export type { DocSection } from './header.js';
export interface FunctionDoc {
  present: boolean;
  end: number;
  sections: DocSection[];
  findings: Finding[];
  hovers: HoverInfo[];
  deprecated: boolean;
  frank?: FrankResult;
  coverage: NonNullable<import('../core/model.js').FileReport['coverage']>;
}
export function functionDoc(lines: string[], resource: Identity | undefined, explicit: boolean, backend: ParserBackend, grammar?: CommandGrammar): FunctionDoc {
  const result: FunctionDoc = { present: false, end: 0, sections: [], findings: [], hovers: [], deprecated: false, coverage: [] };
  const extracted = extractHeader(lines); if (!extracted) { return result; }
  const { first, end: i, sections } = extracted;
  result.present = true;
  const header = lines[first]!;
  if (!header.startsWith('#> ')) {
    result.findings.push({ ...span(first, 0, header.length), code: 'D2', severity: 'error', ...messageFields(msg("doc.marker")),
      fix: { title: messageText(msg("doc.fixMarker")), titleData: msg("doc.fixMarker"), span: span(first, 0, 2), text: '#> ' } });
  }
  const declared = header.slice(2).trim();
  if (resource && declared && declared !== resource.id) {
    result.findings.push({ ...span(first, 2, header.length), code: 'DOC_PATH', severity: 'warning', ...messageFields(msg("doc.path", {"0": resource.id})),
      fix: { title: messageText(msg("doc.fixPath")), titleData: msg("doc.fixPath"), span: span(first, 2, header.length), text: ` ${resource.id}` } });
  }
  result.sections = sections;
  for (const section of sections.filter(item => item.tag !== 'description')) { result.hovers.push({ ...span(section.line, 0, lines[section.line]!.length), ...hoverFields(msg('doc.tagHover', { tag: section.tag, description: tagDescription(section.tag) })) }); }
  result.end = i;
  for (const item of result.sections) {
    if (item.tag !== 'description' && !item.content.some(x => x.text.trim())) {
      result.findings.push({ ...span(item.line, 0, lines[item.line]!.length), code: 'D4', severity: 'error', ...messageFields(msg("doc.emptyTag", {"0": item.tag})) });
    }
  }
  let afterGap = i;
  while (afterGap < lines.length && !lines[afterGap]!.trim()) { afterGap++; }
  if (afterGap > i && /^#\s*@/.test(lines[afterGap] ?? '')) {
    result.findings.push({ ...span(i, 0, lines[i]!.length), code: 'D3', severity: 'error', ...messageFields(msg("doc.blank")),
      fix: { title: messageText(msg("doc.fixBlank")), titleData: msg("doc.fixBlank"), span: { line: i, start: 0, endLine: afterGap, end: 0 }, text: Array(afterGap - i).fill('#').join('\n') + '\n' } });
  }
  const expressions = headerExpressionLines(result.sections);
  const source = lines.join('\n'); const index = new LineIndex(source);
  const sourceSpan = (range: SourceRange) => { const start = index.position(range.start); const end = index.position(range.end); return { line: start.line, start: start.character, endLine: end.line === start.line ? undefined : end.line, end: end.character }; };
  for (const item of result.sections) {
    if (item.tag === 'usage') {
      for (const fragment of usageFragments({ uri: 'frank:header', text: source, version: 0 }, item.content)) {
        const command = fragment.text;
        if (fragment.kind !== 'command') { continue; }
        if (command.startsWith('/')) {
          const location = fragment.map.editable({ start: 0, end: 1 });
          if (location) { result.findings.push({ ...sourceSpan(location.range), code: 'D6', severity: 'error', ...messageFields(msg('doc.slash')),
            fix: { title: messageText(msg('doc.fixSlash')), titleData: msg('doc.fixSlash'), span: sourceSpan(location.range), text: '' } }); }
        } else if (grammar && command.trim() && !command.startsWith('#')) {
          const parsedCommand = backend.parseCommand(command, grammar);
          result.findings.push(...parsedCommand.findings.flatMap(finding => fragment.map.locations(finding.range).map(location => ({ ...sourceSpan(location.range), code: 'D6', severity: finding.severity, ...messageFields(finding.messageData ?? finding.message) }))));
          if (parsedCommand.unchecked) { result.coverage.push({ ...sourceSpan(fragment.range), code: parsedCommand.coverageCode ?? 'UNSUPPORTED_PARSER', stage: 'syntax', affects: [], reason: parsedCommand.unchecked, reasonData: parsedCommand.uncheckedData }); }
        } else if (!grammar && command.trim()) { const reasonData = msg('editor.selectTarget'); result.coverage.push({ ...sourceSpan(fragment.range), code: 'NO_VERSION', stage: 'syntax', affects: [], reason: messageText(reasonData), reasonData }); }
      }
    }
  }
  const parsed = parseMappedFrank(lines, expressions, explicit, backend, { grammar });
  result.frank = parsed;
  result.findings.push(...parsed.findings);
  result.coverage.push(...parsed.coverage);
  result.hovers.push(...parsed.hovers.map(hover => {
    const item = result.sections.find(s => s.content.some(line => line.line === hover.line));
    return { ...hover, ...hoverFields(msg('doc.expressionHover', { tag: item?.tag ?? 'unknown', description: tagDescription(item?.tag ?? ''), expression: hover.textData ?? hover.text })) };
  }));
  result.deprecated = result.sections.some(s => s.tag === 'deprecated');
  return result;
}

export function markdownFrank(lines: string[], backend: ParserBackend, grammar?: CommandGrammar): { findings: Finding[]; hovers: HoverInfo[]; coverage: FunctionDoc['coverage']; expressions: ExpressionReport[] } {
  const findings: Finding[] = [];
  const hovers: HoverInfo[] = [];
  const coverage: FunctionDoc['coverage'] = [];
  const expressions: ExpressionReport[] = [];
  let fence: { char: string; length: number; frank: boolean; start: number; indent: number } | undefined;
  let content: FrankLine[] = [];
  const flush = (): void => {
    // 代码围栏内可直接展示函数头文档；整段作为注释时仍检查其 frank 内容。
    if (content.find(x => x.text.trim())?.text.startsWith('#>')) {
      const parsed = functionDoc(content.map(x => x.text), undefined, true, backend, grammar);
      const source = lines.join('\n');
      const extracted = mapLines({ uri: 'frank:markdown', text: source, version: 0, language: 'markdown' }, content);
      const mapped = mapResult(parsed, extracted.text, source, extracted.map);
      findings.push(...mapped.findings); hovers.push(...mapped.hovers);
      const mappedCoverage = mapResult({ findings: [], hovers: parsed.coverage.map(c => ({ ...c, text: c.reason })) }, extracted.text, source, extracted.map).hovers;
      coverage.push(...parsed.coverage.map((c, i) => ({ ...c, ...mappedCoverage[i] })));
      for (const expression of parsed.frank?.expressions ?? []) { const mapped = mapResult({ findings: [], hovers: [{ ...expression, text: '' }] }, extracted.text, source, extracted.map).hovers[0]!; expressions.push({ ...expression, ...mapped, text: expression.text }); }
    } else { const parsed = parseMappedFrank(lines, content, true, backend, { grammar }); findings.push(...parsed.findings); hovers.push(...parsed.hovers); coverage.push(...parsed.coverage); expressions.push(...parsed.expressions); }
    content = [];
  };
  lines.forEach((text, line) => {
    if (!fence) {
      const opening = /^( {0,3})(`{3,}|~{3,})([^\r\n]*)$/.exec(text);
      if (opening) { fence = { char: opening[2]![0]!, length: opening[2]!.length, frank: opening[3]!.trim() === 'frank', start: line, indent: opening[1]!.length }; }
      return;
    }
    const closing = /^ {0,3}(`+|~+)\s*$/.exec(text);
    if (closing && closing[1]![0] === fence.char && closing[1]!.length >= fence.length) { if (fence.frank) { flush(); } fence = undefined; }
    else if (fence.frank) {
      const column = Math.min(fence.indent, /^ */.exec(text)![0].length);
      content.push({ text: text.slice(column), line, column });
    }
  });
  if (fence?.frank) { flush(); findings.push({ ...span(fence.start), code: 'FRANK', severity: 'error', ...messageFields(msg("doc.fence")) }); }
  return { findings, hovers, coverage, expressions };
}

function tagDescription(tag: string): MessageDescriptor {
  return documentTags.find(item => item.name === tag)?.description ?? msg(tag === 'context' ? 'doc.context' : 'doc.custom');
}
