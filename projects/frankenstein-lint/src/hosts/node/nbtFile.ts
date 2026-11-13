import { gunzipSync } from 'node:zlib';
import type { FileInput } from '../../model/project.js';
import { message } from '../../model/messages.js';

/** The host bounds decompression; the pure service receives only decoded bytes. */
export function binaryNbtFile(uri: string, source: Uint8Array): FileInput {
  try {
    if (source.length > 8 * 1024 * 1024) { return { uri, text: '', version: -1, nbt: [], loadIssue: { code: 'DATA_LIMIT', ...message('data.nbtSize') } }; }
    const bytes = source[0] === 0x1f && source[1] === 0x8b ? gunzipSync(source, { maxOutputLength: 8 * 1024 * 1024 }) : source;
    return { uri, text: '', version: -1, nbt: [...bytes] };
  } catch {
    return { uri, text: '', version: -1, nbt: [], loadIssue: { code: 'DATA_SYNTAX', ...message('data.nbtCompression') } };
  }
}
