import { parentPort } from 'node:worker_threads';
import type { WorkerAnalysisRequest, AnalysisResponse } from './model/reports.js';
import { LanguageService } from './service/languageService.js';
import { ownedBackend } from './parser/backend.js';
import type { EditorRequest, EditorResponse, ServiceUpdate } from './model/editor.js';
import { MessageError } from './model/errors.js';

if (!parentPort) { throw new Error('检查器必须在 Worker 中启动。'); }
const service = new LanguageService(ownedBackend);
parentPort.on('message', (request: WorkerAnalysisRequest | EditorRequest | ServiceUpdate) => {
  let response: AnalysisResponse | EditorResponse;
  try {
    if ('kind' in request && request.kind === 'update') { service.update(request); response = { kind: 'update', id: request.id }; }
    else { response = 'kind' in request ? service.query(request) : service.request(request); }
  }
  catch (error) { response = { ...('kind' in request ? { kind: request.kind === 'update' ? 'update' as const : 'query' as const } : {}), id: request.id, error: error instanceof Error ? error.message : String(error), errorData: error instanceof MessageError ? error.messageData : undefined }; }
  parentPort!.postMessage(response);
});
