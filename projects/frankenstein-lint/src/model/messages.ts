import parserMessages from '../data/parser-messages.json' with { type: 'json' };
import ruleMessages from '../data/rule-messages.json' with { type: 'json' };
import configMessages from '../data/config-messages.json' with { type: 'json' };
import frankMessages from '../data/frank-messages.json' with { type: 'json' };
import documentMessages from '../data/document-messages.json' with { type: 'json' };
import uiMessages from '../data/ui-messages.json' with { type: 'json' };
import dataMessages from '../data/data-messages.json' with { type: 'json' };
import resourceMessages from '../data/resource-messages.json' with { type: 'json' };
import argumentMessages from '../data/argument-messages.json' with { type: 'json' };
import schemaMessages from '../data/schema-messages.json' with { type: 'json' };
import projectMessages from '../data/project-messages.json' with { type: 'json' };
import nbtMessages from '../data/nbt-messages.json' with { type: 'json' };
import dialectMessages from '../data/dialect-messages.json' with { type: 'json' };
import flowMessages from '../data/flow-messages.json' with { type: 'json' };
import expressionMessages from '../data/expression-messages.json' with { type: 'json' };
export type Locale = 'zh-cn' | 'en';
export interface MessageDescriptor { key: string; args: Record<string, string | number | boolean | MessageDescriptor> }

export interface MessageDefinition { en: string; 'zh-cn': string }
const definitions = {
  ...parserMessages,
  ...ruleMessages,
  ...configMessages,
  ...frankMessages,
  ...documentMessages,
  ...uiMessages,
  ...dataMessages,
  ...resourceMessages,
  ...argumentMessages,
  ...schemaMessages,
  ...projectMessages,
  ...nbtMessages,
  ...dialectMessages,
  ...flowMessages,
  ...expressionMessages,
  'dialect.syntax': { en: 'Dialect syntax: {detail}', 'zh-cn': '方言语法：{detail}' },
  'ui.generatedResources': { en: 'Frank: view generated resources (read-only)', 'zh-cn': 'Frank：查看生成资源（只读）' },
  'dialect.unchecked': { en: 'Static analysis boundary: {detail}', 'zh-cn': '静态检查边界：{detail}' },
  'ui.buildPermission': { en: 'Building executes project plugins. Use a trusted workspace and enable allowProjectCode before requesting a build.', 'zh-cn': '构建会执行项目插件。请先信任工作区并启用 allowProjectCode，再主动请求构建。' },
  'ui.buildSave': { en: 'Save project sources and configuration before building.', 'zh-cn': '构建前请保存项目源码和配置。' },
  'ui.build': { en: 'Frank: build project with Beet', 'zh-cn': 'Frank：使用 Beet 构建项目' },
  'ui.buildRunning': { en: 'A Beet build is already running. Cancel or finish it before starting another.', 'zh-cn': 'Beet 构建正在运行。请先取消或完成该构建，再启动下一次构建。' },
  'ui.buildStale': { en: 'Project changed during the build; generated analysis was discarded.', 'zh-cn': '构建期间项目发生变化，已丢弃生成内容的分析结果。' },
  'ui.buildDone': { en: 'Captured {0} generated files; {1} have no verified source mapping.', 'zh-cn': '捕获 {0} 个生成文件；其中 {1} 个没有经过验证的源码映射。' },
  'data.nbtSize': { en: 'NBT source exceeds the 8 MiB analysis limit.', 'zh-cn': 'NBT 文件超出 8 MiB 分析上限。' },
  'data.nbtCompression': { en: 'Compressed NBT is damaged or exceeds the decompression limit.', 'zh-cn': '压缩 NBT 已损坏或超出解压上限。' },
  'data.type': { en: 'Expected {type}.', 'zh-cn': '需要 {type} 类型。' },
  'data.required': { en: 'Missing required field: {field}.', 'zh-cn': '缺少必需字段：{field}。' },
  'data.value': { en: 'Expected one of: {values}.', 'zh-cn': '需要以下值之一：{values}。' },
  'data.range': { en: 'Value is outside {min} .. {max}.', 'zh-cn': '数值超出 {min} 至 {max} 的范围。' },
  'data.length': { en: 'Array length must be between {min} and {max}.', 'zh-cn': '数组长度必须在 {min} 至 {max} 之间。' },
  'data.nbtType': { en: 'Expected NBT tag: {type}.', 'zh-cn': '需要 NBT 标签类型：{type}。' },
  'data.limit': { en: 'Structure validation exceeds the analysis budget.', 'zh-cn': '结构校验超出分析预算。' },
  'resource.id': { en: 'Invalid resource ID: {id}', 'zh-cn': '资源 ID 无效：{id}' },
  'resource.undefined': { en: 'Undefined {type}: {id}', 'zh-cn': '未定义的 {type} 资源：{id}' },
  'resource.cycle': { en: 'Tag cycle: {cycle}', 'zh-cn': '标签存在循环：{cycle}' },
  'resource.ambiguous': { en: 'Resource loading order is ambiguous: {id}', 'zh-cn': '资源加载顺序不明确：{id}' },
  'resource.dependency': { en: 'Resource dependency: {detail}', 'zh-cn': '资源依赖问题：{detail}' },
  'data.comment': { en: 'Comments are accepted for editing but are not valid game JSON.', 'zh-cn': '编辑时允许保留注释，但游戏 JSON 不接受注释。' },
  'cli.summary': { en: 'Checked {files} files; exit code {code}.', 'zh-cn': '检查 {files} 个文件；退出码 {code}。' },
  'cli.unchecked': { en: '{uri} unchecked {code}: {reason}', 'zh-cn': '{uri} 未检查 {code}: {reason}' },
  'cli.projectUnchecked': { en: 'Project unchecked {code}: {reason}', 'zh-cn': '项目未检查 {code}: {reason}' },
} satisfies Record<string, MessageDefinition>;

export type MessageKey = keyof typeof definitions;
export const messageDefinitions: Readonly<Record<MessageKey, MessageDefinition>> = definitions;
export const msg = (key: MessageKey, args: MessageDescriptor['args'] = {}): MessageDescriptor => ({ key, args });
export function message(key: MessageKey, args: MessageDescriptor['args'] = {}): { message: string; messageData: MessageDescriptor } {
  const messageData = { key, args }; return { message: renderMessage(messageData, 'en'), messageData };
}
export function renderMessage(value: MessageDescriptor, locale: Locale, depth = 0): string {
  if (depth > 32) { throw Error('Message nesting exceeds the rendering budget.'); }
  const definition = (definitions as Record<string, MessageDefinition>)[value.key];
  if (!definition) { throw Error('Unknown message key: ' + value.key); }
  return definition[locale].replace(/\{([A-Za-z0-9_]+)\}/g, (_match, name: string) => {
    if (!Object.hasOwn(value.args, name)) { throw Error('Missing message parameter: ' + value.key + '.' + name); }
    const argument = value.args[name];
    return typeof argument === 'object' ? renderMessage(argument!, locale, depth + 1) : String(argument);
  });
}
export function localizeMessage<T extends { message: string; messageData?: MessageDescriptor }>(value: T, locale: Locale): T {
  return value.messageData ? { ...value, message: renderMessage(value.messageData, locale) } : value;
}
