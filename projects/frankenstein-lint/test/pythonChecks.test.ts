import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { checkPythonExpressions } from '../src/hosts/node/pythonChecks.js';
import { ownedBackend } from '../src/parser/backend.js';
import { dataLocation } from '../src/frank/evaluate.js';
import { parseStatement } from '../src/frank/syntax.js';

const bridge = fileURLToPath(new URL('../../scripts/frank-check.py', import.meta.url));
const lines = (text: string) => text.split('\n').map((text, line) => ({ text, line, column: 0 }));
const python = process.env.BEET_TEST_PYTHON;
test('Python checks require explicit authorization and missing environments remain unchecked', async () => {
  const input = lines('x = py(__import__("os").getpid())');
  const denied = await checkPythonExpressions(input, true, ownedBackend, { python: 'never-spawn', bridge, allowCode: false });
  assert.equal(denied.reason, 'python-code-not-enabled');
  const missing = await checkPythonExpressions(input, true, ownedBackend, { python: 'frank-no-such-python', bridge, allowCode: true });
  assert.equal(missing.status, 'unchecked'); assert(missing.reason?.includes('ENOENT'));
});
test('explicit Python checks preserve NBT objects, versions, NumPy arithmetic and checker failures', { skip: !python }, async () => {
  const text = 'add_type tagged py(lambda x: isinstance(x, nbtlib.Int))\ntagged n = storage(demo:io n)\nfloat32 x = py(np.float32(0.5))\nx + py(np.float32(0.25)) == py(np.float32(0.75))\nfloat f = py(0.1)\nf + 0.2 != py(0.3)';
  const result = await checkPythonExpressions(lines(text), true, ownedBackend, { python: python!, bridge, allowCode: true,
    reads: [{ location: dataLocation(parseStatement('storage(demo:io n)')!.expression)!, snbt: '1' }] });
  assert.equal(result.status, 'complete', result.reason); assert.equal(result.report.condition, 'true', JSON.stringify(result.report.expressions));
  assert.deepEqual(result.report.findings, []); assert(result.environment?.numpy); assert(result.environment?.nbtlib);
  for (const body of ['lambda x: 1', 'lambda x: 1 / 0', '42']) {
    const bad = await checkPythonExpressions(lines('add_type custom py(' + body + ')\ncustom x = 1'), true, ownedBackend, { python: python!, bridge, allowCode: true });
    assert(bad.report.findings.some(finding => finding.code === 'FRANK_CHECKER'), JSON.stringify(bad.report.findings));
  }
});
test('Python multiline definitions, timeout and cancellation are isolated from static parsing', { skip: !python }, async () => {
  const result = await checkPythonExpressions(lines('add_type positive py_def(\n    def f(x):\n        return x > 0\n    f\n)\npositive x = 1'), true, ownedBackend, { python: python!, bridge, allowCode: true });
  assert.equal(result.status, 'complete', result.reason); assert.deepEqual(result.report.findings, []);
  const slow = lines('x = py(__import__("time").sleep(10))');
  const timed = await checkPythonExpressions(slow, true, ownedBackend, { python: python!, bridge, allowCode: true, timeoutMs: 20 }); assert.equal(timed.status, 'unchecked'); assert(timed.reason?.includes('timeout'));
  const abort = new AbortController(); const pending = checkPythonExpressions(slow, true, ownedBackend, { python: python!, bridge, allowCode: true, signal: abort.signal }); abort.abort(); assert.equal((await pending).reason, 'cancelled');
});
