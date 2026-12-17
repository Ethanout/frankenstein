import { runTests } from '@vscode/test-electron';
import { fileURLToPath } from 'node:url';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
const local = path.join(root, '.local');
await mkdir(local, { recursive: true });
// Separate runs must not restore dirty editors, workspace settings, or queued file events.
const fixture = await mkdtemp(path.join(local, 'host-fixture-'));
const extensions = process.env.VSCODE_EXTENSIONS_DIR ?? path.join(root, '.local', 'host-extensions-empty');
await mkdir(extensions, { recursive: true });
// VS Code creates its IPC socket under the profile. macOS limits the path to 103 bytes.
const onMac = process.platform === 'darwin';
const profile = await mkdtemp(onMac ? '/private/tmp/frank-host-' : path.join(local, 'host-profile-'));
try {
  // A saved workspace avoids VS Code's save-workspace prompt when testing multiple roots.
  const workspace = path.join(profile, 'acceptance.code-workspace');
  await writeFile(workspace, JSON.stringify({ folders: [{ path: fixture }] }));
  const launchArgs = [workspace, '--user-data-dir', profile, '--extensions-dir', extensions,
    '--disable-workspace-trust', '--skip-welcome', '--skip-release-notes', '--disable-updates'];
  await runTests({
    version: process.env.FRANK_TEST_VSCODE_VERSION ?? '1.146.0',
    vscodeExecutablePath: process.env.VSCODE_EXECUTABLE_PATH,
    extensionDevelopmentPath: root,
    extensionTestsPath: path.join(root, 'dist', 'host-tests.cjs'),
    launchArgs,
  });
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  if (onMac) await rm(profile, { recursive: true, force: true, maxRetries: 3 });
}
