import type { DataDocument, DataNode } from './document.js';
import type { NbtShape } from '../parser/structures.js';
import { MessageError } from '../model/errors.js';

const shapes: NbtShape[] = ['compound', 'byte', 'short', 'int', 'long', 'float', 'double', 'byte_array', 'string', 'list', 'compound', 'int_array', 'long_array'];
const range = { start: 0, end: 0 };

/** Decode already-decompressed Java NBT. Binary byte offsets never authorize text edits. */
export function parseBinaryNbt(bytes: Uint8Array, checkpoint?: () => void): DataDocument {
  let cursor = 0; let nodes = 0; let cancelled = false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const requireBytes = (size: number) => {
    if (!Number.isSafeInteger(size) || size < 0 || cursor + size > bytes.length) { throw new MessageError('data.nbtTruncated'); }
  };
  const byte = () => { requireBytes(1); return view.getUint8(cursor++); };
  const int = () => { requireBytes(4); const value = view.getInt32(cursor); cursor += 4; return value; };
  const string = () => {
    requireBytes(2); const size = view.getUint16(cursor); cursor += 2; requireBytes(size);
    const end = cursor + size; let value = '';
    // Java DataInput uses modified UTF-8, including UTF-16 surrogate code units.
    while (cursor < end) {
      const a = byte(); let code: number;
      if (a > 0 && a < 128) { code = a; }
      else if ((a & 0xe0) === 0xc0) {
        if (cursor >= end) { throw new MessageError('data.nbtString'); }
        const b = byte(); if ((b & 0xc0) !== 0x80) { throw new MessageError('data.nbtString'); }
        code = ((a & 31) << 6) | (b & 63);
        if (code !== 0 && code < 128) { throw new MessageError('data.nbtString'); }
      } else if ((a & 0xf0) === 0xe0) {
        if (cursor + 2 > end) { throw new MessageError('data.nbtString'); }
        const b = byte(); const c = byte();
        if ((b & 0xc0) !== 0x80 || (c & 0xc0) !== 0x80) { throw new MessageError('data.nbtString'); }
        code = ((a & 15) << 12) | ((b & 63) << 6) | (c & 63);
        if (code < 2048) { throw new MessageError('data.nbtString'); }
      } else { throw new MessageError('data.nbtString'); }
      value += String.fromCharCode(code);
    }
    return value;
  };
  const read = (tag: number, depth: number): DataNode => {
    try { checkpoint?.(); } catch (error) { cancelled = true; throw error; }
    if (++nodes > 100000 || depth > 128) { throw new MessageError('data.nbtBudget'); }
    if (tag < 1 || tag > 12) { throw new MessageError('data.nbtTag', { tag }); }
    const node: DataNode = { kind: 'number', nbtType: shapes[tag], range };
    if (tag === 8) { node.kind = 'string'; node.value = string(); }
    else if (tag === 10) {
      node.kind = 'object'; node.properties = []; const keys = new Set<string>();
      for (let child = byte(); child !== 0; child = byte()) {
        const key = string(); if (keys.has(key)) { throw new MessageError('data.nbtDuplicate', { key }); } keys.add(key);
        node.properties.push({ key, keyRange: range, value: read(child, depth + 1) });
      }
    } else if ([7, 9, 11, 12].includes(tag)) {
      const element = tag === 9 ? byte() : tag === 7 ? 1 : tag === 11 ? 3 : 4;
      const length = int(); if (length < 0 || length > 100000 - nodes) { throw new MessageError('data.nbtLength'); }
      node.kind = 'array'; node.items = Array.from({ length }, () => read(element, depth + 1));
    } else {
      const size = [0, 1, 2, 4, 8, 4, 8][tag]!; requireBytes(size);
      node.value = tag === 1 ? String(view.getInt8(cursor)) : tag === 2 ? String(view.getInt16(cursor)) : tag === 3 ? String(view.getInt32(cursor))
        : tag === 4 ? view.getBigInt64(cursor).toString() : tag === 5 ? view.getFloat32(cursor) : view.getFloat64(cursor);
      cursor += size;
    }
    return node;
  };
  try {
    if (bytes.length > 8 * 1024 * 1024) { throw new MessageError('data.nbtSize'); }
    const tag = byte(); if (tag === 0) { throw new MessageError('data.nbtRoot'); } string();
    const root = read(tag, 0); if (cursor !== bytes.length) { throw new MessageError('data.nbtTrailing'); }
    return { root, complete: true, comments: [], issues: [] };
  } catch (error) {
    if (cancelled || !(error instanceof Error) || error.name === 'AbortError') { throw error; }
    return { root: { kind: 'missing', range }, complete: false, comments: [], issues: [{ code: /budget|MiB|oversized/.test(error.message) ? 'DATA_LIMIT' : 'DATA_SYNTAX', range, message: error.message, messageData: error instanceof MessageError ? error.messageData : undefined }] };
  }
}
