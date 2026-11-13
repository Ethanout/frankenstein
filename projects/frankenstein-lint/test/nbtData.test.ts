import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { parseBinaryNbt } from '../src/structure/binaryNbt.js';
import { binaryNbtFile } from '../src/hosts/node/nbtFile.js';
import { ResourceService } from '../src/service/resourceService.js';
import { ownedBackend } from '../src/parser/backend.js';
import { parseSnbtDocument } from '../src/structure/snbt.js';
import { exactInteger, validateStructure } from '../src/structure/schema.js';
import { property } from '../src/structure/document.js';
import { componentSchema } from '../src/structure/components.js';

test('SNBT representation retains builtins, radix digits, signed tags and typed arrays', () => {
  const document = parseSnbtDocument('{hex:0xff,unsigned:255ub,b:bool(0),id:uuid("00000000-0000-0000-0000-000000000001"),xs:[B;1,2]}', '26.3');
  assert(document.complete, JSON.stringify(document.issues));
  assert.equal(exactInteger(property(document.root, 'hex')!), 255n);
  assert.equal(exactInteger(property(document.root, 'unsigned')!), -1n);
  assert.equal(exactInteger(property(document.root, 'b')!), 0n);
  assert.deepEqual(property(document.root, 'id')?.items?.map(item => exactInteger(item)), [0n, 0n, 0n, 1n]);
  assert.equal(property(document.root, 'xs')?.items?.[0]?.nbtType, 'byte');
  let checkpoints = 0;
  assert.throws(() => parseSnbtDocument('"' + 'a'.repeat(20000) + '"', '26.3', () => { if (++checkpoints === 3) { throw Error('cancel'); } }), /cancel/);
});

test('custom_data preserves Codec alternatives without inventing numeric coercion constraints', () => {
  for (const text of ['{}', '"{demo:1}"']) {
    assert.equal(validateStructure(parseSnbtDocument(text, '26.3').root, componentSchema('minecraft:custom_data', '26.3')).issues.length, 0);
  }
  assert(validateStructure(parseSnbtDocument('[]', '26.3').root, componentSchema('minecraft:custom_data', '26.3')).issues.length);
  assert(validateStructure(parseSnbtDocument('1b', '26.3').root, componentSchema('minecraft:damage', '26.3')).gaps.length);
});

test('binary Java NBT retains exact long values, compressed inputs and bounded failures', () => {
  const bytes = Buffer.from([10, 0, 0, 4, 0, 1, 110, 127, 255, 255, 255, 255, 255, 255, 255, 0]);
  const parsed = parseBinaryNbt(bytes); assert(parsed.complete);
  assert.equal(exactInteger(property(parsed.root, 'n')!), 9223372036854775807n);
  const file = binaryNbtFile('file:///pack/data/demo/structure/a.nbt', gzipSync(bytes));
  assert.deepEqual(file.nbt, [...bytes]); assert.equal(file.text, '');
  assert(!parseBinaryNbt(bytes.subarray(0, -1)).complete);
  assert(!parseBinaryNbt(Buffer.concat([bytes, Buffer.from([0])])).complete);
  assert.throws(() => parseBinaryNbt(bytes, () => { throw Error('cancel'); }), /cancel/);
});
test('damaged compressed NBT becomes a file diagnostic without losing other resources', () => {
  const root = 'file:///damaged'; const broken = binaryNbtFile(root + '/data/demo/structure/broken.nbt', Uint8Array.from([31,139,0,1]));
  const valid = { uri: root + '/data/demo/function/ok.mcfunction', text: '', version: 1 };
  assert.equal(broken.loadIssue?.code, 'DATA_SYNTAX');
  const service = new ResourceService([broken, valid], undefined, ownedBackend);
  assert(service.diagnostics(broken.uri).findings.some(issue => issue.code === 'DATA_SYNTAX' && issue.messageData?.key === 'data.nbtCompression'));
  assert(service.graph.entry(valid.uri));
});
