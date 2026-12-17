import { parentPort } from 'node:worker_threads';
import type { WorkerAnalysisRequest, AnalysisResponse } from './model/reports.js';
import { LanguageService } from './service/languageService.js';
import { ownedBackend } from './parser/backend.js';
import type { EditorRequest, EditorResponse, ServiceUpdate } from './model/editor.js';
import { MessageError } from './model/errors.js';
import type { ProofQuery, ProofResponse } from './model/contracts.js';
import { Z3ProofBackend } from './hosts/node/proofBackend.js';

if (!parentPort) { throw new Error('检查器必须在 Worker 中启动。'); }
const service = new LanguageService(ownedBackend, new Z3ProofBackend());
parentPort.on('message', async (request: WorkerAnalysisRequest | EditorRequest | ServiceUpdate | ProofQuery) => {
  let response: AnalysisResponse | EditorResponse | ProofResponse;
  try {
    if ('kind' in request && request.kind === 'proof') { response = await service.proofQuery(request); }
    else if ('kind' in request && request.kind === 'update') { service.update(request); response = { kind: 'update', id: request.id }; }
    else { response = 'kind' in request ? service.query(request) : service.request(request); }
  }
  catch (error) { response = { ...('kind' in request ? { kind: request.kind === 'proof' ? 'proof' as const : request.kind === 'update' ? 'update' as const : 'query' as const } : {}), id: request.id, error: error instanceof Error ? error.message : String(error), errorData: error instanceof MessageError ? error.messageData : undefined }; }
  parentPort!.postMessage(response);
});
