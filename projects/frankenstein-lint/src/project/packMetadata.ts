import type { FileInput } from '../model/project.js';
import { parseDataDocument, dataValue } from '../structure/document.js';
import { msg, renderMessage, type MessageDescriptor, type MessageKey } from '../model/messages.js';

export interface PackMetadata {
  features: string[]; overlays: { directory: string; enabled: boolean | undefined }[];
  filters: { namespace?: RegExp; path?: RegExp }[]; gaps: string[]; gapData: MessageDescriptor[];
}
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);

/** Pack metadata is interpreted as data. Unknown format bounds never authorize visibility or edits. */
export function packMetadata(file: FileInput, format?: readonly [number, number]): PackMetadata {
  const result: PackMetadata = { features: [], overlays: [], filters: [], gaps: [], gapData: [] };
  const gap = (key: MessageKey, args: MessageDescriptor['args'] = {}) => {
    const descriptor = msg(key, args); result.gapData.push(descriptor); result.gaps.push(renderMessage(descriptor, 'en'));
  };
  const parsed = parseDataDocument(file.text); const root = dataValue(parsed.root);
  if (!parsed.complete || parsed.comments.length || !record(root)) { gap('pack.invalid'); return result; }
  if (record(root.features) && Array.isArray(root.features.enabled)) {
    if (root.features.enabled.every(feature => typeof feature === 'string')) { result.features = root.features.enabled; }
    else { gap('pack.features'); }
  }
  if (record(root.overlays) && Array.isArray(root.overlays.entries)) {
    for (const overlay of root.overlays.entries) {
      if (!record(overlay) || typeof overlay.directory !== 'string' || !/^[A-Za-z0-9_.-]+$/.test(overlay.directory)) { gap('pack.directory'); continue; }
      const enabled = format ? includesFormat(overlay, format) : undefined;
      result.overlays.push({ directory: overlay.directory, enabled });
      if (enabled === undefined) { gap('pack.bounds', { directory: overlay.directory }); }
    }
  }
  if (record(root.filter) && Array.isArray(root.filter.block)) {
    for (const block of root.filter.block) {
      if (!record(block) || ['namespace', 'path'].some(key => block[key] !== undefined && typeof block[key] !== 'string')) { gap('pack.filter'); continue; }
      try {
        // Java Pattern syntax is not interchangeable with JavaScript RegExp. Unsupported constructs stay unknown.
        const compile = (value: unknown): RegExp | undefined => {
          if (value === undefined) { return undefined; }
          const source = String(value);
          if (/\\[A-Za-z0-9]|\(\?|&&|\[\^?\[/.test(source) || /[+*?}]\+/.test(source)) { throw Error('Unsupported Java pattern'); }
          return new RegExp('^(?:' + source + ')$');
        };
        result.filters.push({ namespace: compile(block.namespace), path: compile(block.path) });
      } catch { gap('pack.pattern'); }
    }
  }
  return result;
}

function includesFormat(overlay: Record<string, unknown>, current: readonly [number, number]): boolean | undefined {
  const bound = (value: unknown, upper = false): readonly [number, number] | undefined => {
    if (Array.isArray(value) && value.length === 1) { value = value[0]; }
    return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? [value, upper ? 0x7fffffff : 0]
      : Array.isArray(value) && value.length === 2 && value.every(item => Number.isSafeInteger(item) && item >= 0) ? value as [number, number] : undefined;
  };
  let low; let high;
  if (current[0] >= 82 && (overlay.min_format !== undefined || overlay.max_format !== undefined)) {
    low = bound(overlay.min_format); high = bound(overlay.max_format, true);
  } else {
    const value = overlay.formats;
    if (typeof value === 'number') { low = bound(value); high = bound(value, true); }
    else if (Array.isArray(value) && value.length === 2) { low = bound(value[0]); high = bound(value[1], true); }
    else if (record(value)) { low = bound(value.min_inclusive); high = bound(value.max_inclusive, true); }
    // Newer metadata cannot declare newer formats using the legacy interval alone.
    if (current[0] >= 82 && high && high[0] > 81) { return undefined; }
  }
  if (!low || !high) { return undefined; }
  const compare = (a: readonly [number, number], b: readonly [number, number]) => a[0] - b[0] || a[1] - b[1];
  if (compare(low, high) > 0) { return undefined; }
  return compare(low, current) <= 0 && compare(current, high) <= 0;
}
