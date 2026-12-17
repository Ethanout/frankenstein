import { Ajv2020 } from 'ajv/dist/2020.js';
import type { EffectDescription } from '../model/commands.js';

const validate = new Ajv2020({ strict: true }).compile<EffectDescription>({
  type: 'object', additionalProperties: false, required: ['schemaVersion','rules','reviewedNoTemporaryEffects'], properties: {
    schemaVersion: { const: 2 }, source: { type: 'string' }, reviewedNoTemporaryEffects: { type: 'array', items: { type: 'string' }, maxItems: 10000 },
    rules: { type: 'array', maxItems: 10000, items: { type: 'object', additionalProperties: false, required: ['path','kind'], properties: {
      path: { type: 'string', minLength: 1, maxLength: 2048 }, kind: { enum: ['call','score','storage','objective','tag','namedResource','return','reference'] },
      name: { type: 'string' }, value: { type: 'string' }, nbtPath: { type: 'string' }, resourceType: { type: 'string' }, read: { type: 'boolean' }, write: { type: 'boolean' }, readUnlessSet: { type: 'boolean' }, deferred: { type: 'boolean' },
      writeMode: { enum: ['set', 'modify', 'remove'] }, terminal: { type: 'string', minLength: 1, maxLength: 2048 },
    } } },
  },
});
export function validateEffects(value: unknown): EffectDescription {
  if (!validate(value)) { throw Error(`效果描述格式无效：${JSON.stringify(validate.errors)}`); }
  for (const rule of value.rules) {
    if (rule.path.split('/').length > 128 || (rule.kind === 'score' && !rule.name) || (rule.kind === 'reference' && !rule.resourceType)) { throw Error(`效果描述缺少参数绑定或超限：${rule.path}`); }
  }
  return value;
}
