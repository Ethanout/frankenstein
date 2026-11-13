import { Ajv2020 } from 'ajv/dist/2020.js';
import type { VersionBundle, ObjectReference } from './bundle.js';

export interface EnvironmentPackage {
  formatVersion: 1; id: string; base: string;
  operations: { action: 'add' | 'replace'; name: string; previous?: string; reference: ObjectReference }[];
}
const hash = { type: 'string', pattern: '^[a-f0-9]{64}$' };
const validate = new Ajv2020({ strict: true }).compile<EnvironmentPackage>({
  type: 'object', additionalProperties: false, required: ['formatVersion','id','base','operations'], properties: {
    formatVersion: { const: 1 }, id: { type: 'string', minLength: 1 }, base: hash,
    operations: { type: 'array', maxItems: 30000, items: { type: 'object', additionalProperties: false, required: ['action','name','reference'], properties: {
      action: { enum: ['add','replace'] }, name: { type: 'string', pattern: '^[a-zA-Z0-9_./:-]+$' }, previous: hash,
      reference: { type: 'object', additionalProperties: false, required: ['sha256','size','source','coverage'], properties: {
        sha256: hash, size: { type: 'integer', minimum: 1, maximum: 67108864 }, source: { enum: ['official-report','official-data','frank-description','probe','environment-data'] }, coverage: { enum: ['validated','partial','failed'] },
      } },
    } } },
  },
});

/** Overlays are an unordered set against one exact base, never a last-writer-wins stack. */
export function applyEnvironments(base: VersionBundle, identity: string, inputs: unknown[]): { content: VersionBundle['content']; environments: string[] } {
  const content = { ...base.content }; const claimed = new Set<string>(); const ids = new Set<string>();
  for (const input of inputs) {
    if (!validate(input)) { throw Error(`环境包格式无效：${JSON.stringify(validate.errors)}`); }
    if (input.base !== identity) { throw Error(`环境包基础身份不符：${input.id}`); }
    if (ids.has(input.id)) { throw Error(`重复环境身份：${input.id}`); } ids.add(input.id);
    for (const operation of input.operations) {
      if (claimed.has(operation.name)) { throw Error(`环境包覆盖冲突：${operation.name}`); } claimed.add(operation.name);
      const previous = base.content[operation.name];
      if (operation.action === 'add' ? previous !== undefined || operation.previous !== undefined : !previous || operation.previous !== previous.sha256) { throw Error(`环境包 ${operation.action} 前提不符：${operation.name}`); }
      content[operation.name] = operation.reference;
    }
  }
  return { content, environments: [...ids].sort() };
}
