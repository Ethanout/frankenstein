import type { SourceLocation, SourceRange } from './source.js';

export interface PackLayer {
  id: string; root: string; priority: number; dependencies: string[];
  enabled?: boolean; readOnly?: boolean; generated?: boolean; features?: string[];
  /** Build overlays share visibility with these source packs without dependency cycles. */
  generatedFor?: string[];
}
export interface ResourceContext {
  packs: PackLayer[]; complete: boolean; features?: string[];
  /** Absent dependencies cannot prove absence and prohibit a workspace-wide rename. */
  missingDependencies?: string[];
}
export interface ResourceDefinition extends SourceLocation {
  id: string; type: string; pack: string; priority: number; version: number;
  readOnly: boolean; generated: boolean;
}
export interface ResourceReference extends SourceLocation {
  id: string; type: string; required: boolean; editable: boolean; version: number;
}
export interface ResourceLocationResult { locations: SourceLocation[]; complete: boolean; reason?: string }
export interface ResourceRename {
  documents: { uri: string; version: number; text: string }[];
  edits: { uri: string; version: number; range: SourceRange; text: string }[];
  moves: { uri: string; target: string }[];
  complete: boolean; reason?: string;
}
