import { Ajv2020 } from 'ajv/dist/2020.js';
import { createHash } from 'node:crypto';
import { bundleSchema, type VersionBundle } from './bundle.js';
import { validateCommandGraph } from './commandTree.js';

const ajv = new Ajv2020({ allErrors: true, strict: true });
const validate = ajv.compile<VersionBundle>(bundleSchema);
export const sha256 = (data: Uint8Array | string): string => createHash('sha256').update(data).digest('hex');
export function validateManifest(value: unknown): VersionBundle {
  if (!validate(value)) { throw Error(`无效 VersionBundle：${ajv.errorsText(validate.errors)}`); }
  if (value.reader.min > value.reader.max || value.reader.min > 1 || value.reader.max < 1) { throw Error('VersionBundle 读取格式范围不兼容。'); }
  if (!value.content.commands) { throw Error('VersionBundle 缺少 commands 对象。'); }
  if (value.review === 'reviewed' && (value.gaps.length || value.dataStatus !== 'validated')) { throw Error('存在数据缺口的包不能标为 reviewed。'); }
  return value;
}
export async function validateObjects(manifest: VersionBundle, read: (hash: string, limit: number) => Promise<Uint8Array>): Promise<void> {
  let total = 0;
  let commandIds: Set<string> | undefined;
  const inventories: { name: string; value: unknown }[] = [];
  for (const [name, reference] of Object.entries(manifest.content)) {
    total += reference.size;
    if (total > 512 * 1024 * 1024) { throw Error('VersionBundle 对象总量超过 512 MiB。'); }
    const bytes = await read(reference.sha256, reference.size);
    if (bytes.length !== reference.size || sha256(bytes) !== reference.sha256) { throw Error(`VersionBundle 对象损坏：${name}`); }
    const value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    if (name === 'commands') {
      const tree = validateCommandGraph(value);
      const ids = new Set<string>();
      const visit = (node: typeof tree | any, path: string[] = []) => { ids.add(JSON.stringify(path)); for (const [key, child] of Object.entries(node.children ?? {})) { visit(child, [...path, key]); } };
      visit(tree); commandIds = ids;
    }
    if (name === 'coverage/parameters' || name === 'coverage/effects') { inventories.push({ name, value }); }
  }
  for (const inventory of inventories) {
    const references = inventory.name === 'coverage/effects' ? (inventory.value as { definition: string }[]).map(v => v.definition)
      : Object.values(inventory.value as Record<string, { definitions: string[] }>).flatMap(v => v.definitions);
    if (references.some(id => !commandIds?.has(id))) { throw Error(`覆盖清单引用不存在的命令定义：${inventory.name}`); }
  }
}
