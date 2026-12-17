import type { CommandGrammar } from './commands.js';

export type CheckLevel = 0 | 1 | 2 | 3;
export type Severity = 'error' | 'warning' | 'information';
export interface FileInput {
  uri: string; text: string; version: number; syntax?: 'bolt';
  dialectExtensions?: string[];
  /** Host-decompressed binary NBT. Byte locations are not text edit locations. */
  nbt?: number[];
  loadIssue?: { code: string; message: string; messageData?: import("./messages.js").MessageDescriptor };
  generated?: { identity: string; source?: import('./source.js').SourceLocation; mappings?: import('./source.js').MappingSegment[] };
}
export interface EditorSettings {
  level?: CheckLevel; forceStyle: boolean; enabled: boolean;
  grammar?: CommandGrammar; syntaxReason?: string; dataIdentity?: string;
  syntaxReasonData?: import('./messages.js').MessageDescriptor;
  resources?: import('./resources.js').ResourceContext;
  locale?: 'zh-cn' | 'en';
  localeOverride?: boolean;
}
/** Explicit host output; the service never runs a compiler to obtain these files. */
export interface GeneratedSnapshot {
  identity: string;
  /** Separate read-only output namespace belonging to one project context. */
  projectRoot?: string;
  resourceRoot?: string;
  sources: { uri: string; version: number; text: string; nbt?: number[] }[];
  files: FileInput[];
}
export interface Identity {
  id: string; namespace: string; className: string; method: string; parts: string[]; packRoot: string; isEntry: boolean;
}
export interface PackageConfig {
  level: CheckLevel;
  style: boolean;
  ignore?: string[];
  version?: string;
  apiUses: { value: string; line: number; source?: string }[];
  interfaceRulesLoaded?: boolean;
  interfaces: { type: string; value: string; line: number; source?: string }[];
  uuidPrefix?: string;
  constants: Set<string>;
  specials: Set<string>;
  externs: Set<string>;
  triggers: Set<string>;
  tempTags: Set<string>;
  worldEntities: Map<string, string[]>;
  forceloads: Set<string>;
}
