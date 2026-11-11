import { parentPort } from 'node:worker_threads';
import type { AnalyzeRequest, AnalyzeResponse } from './core/model.js';
import { Analyzer } from './rules/analyzer.js';

if (!parentPort) { throw new Error('检查器必须在 Worker 中启动。'); }
const analyzer = new Analyzer();
parentPort.on('message', (request: AnalyzeRequest) => {
  let response: AnalyzeResponse;
  try {
    response = { id: request.id, ...analyzer.analyze(request) };
  }
  catch (error) { response = { id: request.id, error: error instanceof Error ? error.message : String(error) }; }
  parentPort!.postMessage(response);
});
