export interface Word { value: string; start: number; end: number }

/** 仅提取规则所需的命令事实，不判定命令语法；语法检查由 Spyglass 扩展负责。
 * 保留选择器、SNBT、引号和宏整体，避免从 JSON 文本中误提取 function/storage。 */
export function words(text: string, separator: 'space' | 'comma' = 'space'): Word[] {
  const result: Word[] = [];
  let begin = -1;
  let quote = '';
  let escaped = false;
  const stack: string[] = [];
  for (let i = 0; i <= text.length; i++) {
    const c = text[i] ?? '';
    const split = !quote && stack.length === 0 && (i === text.length || (separator === 'space' ? /\s/.test(c) : c === ','));
    if (split) {
      if (begin >= 0) { result.push({ value: text.slice(begin, i), start: begin, end: i }); begin = -1; }
      continue;
    }
    if (begin < 0) { begin = i; }
    if (quote) {
      if (escaped) { escaped = false; }
      else if (c === '\\') { escaped = true; }
      else if (c === quote) { quote = ''; }
    } else if (c === '"' || c === "'") { quote = c; }
    else if ('[{('.includes(c) && c) { stack.push(c); }
    else if (']})'.includes(c) && c) { stack.pop(); }
  }
  return result;
}

export function stripConfigComment(line: string): string {
  const comment = line.indexOf('#');
  return (comment < 0 ? line : line.slice(0, comment)).trim();
}

export function isResource(value: string): boolean { return /^[a-z0-9_.-]+:[a-z0-9_./-]+$/.test(value); }
export function owns(namespace: string, value: string): boolean {
  return value === namespace || value.startsWith(`${namespace}.`) || value.startsWith(`${namespace}:`);
}

/** 展开 execute/return 的嵌套命令，仅在 run 后提取子命令。 */
export function commandSegments(tokens: Word[]): Word[][] {
  const segments: Word[][] = [];
  let start = 0;
  while (start < tokens.length) {
    const head = tokens[start]!.value.replace(/^\$/, '');
    segments.push(tokens.slice(start));
    if (head !== 'execute' && head !== 'return') { break; }
    const next = tokens.findIndex((token, i) => i > start && token.value === 'run');
    if (next < 0) { break; }
    start = next + 1;
  }
  return segments;
}
