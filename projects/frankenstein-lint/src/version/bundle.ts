import type { CommandTree } from '../model/commands.js';

export interface ObjectReference { sha256: string; size: number; source: 'official-report' | 'official-data' | 'frank-description' | 'probe' | 'environment-data'; coverage: 'validated' | 'partial' | 'failed' }
export type EngineStatus = 'implemented' | 'partial' | 'planned' | 'unsupported';
export interface VersionBundle {
  formatVersion: 1;
  game: { id: string; type: 'release' | 'snapshot'; features: string[] };
  recipe: { id: string; version: number };
  reader: { min: number; max: number };
  sources: { metadataSha1: string; serverSha1: string; serverSha256: string };
  content: Record<string, ObjectReference>;
  dataStatus: 'validated' | 'partial' | 'failed';
  review: 'candidate' | 'reviewed';
  engine: { parameters: EngineStatus; structures: EngineStatus; effects: EngineStatus };
  gaps: { code: string; subject: string; reason: string }[];
}
export interface BundleIndex { formatVersion: 1; channel: 'candidate' | 'stable' | 'experimental'; versions: Record<string, { manifest: string; recipe: number }> }
export interface LoadedBundle { manifest: VersionBundle; identity: string; commands: CommandTree; formatReadable: true; semanticsComplete: false; environments?: string[]; baseIdentity?: string }
export const bundleSchema = {
  $schema: 'https://json-schema.org/draft/2020-12/schema', type: 'object', additionalProperties: false,
  required: ['formatVersion','game','recipe','reader','sources','content','dataStatus','review','engine','gaps'],
  properties: {
    formatVersion: { const: 1 },
    game: { type: 'object', additionalProperties: false, required: ['id','type','features'], properties: { id: { type: 'string', pattern: '^[0-9][0-9A-Za-z._-]{0,63}$' }, type: { enum: ['release','snapshot'] }, features: { type: 'array', items: { type: 'string' }, uniqueItems: true } } },
    recipe: { type: 'object', additionalProperties: false, required: ['id','version'], properties: { id: { type: 'string' }, version: { type: 'integer', minimum: 1 } } },
    reader: { type: 'object', additionalProperties: false, required: ['min','max'], properties: { min: { type: 'integer', minimum: 1 }, max: { type: 'integer', minimum: 1 } } },
    sources: { type: 'object', additionalProperties: false, required: ['metadataSha1','serverSha1','serverSha256'], properties: { metadataSha1: { type: 'string', pattern: '^[a-f0-9]{40}$' }, serverSha1: { type: 'string', pattern: '^[a-f0-9]{40}$' }, serverSha256: { type: 'string', pattern: '^[a-f0-9]{64}$' } } },
    content: { type: 'object', minProperties: 1, maxProperties: 30000, propertyNames: { pattern: '^[a-zA-Z0-9_./:-]+$' }, additionalProperties: {
      type: 'object', additionalProperties: false, required: ['sha256','size','source','coverage'], properties: { sha256: { type: 'string', pattern: '^[a-f0-9]{64}$' }, size: { type: 'integer', minimum: 1, maximum: 67108864 }, source: { enum: ['official-report','official-data','frank-description','probe','environment-data'] }, coverage: { enum: ['validated','partial','failed'] } },
    } },
    dataStatus: { enum: ['validated','partial','failed'] }, review: { enum: ['candidate','reviewed'] },
    engine: { type: 'object', additionalProperties: false, required: ['parameters','structures','effects'], properties: { parameters: { enum: ['implemented','partial','planned','unsupported'] }, structures: { enum: ['implemented','partial','planned','unsupported'] }, effects: { enum: ['implemented','partial','planned','unsupported'] } } },
    gaps: { type: 'array', maxItems: 100000, items: { type: 'object', additionalProperties: false, required: ['code','subject','reason'], properties: { code: { type: 'string' }, subject: { type: 'string' }, reason: { type: 'string' } } } },
  },
} as const;
