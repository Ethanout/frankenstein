import type { CheckLevel, EditorSettings, FileInput, Severity } from './project.js';
import type { CoverageGap } from './commands.js';
import type { SourceRange, SourceLocation } from './source.js';

export interface Diagnostic {
  certainty?: 'certain' | 'possible';
  messageData?: import('./messages.js').MessageDescriptor;
  range: SourceRange; code: string; message: string; severity: Severity;
  fix?: { title: string; titleData?: import('./messages.js').MessageDescriptor; range: SourceRange; text: string };
  related?: (SourceLocation & { message: string; messageData?: import('./messages.js').MessageDescriptor })[];
}
export interface AnalysisReport {
  uri: string; version: number; sourceText: string;
  findings: Diagnostic[];
  hovers: { range: SourceRange; text: string; textData?: import('./messages.js').MessageDescriptor }[];
  coverage: CoverageGap[];
  expressions?: import('./contracts.js').ExpressionResult[];
  context: { revision: number; target?: string; grammarRevision?: string; dataIdentity?: string };
}
export interface AnalysisRequest {
  id: number; reset?: boolean; files: FileInput[]; deleted: string[];
  generated?: import('./project.js').GeneratedSnapshot;
  sessionId?: string; contextRevision?: number;
  settings: Record<string, EditorSettings>; locale?: string; level?: CheckLevel; targetUri?: string;
}
export type WorkerAnalysisRequest = Omit<AnalysisRequest, 'settings'> & { settings?: AnalysisRequest['settings'] };
export type AnalysisResponse = { id: number; reports: AnalysisReport[]; parsedLines: number; stale?: boolean } | { id: number; error: string; errorData?: import('./messages.js').MessageDescriptor };
