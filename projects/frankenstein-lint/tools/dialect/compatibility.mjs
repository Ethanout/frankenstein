import { spawnSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const environments = process.argv.slice(2);
if (!environments.length) { throw Error('Supply explicit Python interpreter paths for controlled upstream fixtures.'); }
const cases = [
  { id: 'literal', source: 'say hello\n', output: 'say hello\n' },
  { id: 'loop', source: 'for i in range(3):\n    say hello\n', output: 'say hello\nsay hello\nsay hello\n' },
  { id: 'function', source: 'def greet(name):\n    say name\ngreet("hello")\n', output: 'say hello\n' },
  { id: 'interpolation', source: 'name = "hello"\nsay name\n', output: 'say hello\n' },
  { id: 'execute-block', source: 'execute as @s:\n    say hello\n', parseOnly: true },
  { id: 'list', source: 'values = [1, 2]\nfor value in values:\n    say value\n', output: 'say 1\nsay 2\n' },
  { id: 'invalid-expression', source: 'value = (1 + )\n', rejected: true },
  { id: 'signature-annotations', source: 'def example(a: int, /, b: list[int] = [1, 2], *args: str, **kwargs: int) -> int:\n    return a\n', parseOnly: true },
  { id: 'signature-keyword-only', source: 'def example(a, *, b):\n    pass\n', parseOnly: true },
  { id: 'signature-multiline', source: 'def example(\n    a,\n    b=(1, 2),\n):\n    pass\n', parseOnly: true },
  { id: 'class-bases', source: 'class Example(object, metaclass=type):\n    pass\n', parseOnly: true },
  { id: 'class-empty', source: 'class Example:\n    pass\n', parseOnly: true },
  { id: 'invalid-default-order', source: 'def example(a=1, b):\n    pass\n', rejected: true },
  { id: 'invalid-positional-first', source: 'def example(/, a):\n    pass\n', rejected: true },
  { id: 'invalid-positional-repeat', source: 'def example(a, /, /):\n    pass\n', rejected: true },
  { id: 'invalid-bare-star', source: 'def example(*):\n    pass\n', rejected: true },
  { id: 'invalid-kwargs-tail', source: 'def example(**kwargs, a):\n    pass\n', rejected: true },
  { id: 'invalid-variadic-default', source: 'def example(*args=1):\n    pass\n', rejected: true },
  { id: 'invalid-class-order', source: 'class Example(metaclass=type, object):\n    pass\n', rejected: true },
  { id: 'nested-nbt', source: 'value = 3\ndata modify storage demo:state value set value {a: value, b: [value, 2]}\n', parseOnly: true },
  { id: 'nested-json', source: 'value = "hello"\ntellraw @a {"text": value, "extra": [{"text": f"Hi {value}"}]}\n', parseOnly: true },
  { id: 'macro-literal', source: 'macro hello world:\n    say hi\nhello world\n', output: 'say hi\n' },
  { id: 'macro-argument', source: 'macro count value=brigadier:integer{"min":0}:\n    say value\ncount 3\n', output: 'say 3\n' },
  { id: 'macro-subcommand', source: 'macro invoke command=subcommand:\n    command\ninvoke say hello\n', output: '' },
  { id: 'proc-macro-declaration', source: 'macro example(stream):\n    pass\n', parseOnly: true },
  { id: 'invalid-proc-signature', source: 'macro example(other):\n    pass\n', rejected: true },
  { id: 'invalid-macro-subcommand-tail', source: 'macro example command=subcommand tail:\n    pass\n', rejected: true },
];
const results = [];
for (const python of environments) {
  const observations = [];
  for (const fixture of cases) {
    const process = spawnSync(python, ['-I', '-B', 'tools/dialect/upstream-probe.py'], { input: JSON.stringify({ target: '1.20', source: fixture.source, compile: !fixture.parseOnly }),
      encoding: 'utf8', timeout: 30000, windowsHide: true });
    if (process.status !== 0 || process.error) { throw Error(process.stderr || String(process.error)); }
    const result = JSON.parse(process.stdout);
    const pass = fixture.rejected ? !result.accepted : result.accepted && (fixture.parseOnly || result.output === fixture.output);
    observations.push({ id: fixture.id, source: fixture.source, expected: fixture.output, parseOnly: fixture.parseOnly ?? false, rejected: fixture.rejected ?? false, pass, ...result });
  }
  results.push({ packages: observations[0].packages, target: '1.20', cases: observations });
}
const evidenceDirectory = process.env.FRANK_DIALECT_EVIDENCE_DIR ?? 'data/dialect';
await mkdir(evidenceDirectory, { recursive: true });
await writeFile(path.resolve(evidenceDirectory, 'upstream-evidence.json'), JSON.stringify({ formatVersion: 1, purpose: 'Controlled historical Bolt language/API fixtures; not target-version certification.', results }, null, 2) + '\n');
console.log(JSON.stringify(results.map(result => ({ packages: result.packages, cases: result.cases.length, failures: result.cases.filter(test => !test.pass).map(test => ({ id: test.id, error: test.error, actual: test.output })) })), null, 2));
if (results.some(result => result.cases.some(test => !test.pass))) { process.exitCode = 1; }
