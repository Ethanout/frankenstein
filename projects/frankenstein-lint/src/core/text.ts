export interface Word { value: string; start: number; end: number }

/** 辅助处理配置和文档中的文本，不判定命令语法；命令语法由共享解析后端负责。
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
  let depth = 0;
  let escaped = false;
  for (let index = 0; index < line.length; index++) {
    const char = line[index]!;
    if (char === '#' && depth === 0) { return line.slice(0, index).trim(); }
    if (!escaped && char === '(') { depth++; }
    else if (!escaped && char === ')' && depth > 0) { depth--; }
    if (char === '\\' && !escaped) { escaped = true; } else { escaped = false; }
  }
  return line.trim();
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
