import type { FileService } from '@spyglassmc/core';

/** Parsers can read the current snippet, but cannot access other files or register protocols. */
export function snippetFiles(uri: string, text: string): FileService {
  const ensureSnippet = (requested: string): void => {
    if (requested !== uri) { throw new Error('此解析上下文仅包含当前片段。'); }
  };
  return {
    register() { throw new Error('片段文件服务只读，不支持注册外部协议。'); },
    unregister() { throw new Error('片段文件服务只读，不支持移除协议。'); },
    async hash(requested) { ensureSnippet(requested); return text; },
    async readFile(requested) { ensureSnippet(requested); return new TextEncoder().encode(text); },
    listFiles() { return [uri]; }, listRoots() { return []; },
    async mapToDisk() { return undefined; }, mapFromDisk(requested) { return requested; },
  };
}
