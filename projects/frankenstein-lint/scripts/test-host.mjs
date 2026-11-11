import { runTests } from '@vscode/test-electron';
import { fileURLToPath } from 'node:url';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
const fixture = path.join(root, '.local', 'host-fixture');
await mkdir(fixture, { recursive: true });
const launchArgs = [fixture, '--user-data-dir', path.join(root, '.local', 'host-profile'),
  '--disable-workspace-trust', '--skip-welcome', '--skip-release-notes', '--disable-updates'];
const extensions = process.env.VSCODE_EXTENSIONS_DIR ?? path.join(root, '.local', 'host-extensions-empty');
await mkdir(extensions, { recursive: true });
launchArgs.push('--extensions-dir', extensions);
try {
  await runTests({
    vscodeExecutablePath: process.env.VSCODE_EXECUTABLE_PATH,
    extensionDevelopmentPath: root,
    extensionTestsPath: path.join(root, 'dist', 'host-tests.cjs'),
    launchArgs,
  });
} catch (error) { console.error(error); process.exitCode = 1; }
