import { spawn } from 'node:child_process';
const versions = ['1.20.5', '1.20.6', '1.21', ...Array.from({ length: 11 }, (_, i) => '1.21.' + (i + 1)), '26.1', '26.1.1', '26.1.2', '26.2', '26.3'];
for (const version of versions) {
  await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['dist/tools/version-data/runCommandProbe.js', version], { stdio: 'inherit', windowsHide: true });
    child.on('error', reject); child.on('close', code => code === 0 ? resolve() : reject(Error(version + ' 官方对照失败')));
  });
}
