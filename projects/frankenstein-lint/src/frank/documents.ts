import { type Finding, type HoverInfo, type Identity, span } from '../core/model.js';
import { parseFrank, type FrankLine } from './parser.js';

export interface DocSection { tag: string; line: number; content: FrankLine[] }
export interface FunctionDoc {
  present: boolean;
  end: number;
  sections: DocSection[];
  findings: Finding[];
  hovers: HoverInfo[];
  deprecated: boolean;
}
export function functionDoc(lines: string[], resource?: Identity, explicit = false): FunctionDoc {
  const result: FunctionDoc = { present: false, end: 0, sections: [], findings: [], hovers: [], deprecated: false };
  const first = lines.findIndex(x => x.trim().length > 0);
  if (first < 0 || !lines[first]!.startsWith('#>')) { return result; }
  result.present = true;
  const header = lines[first]!;
  if (!header.startsWith('#> ')) {
    result.findings.push({ ...span(first, 0, header.length), code: 'D2', severity: 'error', message: '头文档必须以 #> 后跟一个空格开头。',
      fix: { title: '规范头文档标记', span: span(first, 0, 2), text: '#> ' } });
  }
  const declared = header.slice(2).trim();
  if (resource && declared && declared !== resource.id) {
    result.findings.push({ ...span(first, 2, header.length), code: 'DOC_PATH', severity: 'warning', message: `头文档路径与当前文件不符，应为 ${resource.id}。`,
      fix: { title: '同步文档中的函数路径', span: span(first, 2, header.length), text: ` ${resource.id}` } });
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
      result.hovers.push({ ...span(i, 0, raw.length), text: `frank @${section.tag}：${tagDescription(section.tag)}` });
    } else {
      const column = /^#\s*/.exec(raw)![0].length;
      section.content.push({ text: raw.slice(column), line: i, column });
    }
  }
  result.end = i;
  for (const item of result.sections) {
    if (item.tag !== 'description' && !item.content.some(x => x.text.trim())) {
      result.findings.push({ ...span(item.line, 0, lines[item.line]!.length), code: 'D4', severity: 'error', message: `@${item.tag} 缺少内容；请补充说明或删除标签。` });
    }
  }
  let afterGap = i;
  while (afterGap < lines.length && !lines[afterGap]!.trim()) { afterGap++; }
  if (afterGap > i && /^#\s*@/.test(lines[afterGap] ?? '')) {
    result.findings.push({ ...span(i, 0, lines[i]!.length), code: 'D3', severity: 'error', message: '真正的空行结束了头文档，后续标签不属于头文档。请用 # 分隔。',
      fix: { title: '将文档分隔空行改为 #', span: { line: i, start: 0, endLine: afterGap, end: 0 }, text: Array(afterGap - i).fill('#').join('\n') + '\n' } });
  }
  const expressions: FrankLine[] = [];
  for (const item of result.sections) {
    if (['input', 'output', 'side_effect', 'limitation', 'context'].includes(item.tag)) {
      expressions.push({ text: '', line: item.line, column: 0 }, ...item.content);
    }
    if (item.tag === 'usage') {
      for (const content of item.content) {
        if (content.text.startsWith('/')) {
          result.findings.push({ ...span(content.line, content.column, content.column + 1), code: 'D6', severity: 'error', message: 'mcfunction 中的命令不能以 / 开头。完整命令语法由 Spyglass 检查。',
            fix: { title: '删除命令前的 /', span: span(content.line, content.column, content.column + 1), text: '' } });
        }
      }
    }
  }
  const parsed = parseFrank(expressions, explicit);
  result.findings.push(...parsed.findings);
  result.hovers.push(...parsed.hovers.map(hover => {
    const item = result.sections.find(s => s.content.some(line => line.line === hover.line));
    return { ...hover, text: `@${item?.tag ?? 'unknown'}：${tagDescription(item?.tag ?? '')}\n\n${hover.text}` };
  }));
  result.deprecated = result.sections.some(s => s.tag === 'deprecated');
  return result;
}

export function markdownFrank(lines: string[]): { findings: Finding[]; hovers: HoverInfo[] } {
  const findings: Finding[] = [];
  const hovers: HoverInfo[] = [];
  let fence: { char: string; length: number; frank: boolean; start: number; indent: number } | undefined;
  let content: FrankLine[] = [];
  const flush = (): void => {
    // 代码围栏内可直接展示函数头文档；整段作为注释时仍检查其 frank 内容。
    if (content.find(x => x.text.trim())?.text.startsWith('#>')) {
      const offset = content[0]?.line ?? 0;
      const parsed = functionDoc(content.map(x => x.text), undefined, true);
      const mapped = <T extends { line: number; start: number; end: number; endLine?: number }>(x: T): T => ({ ...x,
        line: x.line + offset, start: x.start + (content[x.line]?.column ?? 0),
        end: x.end + (content[x.endLine ?? x.line]?.column ?? 0), endLine: x.endLine === undefined ? undefined : x.endLine + offset });
      findings.push(...parsed.findings.map(x => ({ ...mapped(x), fix: undefined })));
      hovers.push(...parsed.hovers.map(mapped));
    } else { const parsed = parseFrank(content, true); findings.push(...parsed.findings); hovers.push(...parsed.hovers); }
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
  if (fence?.frank) { flush(); findings.push({ ...span(fence.start), code: 'FRANK', severity: 'error', message: 'frank 代码围栏缺少结束标记。' }); }
  return { findings, hovers };
}

function tagDescription(tag: string): string {
  return ({ input: '调用前读取的数据。', output: '调用后产生或修改的结果。', side_effect: '调用后可观察的其他状态变化。',
    limitation: '调用前必须满足的条件。', context: '执行上下文约定。', usage: 'mcfunction 调用示例。', deprecated: '弃用说明、替代接口和删除版本。' } as Record<string, string>)[tag] ?? '自定义标签，保留原文；取值时机由项目约定。';
}
