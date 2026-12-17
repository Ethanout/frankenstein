import type { CheckLevel, Finding } from '../core/model.js';
import data from '../data/rules.zh-cn.json' with { type: 'json' };
import english from '../data/rules.en.json' with { type: 'json' };
import type { Locale } from '../model/messages.js';

/** null means human review: automatic diagnostics must not use this rule code. */
export interface Rule {
  level: CheckLevel | null;
  severityByLevel?: Partial<Record<CheckLevel, Finding['severity']>>;
  required: boolean;
  obligation: string;
  description: string;
  document: string;
}

export const rules: Readonly<Record<string, Rule>> = Object.fromEntries(Object.entries(data).map(([code, definition]) => {
  const { level } = definition;
  if (level !== null && level !== 1 && level !== 2 && level !== 3) { throw new Error(`规则 ${code} 的起报等级无效。`); }
  const severityByLevel: Rule['severityByLevel'] = {};
  if ('severityByLevel' in definition) {
    for (const [key, severity] of Object.entries(definition.severityByLevel)) {
      if (!['1', '2', '3'].includes(key) || !['information', 'warning', 'error'].includes(severity)) { throw Error(`规则 ${code} 的等级策略无效。`); }
      severityByLevel[Number(key) as CheckLevel] = severity as Finding['severity'];
    }
  }
  return [code, { ...definition, level, severityByLevel }];
}));

export function filterFinding(finding: Finding, level: CheckLevel): boolean {
  const definition = rules[finding.code];
  return !definition || (definition.level !== null && (level === 0 || level >= definition.level));
}

/** Detection thresholds and obligation strength are separate policies (F10). */
export function findingAtLevel(finding: Finding, level: CheckLevel): Finding | undefined {
  if (!filterFinding(finding, level)) { return undefined; }
  const definition = rules[finding.code];
  if (!definition) { return finding; }
  // Informational evidence (for example an unproved name collision) is not a proven violation.
  const requested = definition.severityByLevel?.[level] ?? (definition.required ? 'error' : level === 1 ? 'information' : 'warning');
  const severity = level === 0 || finding.severity === 'information' ? 'information'
    : requested === 'error' && finding.certainty === 'possible' ? 'warning' : requested;
  return severity === finding.severity ? finding : { ...finding, severity };
}
export function ruleDescription(code: string, locale: Locale = 'zh-cn'): string {
  if (locale === 'en') { return (english as Record<string, string>)[code] ?? ({ FRANK: 'frank expression syntax, names and determinable types.', CFG: 'frank.txt configuration syntax.', DOC_PATH: 'The documented path must match the source file.', LAYOUT: 'Function class and method layout.', UNCHECKED: 'Insufficient static evidence; unchecked.', MC_SYNTAX: 'Command syntax for the target Minecraft version.', MC_UNCHECKED: 'Command checks are incomplete; see the reason.' } as Record<string, string>)[code] ?? code; }
  return rules[code]?.description ?? ({ FRANK: 'frank 表达式的语法、名称和可确定的类型检查。',
    CFG: 'frank.txt 配置语法。', DOC_PATH: '头文档路径应与实际文件一致。',
    LAYOUT: '函数的字段和方法布局提示。', UNCHECKED: '缺少静态证据，此项尚未检查。',
    MC_SYNTAX: '目标 Minecraft 版本的命令语法。', MC_UNCHECKED: '命令检查尚未完成，详见原因。',
  } as Record<string, string>)[code] ?? code;
}
