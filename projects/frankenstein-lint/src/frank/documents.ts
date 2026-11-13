import { type Finding, type HoverInfo, type Identity, span } from '../core/model.js';
import { type FrankLine } from './parser.js';
import { parseMappedFrank, mapResult } from './mapped.js';
import { mapLines } from '../model/source.js';
import type { ParserBackend } from '../model/backend.js';
import { msg, type MessageDescriptor } from '../model/messages.js';
import { messageFields, messageText, hoverFields } from '../model/text.js';

export interface DocSection { tag: string; line: number; content: FrankLine[] }
export interface FunctionDoc {
  present: boolean;
  end: number;
  sections: DocSection[];
  findings: Finding[];
  hovers: HoverInfo[];
  deprecated: boolean;
  coverage: NonNullable<import('../core/model.js').FileReport['coverage']>;
}
export function functionDoc(lines: string[], resource: Identity | undefined, explicit: boolean, backend: ParserBackend): FunctionDoc {
  const result: FunctionDoc = { present: false, end: 0, sections: [], findings: [], hovers: [], deprecated: false, coverage: [] };
  const first = lines.findIndex(x => x.trim().length > 0);
  if (first < 0 || !lines[first]!.startsWith('#>')) { return result; }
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
  let section: DocSection = { tag: 'description', line: first, content: [] };
  result.sections.push(section);
  let i = first + 1;
  for (; i < lines.length && lines[i]!.startsWith('#'); i++) {
    const raw = lines[i]!;
    const tag = /^#\s*@([a-zA-Z_][\w-]*)(.*)$/.exec(raw);
    if (tag) {
      section = { tag: tag[1]!, line: i, content: [] };
      result.sections.push(section);
      if (tag[2]!.trim()) { section.content.push({ text: tag[2]!.trim(), line: i, column: raw.indexOf(tag[2]!.trim(), raw.indexOf(tag[1]!) + tag[1]!.length) }); }
      result.hovers.push({ ...span(i, 0, raw.length), ...hoverFields(msg('doc.tagHover', { tag: section.tag, description: tagDescription(section.tag) })) });
    } else {
      const column = /^#\s*/.exec(raw)![0].length;
      section.content.push({ text: raw.slice(column), line: i, column });
    }
  }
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
  const expressions: FrankLine[] = [];
  for (const item of result.sections) {
    if (['input', 'output', 'side_effect', 'limitation', 'context'].includes(item.tag)) {
      expressions.push({ text: '', line: item.line, column: 0 }, ...item.content);
    }
    if (item.tag === 'usage') {
      for (const content of item.content) {
        if (content.text.startsWith('/')) {
          result.findings.push({ ...span(content.line, content.column, content.column + 1), code: 'D6', severity: 'error', ...messageFields(msg("doc.slash")),
            fix: { title: messageText(msg("doc.fixSlash")), titleData: msg("doc.fixSlash"), span: span(content.line, content.column, content.column + 1), text: '' } });
        }
      }
    }
  }
  const parsed = parseMappedFrank(lines, expressions, explicit, backend);
  result.findings.push(...parsed.findings);
  result.coverage.push(...parsed.coverage);
  result.hovers.push(...parsed.hovers.map(hover => {
    const item = result.sections.find(s => s.content.some(line => line.line === hover.line));
    return { ...hover, ...hoverFields(msg('doc.expressionHover', { tag: item?.tag ?? 'unknown', description: tagDescription(item?.tag ?? ''), expression: hover.textData ?? hover.text })) };
  }));
  result.deprecated = result.sections.some(s => s.tag === 'deprecated');
  return result;
}

export function markdownFrank(lines: string[], backend: ParserBackend): { findings: Finding[]; hovers: HoverInfo[]; coverage: FunctionDoc['coverage'] } {
  const findings: Finding[] = [];
  const hovers: HoverInfo[] = [];
  const coverage: FunctionDoc['coverage'] = [];
  let fence: { char: string; length: number; frank: boolean; start: number; indent: number } | undefined;
  let content: FrankLine[] = [];
  const flush = (): void => {
    // 代码围栏内可直接展示函数头文档；整段作为注释时仍检查其 frank 内容。
    if (content.find(x => x.text.trim())?.text.startsWith('#>')) {
      const parsed = functionDoc(content.map(x => x.text), undefined, true, backend);
      const source = lines.join('\n');
      const extracted = mapLines({ uri: 'frank:markdown', text: source, version: 0, language: 'markdown' }, content);
      const mapped = mapResult(parsed, extracted.text, source, extracted.map);
      findings.push(...mapped.findings); hovers.push(...mapped.hovers);
      const mappedCoverage = mapResult({ findings: [], hovers: parsed.coverage.map(c => ({ ...c, text: c.reason })) }, extracted.text, source, extracted.map).hovers;
      coverage.push(...parsed.coverage.map((c, i) => ({ ...c, ...mappedCoverage[i] })));
    } else { const parsed = parseMappedFrank(lines, content, true, backend); findings.push(...parsed.findings); hovers.push(...parsed.hovers); coverage.push(...parsed.coverage); }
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
  return { findings, hovers, coverage };
}

function tagDescription(tag: string): MessageDescriptor {
  const keys = { input: 'doc.input', output: 'doc.output', side_effect: 'doc.side_effect', limitation: 'doc.limitation', context: 'doc.context', usage: 'doc.usage', deprecated: 'doc.deprecated' } as const;
  return msg(keys[tag as keyof typeof keys] ?? 'doc.custom');
}
