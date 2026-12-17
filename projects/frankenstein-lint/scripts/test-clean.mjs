import { cp, mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { tmpdir } from 'node:os';

const project = fileURLToPath(new URL('../', import.meta.url));
const milestone = process.env.FRANK_ACCEPTANCE_MILESTONE ?? 'm3';
if (!/^m[234567]$/.test(milestone)) { throw Error('Invalid acceptance milestone.'); }
if (['m4', 'm5', 'm6', 'm7'].includes(milestone) && !process.env.BEET_TEST_PYTHON) { throw Error('Dialect clean acceptance requires the explicit controlled Beet test interpreter.'); }
const repository = path.resolve(project, '../..');
const local = path.join(project, '.local');
await mkdir(local, { recursive: true });
const workspace = await mkdtemp(path.join(tmpdir(), 'frank-clean-acceptance-'));
const destination = path.join(workspace, 'projects/frankenstein-lint');
await mkdir(path.join(local, milestone), { recursive: true });
await writeFile(path.join(local, milestone, 'clean-acceptance.json'), JSON.stringify({ passed: false, status: 'running', workspace }, null, 2) + '\n');
process.stderr.write(`干净验收目录：${workspace}\n`);
const omitted = new Set(['node_modules', '.local', '.vscode-test', 'dist', '.git']);
await cp(project, destination, { recursive: true, filter: source => !omitted.has(path.basename(source)) });
await cp(path.join(repository, 'docs/standards'), path.join(workspace, 'docs/standards'), { recursive: true });

function npm(args, logname) {
  return new Promise((resolve, reject) => {
    const log = createWriteStream(path.join(workspace, logname));
    const command = process.platform === 'win32' ? 'cmd.exe' : 'npm';
    const commandArgs = process.platform === 'win32' ? ['/d', '/s', '/c', `npm ${args.join(' ')}`] : args;
    const child = spawn(command, commandArgs, { cwd: destination, windowsHide: true, env: process.env });
    child.stdout.pipe(log, { end: false }); child.stderr.pipe(log, { end: false });
    child.once('error', error => { log.end(); reject(error); });
    child.once('close', code => log.end(() => code === 0 ? resolve() : reject(Error(`npm ${args.join(' ')} 退出 ${code}；日志 ${path.join(workspace, logname)}`))));
  });
}

for (const [args, log] of [[['ci', '--offline'], 'install.log'], [['test'], 'core.log'], [['run', 'test:versions'], 'versions.log']]) {
  process.stderr.write(`干净目录运行 npm ${args.join(' ')}\n`);
  await npm(args, log);
}
const result = { workspace, node: process.version, platform: process.platform,
  sourceDependenciesCopied: false, generatedDistCopied: false, commands: ['npm ci --offline', 'npm test', 'npm run test:versions'],
  realBeetEnabled: !!process.env.BEET_TEST_PYTHON, passed: true };
await mkdir(path.join(local, milestone), { recursive: true });
await writeFile(path.join(local, milestone, 'clean-acceptance.json'), JSON.stringify(result, null, 2) + '\n');
process.stderr.write('干净目录安装、编译及测试通过\n');
