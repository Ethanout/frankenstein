import { msg } from '../model/messages.js';
import { logicalFrankLines, type FrankLine } from './logical.js';
import { parseStatement } from './syntax.js';

export const documentTags = [
  { name: 'input', description: msg('doc.input'), phase: 'before' },
  { name: 'output', description: msg('doc.output'), phase: 'after' },
  { name: 'limitation', description: msg('doc.limitation'), phase: 'before' },
  { name: 'side_effect', description: msg('doc.side_effect'), phase: 'after' },
  { name: 'usage', description: msg('doc.usage') },
  { name: 'deprecated', description: msg('doc.deprecated') },
] as const;
export interface DocSection { tag: string; line: number; content: FrankLine[] }
export interface Header { first: number; end: number; sections: DocSection[] }
export function extractHeader(lines: string[]): Header | undefined {
  const first = lines.findIndex(line => line.trim().length > 0);
  if (first < 0 || !lines[first]!.startsWith('#>')) { return undefined; }
  const sections: DocSection[] = []; let section: DocSection = { tag: 'description', line: first, content: [] }; sections.push(section);
  let end = first + 1;
  for (; end < lines.length && lines[end]!.startsWith('#'); end++) {
    const raw = lines[end]!; const match = /^#\s*@([a-zA-Z_][\w-]*)(.*)$/.exec(raw);
    if (match && !nestedContent(section.content, raw.indexOf('@'))) {
      section = { tag: match[1]!, line: end, content: [] }; sections.push(section);
      if (match[2]!.trim()) { const column = raw.indexOf(match[2]!.trim(), raw.indexOf('@') + match[1]!.length + 1); section.content.push({ text: raw.slice(column), line: end, column, tag: section.tag }); }
    } else { section.content.push({ text: raw.slice(1), line: end, column: 1, tag: section.tag }); }
  }
  // Remove shared base indentation, retaining relative indentation needed by py_def and multiline expressions.
  const body = sections.flatMap(item => item.content).filter(line => line.text.trim() && line.column === 1);
  const base = body.length ? Math.min(...body.map(line => /^[ \t]*/.exec(line.text)![0].length)) : 0;
  for (const item of sections) { item.content = item.content.map(line => line.column === 1 ? { ...line, text: line.text.slice(Math.min(base, /^[ \t]*/.exec(line.text)![0].length)), column: line.column + Math.min(base, /^[ \t]*/.exec(line.text)![0].length) } : line); }
  return { first, end, sections };
}
function nestedContent(lines: FrankLine[], column: number): boolean {
  const group = logicalFrankLines(lines).at(-1); const first = group?.[0];
  if (!first || column <= first.column + /^[ \t]*/.exec(first.text)![0].length || !/[=(]/.test(first.text)) { return false; }
  try { parseStatement(group!.map(line => line.text).join('\n')); return false; } catch { return true; }
}
export function headerExpressionLines(sections: DocSection[]): FrankLine[] {
  return sections.filter(section => ['input', 'output', 'side_effect', 'limitation', 'context'].includes(section.tag))
    .flatMap(section => [{ text: '', line: section.line, column: 0, tag: section.tag }, ...section.content]);
}
