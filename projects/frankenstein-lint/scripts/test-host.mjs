import { runTests } from '@vscode/test-electron';
import { fileURLToPath } from 'node:url';
import { mkdir, mkdtemp } from 'node:fs/promises';
import path from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
const local = path.join(root, '.local');
await mkdir(local, { recursive: true });
// Separate runs must not restore dirty editors, workspace settings, or queued file events.
const fixture = await mkdtemp(path.join(local, 'host-fixture-'));
const profile = await mkdtemp(path.join(local, 'host-profile-'));
const launchArgs = [fixture, '--user-data-dir', profile,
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
