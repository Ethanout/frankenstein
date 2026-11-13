import type { CommandTree } from '../model/commands.js';
import { commandDefinitions } from '../model/commands.js';
import { Ajv2020 } from 'ajv/dist/2020.js';

const validateShape = new Ajv2020({ strict: true }).compile({
  $schema: 'https://json-schema.org/draft/2020-12/schema', $ref: '#/$defs/node',
  $defs: { node: { type: 'object', required: ['type'], additionalProperties: true,
    properties: { type: { enum: ['root','literal','argument'] }, executable: { type: 'boolean' }, parser: { type: 'string', minLength: 1 },
      properties: { type: 'object' }, redirect: { type: 'array', items: { type: 'string' } }, childOrder: { type: 'array', items: { type: 'string' }, uniqueItems: true }, children: { type: 'object', additionalProperties: { $ref: '#/$defs/node' } } } } },
});

const object = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);

/** Validate external definitions before constructing a graph. Redirects remain edges. */
export function assertCommandTree(value: unknown): asserts value is CommandTree {
  let count = 0;
  const visit = (node: unknown, depth: number): void => {
    if (++count > 100_000 || depth > 128) { throw new Error('命令树超过结构上限。'); }
    if (!object(node) || !['root', 'literal', 'argument'].includes(String(node.type))) { throw new Error('命令树节点类型无效。'); }
    if (depth && node.type === 'root') { throw new Error('命令树只允许一个根节点。'); }
    if (node.type === 'argument' && (typeof node.parser !== 'string' || !node.parser)) { throw new Error('命令参数缺少 parser。'); }
    if (node.executable !== undefined && typeof node.executable !== 'boolean') { throw new Error('executable 必须是布尔值。'); }
    if (node.redirect !== undefined && (!Array.isArray(node.redirect) || !node.redirect.every(p => typeof p === 'string'))) { throw new Error('redirect 必须是路径数组。'); }
    if (node.properties !== undefined && !object(node.properties)) { throw new Error('properties 必须是对象。'); }
    if (node.childOrder !== undefined && (!Array.isArray(node.childOrder) || !node.childOrder.every(name => typeof name === 'string')
      || new Set(node.childOrder).size !== node.childOrder.length || node.childOrder.length !== Object.keys(node.children ?? {}).length
      || node.childOrder.some(name => !object(node.children) || !Object.hasOwn(node.children, name)))) { throw new Error('childOrder 必须恰好包含全部子节点且不得重复。'); }
    if (node.children !== undefined) {
      if (!object(node.children)) { throw new Error('children 必须是对象。'); }
      for (const child of Object.values(node.children)) {
        if (depth === 0 && (!object(child) || child.type !== 'literal')) { throw new Error('根节点的子项必须是 literal。'); }
        visit(child, depth + 1);
      }
    }
  };
  if (!object(value) || value.type !== 'root' || !object(value.children) || !Object.keys(value.children).length) { throw new Error('命令树需要非空 root.children。'); }
  visit(value, 0);
  if (!validateShape(value)) { throw Error(`命令树 JSON Schema 验证失败：${JSON.stringify(validateShape.errors)}`); }
}

export function validateCommandGraph(value: unknown): CommandTree {
  assertCommandTree(value);
  commandDefinitions(value);
  return value;
}
